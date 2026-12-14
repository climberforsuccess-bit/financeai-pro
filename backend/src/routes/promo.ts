import { Router, Response } from 'express'
import { randomBytes } from 'crypto'
import { supabase } from '../lib/supabase.js'
import { AuthRequest } from '../middleware/auth.js'

// Códigos promocionales de Pro (14-dic-2026). Decisión de Orledis:
// nada de códigos adivinables tipo BIENVENIDA1. El servidor genera
// XXXX-XXXX-XXXX al azar con alfabeto sin caracteres ambiguos
// (sin 0/O ni 1/I); el admin solo puede anteponer un prefijo corto.
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'

export function generatePromoCode(prefix?: string): string {
  const bytes = randomBytes(12)
  let raw = ''
  for (let i = 0; i < 12; i++) raw += ALPHABET[bytes[i] % ALPHABET.length]
  const grouped = `${raw.slice(0, 4)}-${raw.slice(4, 8)}-${raw.slice(8, 12)}`
  const clean = String(prefix || '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 6)
  return clean ? `${clean}-${grouped}` : grouped
}

function addMonths(from: Date, months: number): Date {
  const d = new Date(from)
  const day = d.getUTCDate()
  d.setUTCDate(1)
  d.setUTCMonth(d.getUTCMonth() + months)
  const lastDay = new Date(
    Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0),
  ).getUTCDate()
  d.setUTCDate(Math.min(day, lastDay))
  return d
}

const router = Router()

// Redimir un código: extiende Pro los meses del código. Si ya es Pro
// vigente, suma desde su fecha de fin; si no, desde hoy. Todo fallo
// responde el mismo mensaje genérico: no se revela si el código
// existe, venció, se agotó o ya se usó.
router.post('/redeem', async (req: AuthRequest, res: Response) => {
  const invalid = () =>
    res.status(400).json({
      error: 'Código no válido / Invalid code',
      code: 'invalid-code',
    })
  try {
    if (!req.user?.id) return res.status(401).json({ error: 'Unauthorized' })
    const profileId = req.user.profile_id
    const code = String(req.body?.code || '').trim().toUpperCase()
    if (!code) return invalid()

    const { data: promo, error } = await supabase
      .from('promo_codes')
      .select('id, months, max_uses, uses, expires_at, active')
      .eq('code', code)
      .maybeSingle()
    if (error || !promo) return invalid()
    if (!promo.active) return invalid()
    if (promo.expires_at && new Date(promo.expires_at).getTime() <= Date.now())
      return invalid()
    if (promo.uses >= promo.max_uses) return invalid()

    // Reclamo primero: unique(code_id, profile_id) hace que el mismo
    // usuario no pueda redimir dos veces ni en llamadas simultáneas.
    const { data: redemption, error: redeemError } = await supabase
      .from('promo_redemptions')
      .insert({ code_id: promo.id, profile_id: profileId })
      .select('id')
      .single()
    if (redeemError || !redemption) return invalid()

    // Incremento condicionado a que aún queden usos; si otra llamada
    // ganó el último uso, se revierte el reclamo.
    const { data: bumped, error: bumpError } = await supabase
      .from('promo_codes')
      .update({ uses: promo.uses + 1 })
      .eq('id', promo.id)
      .eq('uses', promo.uses)
      .lt('uses', promo.max_uses)
      .select('id')
    if (bumpError || !bumped || bumped.length === 0) {
      await supabase.from('promo_redemptions').delete().eq('id', redemption.id)
      return invalid()
    }

    const { data: plan } = await supabase
      .from('user_plans')
      .select('plan, plan_expires_at')
      .eq('profile_id', profileId)
      .maybeSingle()
    const now = new Date()
    const currentEnd =
      plan?.plan === 'pro' && plan.plan_expires_at
        ? new Date(plan.plan_expires_at)
        : null
    const base = currentEnd && currentEnd > now ? currentEnd : now
    const newEnd = addMonths(base, promo.months)

    const { error: planError } = await supabase.from('user_plans').upsert({
      profile_id: profileId,
      plan: 'pro',
      plan_expires_at: newEnd.toISOString(),
      updated_at: now.toISOString(),
    })
    if (planError) throw planError

    res.json({ plan: 'pro', months: promo.months, proUntil: newEnd.toISOString() })
  } catch (error: any) {
    console.error('❌ Promo redeem error:', error)
    res.status(500).json({ error: 'Redeem failed' })
  }
})

export default router
