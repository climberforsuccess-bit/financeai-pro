import { Router, Response } from 'express'
import { supabase } from '../lib/supabase.js'
import { AuthRequest } from '../middleware/auth.js'
import { DEFAULT_TIMEZONE, dateKeyInTimezone, getUserTimezones } from '../services/timezone.js'

const router = Router()

// Fechas como YYYY-MM-DD en UTC, sin desplazamiento por zona horaria del servidor
const parseDate = (s: string) => {
  const [y, m, d] = s.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, d))
}
const formatDate = (d: Date) => d.toISOString().split('T')[0]

// Suma meses conservando el día ancla (31-ene -> 28-feb -> 31-mar, no 3-mar)
function addMonths(date: Date, months: number, anchorDay: number) {
  const target = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + months, 1))
  const lastDay = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)).getUTCDate()
  target.setUTCDate(Math.min(anchorDay, lastDay))
  return target
}

function advance(date: Date, cycle: string, anchorDay: number) {
  if (cycle === 'yearly' || cycle === 'annual') return addMonths(date, 12, anchorDay)
  if (cycle === 'weekly') return new Date(date.getTime() + 7 * 24 * 60 * 60 * 1000)
  if (cycle === 'quarterly') return addMonths(date, 3, anchorDay)
  return addMonths(date, 1, anchorDay)
}

// Procesa suscripciones vencidas con cobro automático:
// crea la transacción, suma el saldo a la tarjeta y avanza la fecha.
// Idempotente ante llamadas simultáneas (Dashboard y Suscripciones llaman a
// la vez, o dos pestañas): la fecha se "reclama" con un update condicional
// antes de cobrar; solo quien gana el reclamo crea transacciones.
// Procesa suscripciones vencidas; sin profileId procesa TODOS los usuarios
// (cron en la nube). Misma lógica atómica para lazy y cron, sin duplicar.
export async function processDueSubscriptions(profileId?: string): Promise<number> {
    // «Hoy» es el del cliente (profiles.timezone): una suscripción vence
    // en su fecha local, no en UTC. Sin zona guardada, America/New_York.
    let query = supabase
      .from('subscriptions')
      .select('*')
      .eq('status', 'active')
      .eq('auto_charge', true)
      .not('card_id', 'is', null)
    if (profileId) query = query.eq('profile_id', profileId)
    const { data: allSubs, error } = await query
    if (error) throw error
    const timezones = await getUserTimezones((allSubs || []).map((s: any) => s.profile_id))
    const todayByProfile = new Map<string, string>()
    const todayStrFor = (pid: string) => {
      if (!todayByProfile.has(pid)) {
        todayByProfile.set(pid, dateKeyInTimezone(new Date(), timezones.get(pid) || DEFAULT_TIMEZONE))
      }
      return todayByProfile.get(pid)!
    }
    const subs = (allSubs || []).filter(
      (s: any) => String(s.next_billing_date).slice(0, 10) <= todayStrFor(s.profile_id),
    )

    let processed = 0
    for (const sub of subs) {
      const profileId = sub.profile_id
      const todayStr = todayStrFor(profileId)
      const today = parseDate(todayStr)
      const anchorDay = parseDate(sub.next_billing_date).getUTCDate()
      const chargeDates: string[] = []
      let next = parseDate(sub.next_billing_date)
      while (next <= today && chargeDates.length < 24) {
        chargeDates.push(formatDate(next))
        next = advance(next, sub.billing_cycle, anchorDay)
      }
      if (chargeDates.length === 0) continue
      const finalNext = formatDate(next)
      const amount = Number(sub.amount) || 0

      // Reclamo atómico: solo avanza la fecha si sigue siendo la que leímos.
      // Si otra llamada simultánea ya la avanzó, no devuelve fila y saltamos.
      const { data: claimed, error: claimError } = await supabase
        .from('subscriptions')
        .update({ next_billing_date: finalNext, last_auto_charged: todayStr })
        .eq('id', sub.id)
        .eq('profile_id', profileId)
        .eq('next_billing_date', sub.next_billing_date)
        .select('id')
      if (claimError) throw claimError
      if (!claimed || claimed.length === 0) continue

      const rollbackClaim = async () => {
        await supabase.from('subscriptions')
          .update({ next_billing_date: sub.next_billing_date })
          .eq('id', sub.id)
          .eq('next_billing_date', finalNext)
      }

      if (amount <= 0) continue

      const { data: inserted, error: txError } = await supabase
        .from('transactions')
        .insert(chargeDates.map((chargeDate) => ({
          profile_id: profileId,
          amount,
          category: 'subscriptions',
          description: sub.name,
          date: chargeDate,
          type: 'expense',
          merchant: sub.name,
          payment_method: 'credit_card',
          card_id: sub.card_id,
          notes: 'Cobro automático de suscripción',
          created_at: new Date().toISOString(),
        })))
        .select('id')
      if (txError) {
        await rollbackClaim()
        throw txError
      }

      const { data: card, error: cardError } = await supabase
        .from('cards').select('id, balance')
        .eq('id', sub.card_id).eq('profile_id', profileId).single()
      if (cardError || !card) {
        // Sin tarjeta válida no dejamos transacciones huérfanas ni fecha avanzada
        if (inserted?.length) {
          await supabase.from('transactions').delete()
            .in('id', inserted.map((t: any) => t.id))
        }
        await rollbackClaim()
        continue
      }
      const { error: balanceError } = await supabase.from('cards')
        .update({ balance: (Number(card.balance) || 0) + amount * chargeDates.length })
        .eq('id', sub.card_id)
        .eq('profile_id', profileId)
      if (balanceError) {
        if (inserted?.length) {
          await supabase.from('transactions').delete()
            .in('id', inserted.map((t: any) => t.id))
        }
        await rollbackClaim()
        throw balanceError
      }
      processed += chargeDates.length
    }
    return processed
}

router.post('/process-due', async (req: AuthRequest, res: Response) => {
  try {
    if (!req.user?.id) return res.status(401).json({ error: 'Unauthorized' })
    const processed = await processDueSubscriptions(req.user.profile_id)
    res.json({ success: true, processed })
  } catch (error: any) {
    console.error('Process subscriptions error:', error)
    res.status(500).json({ error: error.message })
  }
})

export default router
