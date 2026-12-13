import { Router, Response } from 'express'
import { supabase } from '../lib/supabase.js'
import { AuthRequest } from '../middleware/auth.js'

const router = Router()

// Procesa suscripciones vencidas con cobro automático:
// crea la transacción, suma el saldo a la tarjeta y avanza la fecha.
router.post('/process-due', async (req: AuthRequest, res: Response) => {
  try {
    if (!req.user?.id) return res.status(401).json({ error: 'Unauthorized' })
    const profileId = req.user.profile_id
    const today = new Date()
    const todayStr = today.toISOString().split('T')[0]

    const { data: subs, error } = await supabase
      .from('subscriptions')
      .select('*')
      .eq('profile_id', profileId)
      .eq('status', 'active')
      .eq('auto_charge', true)
      .not('card_id', 'is', null)
      .lte('next_billing_date', todayStr)
    if (error) throw error

    let processed = 0
    for (const sub of subs || []) {
      let next = new Date(sub.next_billing_date + 'T00:00:00')
      let guard = 0
      while (next <= today && guard < 24) {
        guard++
        const chargeDate = next.toISOString().split('T')[0]
        const amount = Number(sub.amount) || 0
        if (amount > 0) {
          await supabase.from('transactions').insert([{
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
          }])
          const { data: card } = await supabase
            .from('cards').select('id, balance')
            .eq('id', sub.card_id).eq('profile_id', profileId).single()
          if (card) {
            await supabase.from('cards')
              .update({ balance: (Number(card.balance) || 0) + amount })
              .eq('id', sub.card_id)
          }
          processed++
        }
        // Avanzar según ciclo
        if (sub.billing_cycle === 'yearly' || sub.billing_cycle === 'annual') next.setFullYear(next.getFullYear() + 1)
        else if (sub.billing_cycle === 'weekly') next.setDate(next.getDate() + 7)
        else if (sub.billing_cycle === 'quarterly') next.setMonth(next.getMonth() + 3)
        else next.setMonth(next.getMonth() + 1)
      }
      await supabase.from('subscriptions')
        .update({ next_billing_date: next.toISOString().split('T')[0], last_auto_charged: todayStr })
        .eq('id', sub.id)
    }
    res.json({ success: true, processed })
  } catch (error: any) {
    console.error('Process subscriptions error:', error)
    res.status(500).json({ error: error.message })
  }
})

export default router
