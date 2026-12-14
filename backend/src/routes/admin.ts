import { Router, Response, NextFunction } from 'express'
import { supabase } from '../lib/supabase.js'
import { AuthRequest } from '../middleware/auth.js'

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

export default router
