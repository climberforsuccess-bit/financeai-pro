import { Router, Response, NextFunction } from 'express'
import { supabase } from '../lib/supabase.js'
import { AuthRequest } from '../middleware/auth.js'
import { generatePromoCode } from './promo.js'
import { planRelaunch, sendRelaunch } from '../services/relaunch.js'
import { registerOptOut } from '../services/emailOptOut.js'

// Panel de administración (14-dic-2026): solo lectura + activar/quitar Pro
// a mano. La autoridad es esta lista del backend; el frontend solo decide
// si muestra el enlace. Sin datos financieros individuales: conteos y
// correos, nunca saldos ni montos por usuario.
const DEFAULT_ADMIN_EMAILS =
  'climberforsuccess@gmail.com,orledisyuma@gmail.com,orledis.oliveros@gmail.com,yula87ramos@gmail.com'

function adminEmails(): string[] {
  return (process.env.ADMIN_EMAILS || DEFAULT_ADMIN_EMAILS)
    .split(',')
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean)
}

function requireAdmin(req: AuthRequest, res: Response, next: NextFunction) {
  const email = (req.user?.email || '').toLowerCase()
  if (!email || !adminEmails().includes(email)) {
    return res.status(403).json({ error: 'Forbidden' })
  }
  next()
}

function usageDay(): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/New_York',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date())
}

async function countRows(table: string): Promise<number> {
  const { count, error } = await supabase
    .from(table)
    .select('*', { count: 'exact', head: true })
  if (error) return 0
  return count || 0
}

const router = Router()
router.use(requireAdmin)

router.get('/overview', async (_req: AuthRequest, res: Response) => {
  try {
    // Todos los usuarios de Auth (paginado); de aquí salen total,
    // recientes y último acceso.
    const users: any[] = []
    for (let page = 1; page <= 20; page++) {
      const { data, error } = await supabase.auth.admin.listUsers({
        page,
        perPage: 200,
      })
      if (error) throw error
      users.push(...data.users)
      if (data.users.length < 200) break
    }

    const now = Date.now()
    const days = (n: number) => now - n * 24 * 60 * 60 * 1000
    const created = (u: any) => new Date(u.created_at).getTime()

    const { data: plans } = await supabase
      .from('user_plans')
      .select('profile_id, plan, plan_expires_at')
    const planById = new Map<string, string>()
    let proCount = 0
    for (const p of plans || []) {
      const active =
        p.plan === 'pro' &&
        (!p.plan_expires_at || new Date(p.plan_expires_at).getTime() > now)
      planById.set(p.profile_id, active ? 'pro' : 'free')
      if (active) proCount++
    }

    const today = usageDay()
    const monthStart = today.slice(0, 8) + '01'
    const { data: usage } = await supabase
      .from('ai_usage')
      .select('kind, count, usage_day')
      .gte('usage_day', monthStart)
    const aiToday: Record<string, number> = { scan: 0, insights: 0 }
    const aiMonth: Record<string, number> = { scan: 0, insights: 0 }
    for (const row of usage || []) {
      aiMonth[row.kind] = (aiMonth[row.kind] || 0) + (row.count || 0)
      if (row.usage_day === today) {
        aiToday[row.kind] = (aiToday[row.kind] || 0) + (row.count || 0)
      }
    }

    const [transactions, debts, cards, subscriptions, assets] =
      await Promise.all([
        countRows('transactions'),
        countRows('debts'),
        countRows('cards'),
        countRows('subscriptions'),
        countRows('assets'),
      ])

    // Retención honesta con lo que Auth guarda (created_at +
    // last_sign_in_at; no hay historial de sesiones). Excluye admins,
    // demo y cuentas de prueba. «Volvió» = último acceso ≥24 h tras
    // registrarse. «Primera semana» = último acceso entre el día 1 y
    // el 7; si volvió después, Auth no dice si también vino esa
    // semana, así que es un piso, no el D7 exacto.
    const admins = adminEmails()
    const isReal = (u: any) => {
      const email = (u.email || '').toLowerCase()
      return (
        email &&
        !admins.includes(email) &&
        !email.includes('+demo@') &&
        !email.endsWith('@example.com') &&
        !email.endsWith('.local') &&
        !email.startsWith('test@')
      )
    }
    const DAY = 24 * 60 * 60 * 1000
    const realUsers = users.filter(isReal)
    const lastSignIn = (u: any) =>
      u.last_sign_in_at ? new Date(u.last_sign_in_at).getTime() : 0
    const returnEligible = realUsers.filter((u) => now - created(u) >= DAY)
    const returned = returnEligible.filter(
      (u) => lastSignIn(u) - created(u) >= DAY,
    )
    const weekEligible = realUsers.filter((u) => now - created(u) >= 7 * DAY)
    const firstWeek = weekEligible.filter((u) => {
      const delta = lastSignIn(u) - created(u)
      return delta >= DAY && delta <= 7 * DAY
    })
    const pct = (n: number, d: number) =>
      d > 0 ? Math.round((n / d) * 100) : null
    const retention = {
      realUsers: realUsers.length,
      returned: {
        count: returned.length,
        of: returnEligible.length,
        pct: pct(returned.length, returnEligible.length),
      },
      firstWeek: {
        count: firstWeek.length,
        of: weekEligible.length,
        pct: pct(firstWeek.length, weekEligible.length),
      },
    }

    const recentUsers = [...users]
      .sort((a, b) => created(b) - created(a))
      .slice(0, 50)
      .map((u) => ({
        email: u.email || '',
        created_at: u.created_at,
        last_sign_in_at: u.last_sign_in_at || null,
        plan: planById.get(u.id) || 'free',
      }))

    res.json({
      totalUsers: users.length,
      usersLast7Days: users.filter((u) => created(u) >= days(7)).length,
      usersLast30Days: users.filter((u) => created(u) >= days(30)).length,
      plans: { pro: proCount, free: users.length - proCount },
      aiUsage: { today: aiToday, month: aiMonth },
      records: { transactions, debts, cards, subscriptions, assets },
      recentUsers,
      retention,
    })
  } catch (error: any) {
    console.error('❌ Admin overview error:', error)
    res.status(500).json({ error: 'Admin overview failed' })
  }
})

router.post('/set-plan', async (req: AuthRequest, res: Response) => {
  try {
    const email = String(req.body?.email || '').trim().toLowerCase()
    const plan = req.body?.plan
    if (!email || (plan !== 'pro' && plan !== 'free')) {
      return res.status(400).json({ error: 'email and plan (pro|free) required' })
    }

    // Buscar el usuario por correo en Auth.
    let target: any = null
    for (let page = 1; page <= 20 && !target; page++) {
      const { data, error } = await supabase.auth.admin.listUsers({
        page,
        perPage: 200,
      })
      if (error) throw error
      target = data.users.find(
        (u) => (u.email || '').toLowerCase() === email,
      )
      if (data.users.length < 200) break
    }
    if (!target) return res.status(404).json({ error: 'User not found' })

    const { error } = await supabase.from('user_plans').upsert({
      profile_id: target.id,
      plan,
      plan_expires_at: null,
      updated_at: new Date().toISOString(),
    })
    if (error) throw error

    res.json({ email, plan })
  } catch (error: any) {
    console.error('❌ Admin set-plan error:', error)
    res.status(500).json({ error: 'Set plan failed' })
  }
})

// Códigos promocionales: el servidor genera el código al azar
// (XXXX-XXXX-XXXX sin caracteres ambiguos); el admin solo elige
// meses, usos, vencimiento y un prefijo corto opcional.
router.post('/promo-codes', async (req: AuthRequest, res: Response) => {
  try {
    const months = Number(req.body?.months)
    const maxUses = Number(req.body?.maxUses)
    if (![1, 3, 6].includes(months)) {
      return res.status(400).json({ error: 'months must be 1, 3 or 6' })
    }
    if (!Number.isInteger(maxUses) || maxUses < 1 || maxUses > 10000) {
      return res.status(400).json({ error: 'maxUses must be 1-10000' })
    }
    let expiresAt: string | null = null
    if (req.body?.expiresAt) {
      const d = new Date(req.body.expiresAt)
      if (isNaN(d.getTime())) {
        return res.status(400).json({ error: 'expiresAt invalid' })
      }
      expiresAt = d.toISOString()
    }

    // Reintenta si el azar choca con un código existente (unique).
    for (let attempt = 0; attempt < 5; attempt++) {
      const code = generatePromoCode(req.body?.prefix)
      const { data, error } = await supabase
        .from('promo_codes')
        .insert({ code, months, max_uses: maxUses, expires_at: expiresAt })
        .select('id, code, months, max_uses, uses, expires_at, active, created_at')
        .single()
      if (!error && data) return res.status(201).json(data)
      if (error && error.code !== '23505') throw error
    }
    res.status(500).json({ error: 'Could not generate code' })
  } catch (error: any) {
    console.error('❌ Admin promo create error:', error)
    res.status(500).json({ error: 'Create promo code failed' })
  }
})

router.get('/promo-codes', async (_req: AuthRequest, res: Response) => {
  try {
    const { data, error } = await supabase
      .from('promo_codes')
      .select('id, code, months, max_uses, uses, expires_at, active, created_at')
      .order('created_at', { ascending: false })
      .limit(100)
    if (error) {
      // Tabla aún no creada (migración pendiente): lista vacía.
      if (error.code === 'PGRST205' || error.code === '42P01') {
        return res.json({ codes: [], migrationPending: true })
      }
      throw error
    }
    res.json({ codes: data || [] })
  } catch (error: any) {
    console.error('❌ Admin promo list error:', error)
    res.status(500).json({ error: 'List promo codes failed' })
  }
})

router.post(
  '/promo-codes/:id/deactivate',
  async (req: AuthRequest, res: Response) => {
    try {
      const { data, error } = await supabase
        .from('promo_codes')
        .update({ active: false })
        .eq('id', req.params.id)
        .select('id, code, active')
      if (error) throw error
      if (!data || data.length === 0) {
        return res.status(404).json({ error: 'Code not found' })
      }
      res.json(data[0])
    } catch (error: any) {
      console.error('❌ Admin promo deactivate error:', error)
      res.status(500).json({ error: 'Deactivate failed' })
    }
  },
)

// Correo de relanzamiento a usuarios anteriores (texto aprobado
// 14-dic-2026). Por defecto dry-run: devuelve solo conteos. El envío
// real exige confirmación explícita en el cuerpo, además de ser admin.
router.post('/relaunch-email', async (req: AuthRequest, res: Response) => {
  try {
    if (req.body?.confirm !== 'ENVIAR') {
      return res.json({ dryRun: true, ...(await planRelaunch()) })
    }
    const result = await sendRelaunch()
    if (!result.configured) return res.status(503).json({ error: 'not-configured', ...result })
    if ('migrationPending' in result && result.migrationPending) {
      return res.status(503).json({ error: 'migration-pending', ...result })
    }
    res.json({ dryRun: false, ...result })
  } catch (error: any) {
    console.error('❌ Admin relaunch error:', error)
    res.status(500).json({ error: 'Relaunch failed' })
  }
})

// Registrar una baja de correo: alguien respondió «salir» y ningún
// correo de retención/lead/relanzamiento/semanal le vuelve a escribir.
router.post('/email-opt-out', async (req: AuthRequest, res: Response) => {
  const email = String(req.body?.email || '').trim().toLowerCase()
  if (!email || !email.includes('@')) {
    return res.status(400).json({ error: 'invalid-email' })
  }
  const ok = await registerOptOut(email)
  if (!ok) return res.status(503).json({ error: 'opt-out-failed' })
  res.json({ ok: true, email })
})

export default router
