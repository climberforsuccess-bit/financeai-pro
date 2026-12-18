import { Router, Response, Request } from 'express'
import { createHmac, timingSafeEqual } from 'crypto'
import { supabase } from '../lib/supabase.js'
import { AuthRequest } from '../middleware/auth.js'

// Stripe checkout + webhook (14-dic-2026, modo test primero).
// Precios decididos por Orledis: Pro $7.99/mes, $59/año; Fundador
// $4.99/mes de por vida, primeros 100 o hasta el 31-ene-2027.
// Sin STRIPE_SECRET_KEY todo responde 503 not-configured sin romper:
// ningún botón falso cobra nada. Las claves las pega Orledis en Vercel,
// nunca por chat. Sin SDK: REST de Stripe + firma HMAC verificada aquí.

export const PLANS = {
  'pro-monthly': { amount: 799, interval: 'month', name: 'FinanceAI Pro — mensual', founder: false, envPrice: 'STRIPE_PRICE_PRO_MONTHLY' },
  'pro-yearly': { amount: 5900, interval: 'year', name: 'FinanceAI Pro — anual', founder: false, envPrice: 'STRIPE_PRICE_PRO_YEARLY' },
  founder: { amount: 499, interval: 'month', name: 'FinanceAI Pro — Fundador', founder: true, envPrice: 'STRIPE_PRICE_FOUNDER' },
} as const
export type BillingPlan = keyof typeof PLANS

export const FOUNDER_LIMIT = 100
// Fin del 31-ene-2027 en Miami (EST = UTC-5) => 2027-02-01T05:00Z.
export const FOUNDER_DEADLINE_MS = Date.parse('2027-02-01T05:00:00Z')

export function founderOpen(count: number | null, now = Date.now()): boolean {
  if (now > FOUNDER_DEADLINE_MS) return false
  if (count === null) return true // sin conteo aún: Stripe manda al cobrar
  return count < FOUNDER_LIMIT
}

// Verificación de firma de webhook de Stripe (t=...,v1=...).
export function verifyStripeSignature(
  rawBody: Buffer | string,
  header: string | undefined,
  secret: string,
  nowSec = Math.floor(Date.now() / 1000),
): boolean {
  if (!header || !secret) return false
  const parts = Object.fromEntries(
    header.split(',').map((p) => {
      const i = p.indexOf('=')
      return [p.slice(0, i).trim(), p.slice(i + 1).trim()]
    }),
  )
  const t = Number(parts.t)
  if (!t || Math.abs(nowSec - t) > 300) return false
  const expected = createHmac('sha256', secret)
    .update(`${t}.${rawBody.toString()}`)
    .digest('hex')
  const a = Buffer.from(expected)
  const b = Buffer.from(parts.v1 || '')
  return a.length === b.length && timingSafeEqual(a, b)
}

function stripeKey(): string | null {
  return process.env.STRIPE_SECRET_KEY || null
}

async function stripePost(path: string, params: Record<string, string>): Promise<any> {
  const key = stripeKey()
  if (!key) throw new Error('not-configured')
  const res = await fetch(`https://api.stripe.com/v1/${path}`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${key}`,
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: new URLSearchParams(params).toString(),
  })
  const data: any = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(data?.error?.message || `Stripe ${res.status}`)
  return data
}

// Conteo REAL de fundadores. Si la migración de columnas aún no se
// aplicó, devuelve null y la banda muestra «primeros 100» sin inventar.
export async function foundersCount(): Promise<number | null> {
  const { count, error } = await supabase
    .from('user_plans')
    .select('profile_id', { count: 'exact', head: true })
    .eq('is_founder', true)
    .eq('plan', 'pro')
  if (error) return null
  return count ?? 0
}

// Upsert tolerante: si las columnas Stripe aún no existen (migración
// pendiente del padre), guarda solo plan/expiración sin romper.
async function upsertPlan(row: Record<string, any>): Promise<void> {
  const full = { ...row, updated_at: new Date().toISOString() }
  const { error } = await supabase.from('user_plans').upsert(full)
  if (!error) return
  const { profile_id, plan, plan_expires_at } = row
  const { error: err2 } = await supabase
    .from('user_plans')
    .upsert({ profile_id, plan, plan_expires_at, updated_at: new Date().toISOString() })
  if (err2) throw err2
}

async function profileByStripeIds(customerId?: string, subscriptionId?: string): Promise<string | null> {
  for (const [col, val] of [
    ['stripe_subscription_id', subscriptionId],
    ['stripe_customer_id', customerId],
  ] as const) {
    if (!val) continue
    const { data, error } = await supabase
      .from('user_plans')
      .select('profile_id')
      .eq(col, val)
      .maybeSingle()
    if (!error && data?.profile_id) return data.profile_id
  }
  return null
}

const router = Router()
const notConfigured = (res: Response) =>
  res.status(503).json({ error: 'not-configured', code: 'billing-not-configured' })

// Público: conteo real para la banda de fundador.
router.get('/founders-count', async (_req: Request, res: Response) => {
  const count = await foundersCount()
  res.json({
    founders: count,
    limit: FOUNDER_LIMIT,
    left: count === null ? null : Math.max(0, FOUNDER_LIMIT - count),
    open: founderOpen(count),
  })
})

// Checkout (autenticado; el middleware se aplica por ruta en server.ts
// solo a checkout/portal, no a webhook ni founders-count).
export async function checkoutHandler(req: AuthRequest, res: Response) {
  if (!stripeKey()) return notConfigured(res)
  const plan = String(req.body?.plan || '') as BillingPlan
  const spec = PLANS[plan]
  if (!spec) return res.status(400).json({ error: 'Plan no válido / Invalid plan' })
  const profileId = req.user?.profile_id || req.user?.id
  if (!profileId) return res.status(401).json({ error: 'Unauthorized' })

  if (spec.founder) {
    const count = await foundersCount()
    if (!founderOpen(count)) {
      return res.status(409).json({
        error: 'El precio de fundador ya cerró (primeros 100 o 31 de enero). / Founder price is closed.',
        code: 'founder-closed',
      })
    }
  }

  const origin = process.env.FRONTEND_URL || 'https://climberforsuccess.online'
  const params: Record<string, string> = {
    mode: 'subscription',
    success_url: `${origin}/settings?billing=success`,
    cancel_url: `${origin}/settings?billing=cancelled`,
    client_reference_id: profileId,
    'metadata[profile_id]': profileId,
    'metadata[billing_plan]': plan,
    'metadata[is_founder]': spec.founder ? 'true' : 'false',
    'subscription_data[metadata][profile_id]': profileId,
    'subscription_data[metadata][billing_plan]': plan,
    'subscription_data[metadata][is_founder]': spec.founder ? 'true' : 'false',
    'line_items[0][quantity]': '1',
  }
  if (req.user?.email) params.customer_email = req.user.email
  const priceId = process.env[spec.envPrice]
  if (priceId) {
    params['line_items[0][price]'] = priceId
  } else {
    params['line_items[0][price_data][currency]'] = 'usd'
    params['line_items[0][price_data][unit_amount]'] = String(spec.amount)
    params['line_items[0][price_data][recurring][interval]'] = spec.interval
    params['line_items[0][price_data][product_data][name]'] = spec.name
  }
  try {
    const session = await stripePost('checkout/sessions', params)
    res.json({ url: session.url })
  } catch (e: any) {
    res.status(502).json({ error: e.message || 'Stripe error' })
  }
}

export async function portalHandler(req: AuthRequest, res: Response) {
  if (!stripeKey()) return notConfigured(res)
  const profileId = req.user?.profile_id || req.user?.id
  if (!profileId) return res.status(401).json({ error: 'Unauthorized' })
  const { data, error } = await supabase
    .from('user_plans')
    .select('stripe_customer_id')
    .eq('profile_id', profileId)
    .maybeSingle()
  if (error || !data?.stripe_customer_id) {
    return res.status(400).json({
      error: 'Aún no tienes una suscripción de Stripe que gestionar. / No Stripe subscription to manage yet.',
      code: 'no-stripe-customer',
    })
  }
  const origin = process.env.FRONTEND_URL || 'https://climberforsuccess.online'
  try {
    const session = await stripePost('billing_portal/sessions', {
      customer: data.stripe_customer_id,
      return_url: `${origin}/settings`,
    })
    res.json({ url: session.url })
  } catch (e: any) {
    res.status(502).json({ error: e.message || 'Stripe error' })
  }
}

// Estado final de user_plans ante un evento de suscripción.
// Regla de Orledis (17-dic-2026): si un fundador echa para atrás su
// decisión y la suscripción TERMINA (deleted, o status canceled /
// unpaid / incomplete_expired), su cupo de los primeros 100 se libera
// (is_founder=false) y el contador echa para atrás. Una cancelación
// programada al fin del periodo (cancel_at_period_end=true con status
// active) NO libera todavía: sigue fundador hasta que termine de
// verdad, y ese momento llega como deleted/canceled.
export function subscriptionPlanState(
  eventType: string,
  status: string | undefined,
  metadata: Record<string, string> | undefined,
): { plan: 'pro' | 'free'; is_founder: boolean; billing_plan: string | null } {
  const active =
    eventType !== 'customer.subscription.deleted' &&
    ['active', 'trialing', 'past_due'].includes(status || '')
  if (!active) return { plan: 'free', is_founder: false, billing_plan: null }
  return {
    plan: 'pro',
    is_founder: metadata?.is_founder === 'true',
    billing_plan: metadata?.billing_plan || null,
  }
}

// Webhook: cuerpo crudo (express.raw en server.ts), firma verificada.
// Idempotente: cada evento deja user_plans en el estado final, repetir
// el mismo evento no cambia nada.
export async function webhookHandler(req: Request, res: Response) {
  const secret = process.env.STRIPE_WEBHOOK_SECRET
  if (!secret) return notConfigured(res)
  const raw: Buffer = Buffer.isBuffer(req.body) ? req.body : Buffer.from(JSON.stringify(req.body || {}))
  if (!verifyStripeSignature(raw, req.headers['stripe-signature'] as string, secret)) {
    return res.status(400).json({ error: 'Invalid signature' })
  }
  let event: any
  try {
    event = JSON.parse(raw.toString())
  } catch {
    return res.status(400).json({ error: 'Invalid JSON' })
  }
  const obj = event?.data?.object || {}
  try {
    if (event.type === 'checkout.session.completed') {
      const profileId = obj.metadata?.profile_id || obj.client_reference_id
      if (profileId) {
        await upsertPlan({
          profile_id: profileId,
          plan: 'pro',
          plan_expires_at: null,
          is_founder: obj.metadata?.is_founder === 'true',
          billing_plan: obj.metadata?.billing_plan || null,
          stripe_customer_id: typeof obj.customer === 'string' ? obj.customer : null,
          stripe_subscription_id: typeof obj.subscription === 'string' ? obj.subscription : null,
        })
      }
    } else if (
      event.type === 'customer.subscription.updated' ||
      event.type === 'customer.subscription.deleted'
    ) {
      const profileId =
        obj.metadata?.profile_id ||
        (await profileByStripeIds(
          typeof obj.customer === 'string' ? obj.customer : undefined,
          obj.id,
        ))
      if (profileId) {
        const state = subscriptionPlanState(event.type, obj.status, obj.metadata)
        await upsertPlan({
          profile_id: profileId,
          plan: state.plan,
          // Sin expiración mientras la suscripción viva: si un webhook
          // de renovación se pierde, no se le corta Pro a quien paga.
          // El evento deleted/canceled es el que quita el plan y libera
          // el cupo de fundador (ver subscriptionPlanState).
          plan_expires_at: null,
          is_founder: state.is_founder,
          billing_plan: state.billing_plan,
          stripe_customer_id: typeof obj.customer === 'string' ? obj.customer : null,
          stripe_subscription_id: obj.id || null,
        })
      }
    }
    res.json({ received: true })
  } catch (e: any) {
    // 500 para que Stripe reintente; el upsert es idempotente.
    res.status(500).json({ error: e.message || 'webhook error' })
  }
}

export default router
