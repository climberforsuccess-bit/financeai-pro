import { getSupabase } from '../utils/supabase.js'

// Engine 6 (AI Insights) — Context Builder + capa determinista + Action Center.
// Regla del board: el modelo explica, no calcula. Todas las cifras salen de
// aquí, calculadas en el servidor desde Supabase con el profile_id autenticado.
// El cliente ya no envía datos financieros a la ruta de IA.

export interface DebtFact {
  name: string
  balance: number
  apr: number
  monthlyInterest: number
  minimumPayment: number
  debtType: string
}

export interface FinancialFacts {
  totalDebt: number
  debtCount: number
  weightedApr: number
  monthlyInterest: number
  highestAprDebt: DebtFact | null
  smallestDebt: DebtFact | null
  avalancheOrder: string[]
  snowballOrder: string[]
  income30: number
  expenses30: number
  cashflow30: number
  savingsRate: number | null
  subscriptionsMonthly: number
  subscriptionsCount: number
  largestSubscription: { name: string; monthlyCost: number } | null
  goalsSaved: number
  goalsTarget: number
  goalsCount: number
  maxCardUtilization: number | null
  lastTransactions: Array<{ description: string; type: string; amount: number; date: string }>
}

export interface FinancialAction {
  id: string
  title: string
  detail: string
  impactMonthly: number
  priority: 'high' | 'medium' | 'low'
}

const round2 = (n: number) => Math.round(n * 100) / 100
const num = (v: any) => Number(v || 0)

function monthlyCost(sub: any): number {
  const amount = num(sub.amount ?? sub.cost ?? sub.monthly_cost)
  switch ((sub.billing_cycle || 'monthly').toLowerCase()) {
    case 'yearly':
    case 'annual':
      return amount / 12
    case 'weekly':
      return amount * 4.33
    case 'quarterly':
      return amount / 3
    default:
      return amount
  }
}

export async function buildFinancialContext(profileId: string): Promise<FinancialFacts> {
  const supabase = getSupabase()
  const since30 = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString()

  const [debtsRes, cardsRes, txRes, subsRes, goalsRes] = await Promise.all([
    supabase.from('debts').select('name,total_amount,current_balance,amount_paid,interest_rate,minimum_payment,debt_type')
      .eq('profile_id', profileId),
    supabase.from('cards').select('name,bank,balance,limit_amount,apr').eq('profile_id', profileId),
    supabase.from('transactions').select('description,amount,type,date,category')
      .eq('profile_id', profileId).gte('date', since30).order('date', { ascending: false }).limit(200),
    supabase.from('subscriptions').select('name,amount,billing_cycle,status')
      .eq('profile_id', profileId).eq('status', 'active'),
    supabase.from('goals').select('name,target_amount,current_amount,status').eq('profile_id', profileId),
  ])

  const debts: DebtFact[] = (debtsRes.data || [])
    .filter((d: any) => num(d.current_balance) > 0)
    .map((d: any) => ({
      name: d.name || 'Deuda',
      balance: round2(num(d.current_balance)),
      apr: num(d.interest_rate),
      monthlyInterest: round2((num(d.current_balance) * num(d.interest_rate)) / 100 / 12),
      minimumPayment: num(d.minimum_payment),
      debtType: d.debt_type || 'other',
    }))

  const cards = (cardsRes.data || []).filter((c: any) => num(c.balance) > 0)
  for (const c of cards) {
    debts.push({
      name: c.bank || c.name || 'Tarjeta',
      balance: round2(num(c.balance)),
      apr: num(c.apr),
      monthlyInterest: round2((num(c.balance) * num(c.apr)) / 100 / 12),
      minimumPayment: 0,
      debtType: 'credit_card',
    })
  }

  const totalDebt = round2(debts.reduce((s, d) => s + d.balance, 0))
  const monthlyInterest = round2(debts.reduce((s, d) => s + d.monthlyInterest, 0))
  const weightedApr = totalDebt > 0
    ? round2(debts.reduce((s, d) => s + d.balance * d.apr, 0) / totalDebt)
    : 0
  const byApr = [...debts].sort((a, b) => b.apr - a.apr)
  const byBalance = [...debts].sort((a, b) => a.balance - b.balance)

  const txs = txRes.data || []
  const income30 = round2(txs.filter((t: any) => t.type === 'income').reduce((s: number, t: any) => s + num(t.amount), 0))
  const expenses30 = round2(txs.filter((t: any) => t.type === 'expense').reduce((s: number, t: any) => s + num(t.amount), 0))

  const subs: Array<{ name: string; monthlyCost: number }> = (subsRes.data || []).map((s: any) => ({ name: s.name || 'Suscripción', monthlyCost: round2(monthlyCost(s)) }))
  const goals = goalsRes.data || []

  const utilizations = (cardsRes.data || [])
    .filter((c: any) => num(c.limit_amount) > 0)
    .map((c: any) => round2((num(c.balance) / num(c.limit_amount)) * 100))

  return {
    totalDebt,
    debtCount: debts.length,
    weightedApr,
    monthlyInterest,
    highestAprDebt: byApr[0] || null,
    smallestDebt: byBalance[0] || null,
    avalancheOrder: byApr.map((d) => d.name),
    snowballOrder: byBalance.map((d) => d.name),
    income30,
    expenses30,
    cashflow30: round2(income30 - expenses30),
    savingsRate: income30 > 0 ? round2(((income30 - expenses30) / income30) * 100) : null,
    subscriptionsMonthly: round2(subs.reduce((s, x) => s + x.monthlyCost, 0)),
    subscriptionsCount: subs.length,
    largestSubscription: subs.sort((a, b) => b.monthlyCost - a.monthlyCost)[0] || null,
    goalsSaved: round2(goals.reduce((s: number, g: any) => s + num(g.current_amount), 0)),
    goalsTarget: round2(goals.reduce((s: number, g: any) => s + num(g.target_amount), 0)),
    goalsCount: goals.length,
    maxCardUtilization: utilizations.length ? Math.max(...utilizations) : null,
    lastTransactions: txs.slice(0, 5).map((t: any) => ({
      description: t.description || t.category || '',
      type: t.type,
      amount: num(t.amount),
      date: t.date,
    })),
  }
}

// Financial Action Center: acciones priorizadas por impacto en dólares,
// calculadas sin modelo. El usuario decide; la app no mueve dinero.
export function buildActionCenter(f: FinancialFacts, language: 'en' | 'es' = 'es'): FinancialAction[] {
  const es = language === 'es'
  const actions: FinancialAction[] = []

  if (f.highestAprDebt && f.highestAprDebt.apr >= 15) {
    const d = f.highestAprDebt
    actions.push({
      id: 'avalanche-first',
      title: es ? `Ataca primero ${d.name}` : `Attack ${d.name} first`,
      detail: es
        ? `Es tu deuda más cara: $${d.balance} al ${d.apr}% anual, unos $${d.monthlyInterest} de interés al mes. Todo pago extra va aquí antes que a cualquier otra deuda.`
        : `Your most expensive debt: $${d.balance} at ${d.apr}% APR, about $${d.monthlyInterest} in monthly interest. Every extra payment goes here before any other debt.`,
      impactMonthly: d.monthlyInterest,
      priority: d.apr >= 25 ? 'high' : 'medium',
    })
  }

  if (f.cashflow30 < 0) {
    actions.push({
      id: 'negative-cashflow',
      title: es ? 'Flujo negativo en 30 días' : 'Negative cash flow in 30 days',
      detail: es
        ? `Gastaste $${f.expenses30} e ingresaron $${f.income30}: faltan $${Math.abs(f.cashflow30)}. Sin corregir esto, cualquier plan de deuda se financia con más deuda.`
        : `You spent $${f.expenses30} against $${f.income30} of income: $${Math.abs(f.cashflow30)} short. Until this is fixed, any debt plan is funded with more debt.`,
      impactMonthly: Math.abs(f.cashflow30),
      priority: 'high',
    })
  }

  if (f.maxCardUtilization !== null && f.maxCardUtilization > 30) {
    actions.push({
      id: 'card-utilization',
      title: es ? 'Utilización de tarjeta alta' : 'High card utilization',
      detail: es
        ? `Tu tarjeta más cargada está al ${f.maxCardUtilization}% de su límite. Bajarla del 30% ayuda a tu crédito y corta interés.`
        : `Your most loaded card is at ${f.maxCardUtilization}% of its limit. Getting it under 30% helps your credit and cuts interest.`,
      impactMonthly: 0,
      priority: f.maxCardUtilization > 80 ? 'high' : 'medium',
    })
  }

  if (f.largestSubscription && f.subscriptionsMonthly > 0) {
    const s = f.largestSubscription
    actions.push({
      id: 'review-subscriptions',
      title: es ? 'Revisa tus suscripciones' : 'Review your subscriptions',
      detail: es
        ? `Pagas $${f.subscriptionsMonthly} al mes en ${f.subscriptionsCount} suscripciones. La mayor es ${s.name} ($${s.monthlyCost}/mes): si no la usas, ese dinero va directo a tu deuda más cara.`
        : `You pay $${f.subscriptionsMonthly} a month across ${f.subscriptionsCount} subscriptions. The largest is ${s.name} ($${s.monthlyCost}/mo): if unused, that money goes straight to your most expensive debt.`,
      impactMonthly: s.monthlyCost,
      priority: 'medium',
    })
  }

  if (f.totalDebt === 0) {
    actions.push({
      id: 'no-debt',
      title: es ? 'Sin deudas registradas' : 'No registered debt',
      detail: es
        ? `No tienes deudas en la app y llevas $${f.goalsSaved} ahorrados en metas. El siguiente paso es fondo de emergencia e inversión, en ese orden.`
        : `No debt in the app and $${f.goalsSaved} saved toward goals. Next step is an emergency fund, then investing, in that order.`,
      impactMonthly: 0,
      priority: 'low',
    })
  } else if (f.smallestDebt && f.debtCount > 1 && f.smallestDebt.name !== f.highestAprDebt?.name) {
    const d = f.smallestDebt
    actions.push({
      id: 'snowball-option',
      title: es ? `Victoria rápida: ${d.name}` : `Quick win: ${d.name}`,
      detail: es
        ? `Tu deuda más pequeña es ${d.name} ($${d.balance}). Eliminarla libera un pago mensual y momentum, aunque la avalancha ahorra más interés.`
        : `Your smallest debt is ${d.name} ($${d.balance}). Killing it frees a monthly payment and momentum, though avalanche saves more interest.`,
      impactMonthly: d.minimumPayment,
      priority: 'low',
    })
  }

  const rank = { high: 0, medium: 1, low: 2 }
  return actions
    .sort((a, b) => rank[a.priority] - rank[b.priority] || b.impactMonthly - a.impactMonthly)
    .slice(0, 5)
}

export interface AIInsight {
  title: string
  message: string
  priority: 'high' | 'medium' | 'low'
}

// Insights deterministas: el respaldo cuando no hay modelo, se acabó el tope
// diario o el candado Validation rechaza la salida del modelo.
export function deterministicInsights(actions: FinancialAction[]): AIInsight[] {
  return actions.slice(0, 3).map((a) => ({ title: a.title, message: a.detail, priority: a.priority }))
}

// Candado Validation (Engine 7): ningún número del modelo puede salir si no
// está en los hechos calculados. Enteros pequeños (días, conteos) se permiten.
export function validateInsights(
  insights: AIInsight[],
  facts: FinancialFacts,
  actions: FinancialAction[]
): { ok: boolean; invented: number[] } {
  const allowed: number[] = []
  const collect = (v: any) => {
    if (typeof v === 'number' && Number.isFinite(v)) allowed.push(Math.abs(v))
    else if (Array.isArray(v)) v.forEach(collect)
    else if (v && typeof v === 'object') Object.values(v).forEach(collect)
  }
  collect(facts)
  collect(actions)

  // Regex: \d+ primero; con \d{1,3} inicial, "1200" se parseaba como 120
  // y la validación rechazaba cifras correctas sin separador de miles
  // (visto 19-dic-2026 migrando a gpt-6-luna, que escribe 1200 sin coma).
  const invented: number[] = []
  for (const insight of insights) {
    const text = `${insight.title} ${insight.message}`
    const numbers = text.match(/\d+(?:,\d{3})*(?:\.\d+)?/g) || []
    for (const raw of numbers) {
      const n = parseFloat(raw.replace(/,/g, ''))
      if (Number.isInteger(n) && n <= 31) continue
      const match = allowed.some((a) => Math.abs(a - n) <= Math.max(1, a * 0.01))
      if (!match) invented.push(n)
    }
  }
  return { ok: invented.length === 0, invented }
}
