import { useEffect, useState } from 'react'
import { useAuthStore } from '../stores/authStore'
import { useLanguage } from '../context/LanguageContext'
import LanguageToggle from '../components/LanguageToggle'
import apiClient from '../services/apiClient'
import { Link } from 'react-router-dom'
import { upcomingDues } from '../lib/cardDue'
import { useFreedMinimumChoice } from '../lib/freedMinimum'
import { reminderDue, useGoalReminders } from '../lib/goalReminders'
import Onboarding, { markOnboarding, onboardingDismissed } from '../components/Onboarding'

const money = (n: number) => `$${n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`

export default function Dashboard() {
  const { session, user } = useAuthStore()
  const [onbState, setOnbState] = useState<'auto' | 'open' | 'closed'>('auto')
  const [refreshKey, setRefreshKey] = useState(0)
  const { t, language } = useLanguage()
  const es = language === 'es'
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [data, setData] = useState<any>(null)
  // La app no asume el destino del mínimo liberado: decide la persona.
  const [freedChoice] = useFreedMinimumChoice()
  const goalReminders = useGoalReminders()

  useEffect(() => {
    if (!session?.access_token) return
    const loadDashboard = async () => {
      try {
        setError(null)
        await apiClient.post('/api/subscriptions/process-due', {}).catch(() => {})
        if (!sessionStorage.getItem('welcome-checked')) {
          sessionStorage.setItem('welcome-checked', '1')
          apiClient.post('/api/welcome', {}).catch(() => {})
        }
        // Las cuatro lecturas en paralelo: una sola espera, no dos.
        const [response, debtsRes, txRes, cardsRes] = await Promise.all([
          apiClient.get('/api/dashboard'),
          apiClient.get('/api/debts').catch(() => ({ data: { data: [] } })),
          apiClient.get('/api/transactions').catch(() => ({ data: { data: [] } })),
          apiClient.get('/api/cards').catch(() => ({ data: { data: [] } })),
        ])
        const dash = response.data.data
        try {
          dash.allCards = cardsRes.data.data || []
          dash.allDebts = debtsRes.data.data || []
          const now = new Date()
          const monthKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`
          dash.monthIncome = (txRes.data.data || [])
            .filter((tx: any) => tx.type === 'income' && tx.date &&
              String(tx.date).slice(0, 7) === monthKey)
            .reduce((sum: number, tx: any) => sum + (Number(tx.amount) || 0), 0)
        } catch { dash.allDebts = []; dash.allCards = []; dash.monthIncome = 0 }
        setData(dash)
      } catch (err: any) {
        setError(err.response?.data?.error || err.message || t('dashboard.error'))
      } finally { setLoading(false) }
    }
    loadDashboard()
  }, [session?.access_token, t, refreshKey])

  if (loading) return <div className="p-8">{t('dashboard.loading')}</div>
  if (error) return <div className="p-8 text-red-600">{t('dashboard.error')}: {error}</div>
  if (!data) return <div className="p-8">{t('dashboard.noData')}</div>

  const { lastTransactions = [], subscriptions = [] } = data
  const debts: any[] = data.allDebts || []
  const cards: any[] = (data.allCards || []).filter((c: any) => c.card_type !== 'debit')

  // Onboarding: solo usuario nuevo sin tarjetas ni deudas, y solo si no
  // lo saltó o completó antes en este dispositivo. Nunca bloquea.
  const hasAnyData = (data.allCards || []).length > 0 || debts.length > 0
  const showOnboarding = onbState === 'open' ||
    (onbState === 'auto' && !hasAnyData && !onboardingDismissed(user?.id))

  // Deuda total real: deudas manuales + saldos de tarjetas de crédito.
  const items = [
    // Deudas ligadas a una tarjeta ya cuentan como tarjeta: no duplicar.
    ...debts.filter(d => !d.card_id && (Number(d.current_balance) || 0) > 0).map(d => ({
      name: d.name, balance: Number(d.current_balance) || 0,
      apr: Number(d.interest_rate) || 0, minimum: Number(d.minimum_payment) || 0,
      initial: Number(d.total_amount) || 0, to: '/debts', isCard: false,
    })),
    ...cards.filter(c => (Number(c.balance) || 0) > 0).map(c => ({
      name: c.name, balance: Number(c.balance) || 0,
      apr: Number(c.apr) || 0, minimum: Number(c.minimum_payment) || 0,
      initial: Number(c.initial_balance) || 0, to: '/cards', isCard: true,
    })),
  ]
  const totalDebt = items.reduce((s, i) => s + i.balance, 0)

  // Héroe: proyección pagando mínimos registrados, con interés.
  // El mínimo liberado solo ataca la siguiente deuda si la persona
  // así lo decidió; si va a su meta o aún no decide, no se recicla.
  let payoffMonths: number | null = null
  const missingMinimums = items.filter(i => i.minimum <= 0)
  if (items.length > 0 && missingMinimums.length === 0) {
    const sim = items.map(i => ({ ...i }))
    const totalMinimums = sim.reduce((sum, b) => sum + b.minimum, 0)
    let months = 0
    while (sim.some(b => b.balance > 0) && months < 600) {
      months++
      for (const b of sim) {
        if (b.balance > 0) b.balance += b.balance * (b.apr / 100 / 12)
      }
      let remaining = totalMinimums
      for (const b of sim) {
        if (b.balance <= 0 || remaining <= 0) continue
        const pay = Math.min(b.minimum, b.balance, remaining)
        b.balance -= pay
        remaining -= pay
      }
      if (freedChoice === 'next-debt' && remaining > 0) {
        const target = [...sim].filter(b => b.balance > 0)
          .sort((a, b) => b.apr - a.apr || b.balance * b.apr - a.balance * a.apr)[0]
        if (target) target.balance = Math.max(0, target.balance - remaining)
      }
    }
    if (months < 600) payoffMonths = months
  }
  const freeDate = payoffMonths !== null
    ? new Date(new Date().getFullYear(), new Date().getMonth() + payoffMonths, 1)
    : null

  // Próximo paso único: mayor interés mensual = mayor impacto en dólares.
  const top = [...items].sort((a, b) => b.balance * b.apr - a.balance * a.apr)[0]
  const topInterest = top ? top.balance * top.apr / 1200 : 0

  // Semáforo: pronóstico 30 días resumido.
  const now = new Date()
  const in30 = new Date(now.getTime() + 30 * 86400000)
  const subsDue = (subscriptions || []).filter((s: any) => {
    if (!s.next_billing_date) return false
    const d = new Date(s.next_billing_date + 'T00:00:00')
    return d >= new Date(now.toDateString()) && d <= in30
  })
  const subsTotal = subsDue.reduce((s: number, x: any) => s + (Number(x.my_share ?? x.amount) || 0), 0)
  const minimums = items.reduce((s, i) => s + i.minimum, 0)
  const cardsMinimums = items.filter(i => i.isCard).reduce((s, i) => s + i.minimum, 0)
  const otherMinimums = items.filter(i => !i.isCard).reduce((s, i) => s + i.minimum, 0)
  const committed = subsTotal + minimums
  const income = Number(data.monthIncome) || 0
  const freeFlow = income - committed
  const light = income <= 0 ? 'gray' : freeFlow >= committed * 0.25 ? 'green' : freeFlow >= 0 ? 'amber' : 'red'
  const lightCls = { green: 'bg-green-400', amber: 'bg-amber-400', red: 'bg-red-400', gray: 'bg-slate-500' }[light]

  // Progreso total contra punto de partida confiable.
  const withInitial = items.filter(i => i.initial > 0)
  const initialTotal = withInitial.reduce((s, i) => s + i.initial, 0)
  const currentOfInitial = withInitial.reduce((s, i) => s + i.balance, 0)
  const progressPct = initialTotal > 0 ? Math.max(0, Math.min(100, (initialTotal - currentOfInitial) / initialTotal * 100)) : null

  const dues = upcomingDues(cards as any[]).filter(({ due }) => due.daysLeft <= 7)

  // Recordatorio de aporte a metas: solo el día que la persona fijó,
  // con el monto que fijó, y si no aportó este mes. Nada asumido.
  const dueReminders = ((data.goals || []) as any[])
    .filter(g => Number(g.current_amount) < Number(g.target_amount) && g.status !== 'completed')
    .map(g => ({ goal: g, reminder: goalReminders[g.id] }))
    .filter(x => x.reminder && reminderDue(x.reminder))

  return (
    <div className="p-4 sm:p-8 max-w-6xl mx-auto">
      <div className="flex justify-between items-center mb-6">
        <h1 className="text-3xl sm:text-4xl font-bold text-white">{t('dashboard.title')}</h1>
        <LanguageToggle />
      </div>

      {showOnboarding && (
        <Onboarding
          onSkip={() => { markOnboarding(user?.id, 'skipped'); setOnbState('closed') }}
          onDone={() => {
            markOnboarding(user?.id, 'done'); setOnbState('closed')
            setLoading(true); setRefreshKey(k => k + 1)
          }}
        />
      )}

      {/* 1. HÉROE */}
      <div className="rounded-2xl p-6 sm:p-8 mb-6 bg-gradient-to-br from-[#132c4f] to-[#081426] border border-cyan-300/30">
        {items.length === 0 ? (
          <>
            <p className="text-3xl sm:text-4xl font-bold text-green-400">{es ? '🎉 Sin deudas registradas' : '🎉 No debts on record'}</p>
            <p className="text-slate-300 mt-2">{es ? 'Si tienes alguna deuda o tarjeta con saldo, regístrala y aquí verás tu fecha libre de deuda.' : 'If you have any debt or card balance, log it and your debt-free date will show here.'}</p>
            {!showOnboarding && !hasAnyData && (
              <button type="button" onClick={() => setOnbState('open')}
                className="mt-4 bg-amber-400 text-slate-900 font-bold px-5 py-3 rounded-xl">
                {es ? 'Empezar en 2 minutos' : 'Start in 2 minutes'}
              </button>
            )}
          </>
        ) : freeDate ? (
          <>
            <p className="text-slate-300 text-sm">{es ? 'Libre de deudas el' : 'Debt-free on'}</p>
            <p className="text-4xl sm:text-5xl font-bold text-cyan-300 first-letter:uppercase">
              {freeDate.toLocaleDateString(es ? 'es-US' : 'en-US', { month: 'long', year: 'numeric' })}
            </p>
            <p className="text-slate-300 mt-2">
              {es ? `Faltan ${payoffMonths} meses pagando tus mínimos · Deuda total ${money(totalDebt)}`
                  : `${payoffMonths} months to go paying your minimums · Total debt ${money(totalDebt)}`}
            </p>
            <p className="text-slate-400 mt-1 text-sm">
              {freedChoice === 'next-debt'
                ? (es ? 'Según tu decisión, el mínimo liberado ataca la siguiente deuda.'
                      : 'Per your decision, the freed minimum attacks the next debt.')
                : freedChoice === 'goal'
                  ? (es ? 'Según tu decisión, el mínimo liberado va a tu meta: esta fecha no lo recicla a otra deuda.'
                        : 'Per your decision, the freed minimum goes to your goal: this date does not roll it into another debt.')
                  : (es ? 'Sin reciclar mínimos liberados, porque aún no decides qué hacer con ese dinero. Escógelo en Deudas o Metas.'
                        : 'Freed minimums are not rolled over, because you have not decided what to do with that money yet. Choose in Debts or Goals.')}
            </p>
          </>
        ) : (
          <>
            <p className="text-slate-300 text-sm">{es ? 'Deuda total' : 'Total debt'}</p>
            <p className="text-4xl sm:text-5xl font-bold text-white">{money(totalDebt)}</p>
            <p className="text-amber-300 mt-2 text-sm">
              {es ? `Añade el pago mínimo de ${missingMinimums.map(i => i.name).join(', ')} y te calculo tu fecha libre de deuda.`
                  : `Add the minimum payment for ${missingMinimums.map(i => i.name).join(', ')} and I'll calculate your debt-free date.`}
            </p>
          </>
        )}
        {progressPct !== null && (
          <div className="mt-5">
            <div className="flex justify-between text-xs text-slate-400 mb-1">
              <span>{es ? 'Progreso desde tu punto de partida' : 'Progress from your starting point'}</span>
              <span>{progressPct.toFixed(0)}% · {money(initialTotal - currentOfInitial)} {es ? 'menos' : 'less'}</span>
            </div>
            <div className="h-2.5 rounded-full bg-slate-700 overflow-hidden">
              <div className="h-full bg-green-400 rounded-full" style={{ width: `${progressPct}%` }} />
            </div>
          </div>
        )}
      </div>

      {/* 2. PRÓXIMO PASO + 3. SEMÁFORO */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mb-6">
        <div className="bg-[#132c4f] rounded-xl shadow p-6">
          <h2 className="text-lg font-bold text-white mb-2">{es ? 'Tu próximo paso' : 'Your next step'}</h2>
          {top ? (
            <>
              <p className="text-slate-200">
                {es ? <>Ataca <b>{top.name}</b> ({top.apr}% APR): te cuesta <b className="text-red-400">{money(topInterest)}/mes</b> en interés, más que ninguna otra.</>
                    : <>Attack <b>{top.name}</b> ({top.apr}% APR): it costs you <b className="text-red-400">{money(topInterest)}/month</b> in interest, more than any other.</>}
              </p>
              <Link to={top.to} className="inline-block mt-4 bg-amber-400 text-slate-900 font-semibold px-4 py-2 rounded-lg">
                {es ? 'Registrar un pago' : 'Log a payment'}
              </Link>
            </>
          ) : (
            <p className="text-slate-300">{es ? 'Sin deudas con saldo, tu próximo paso es tu meta de ahorro.' : 'With no balances, your next step is your savings goal.'}</p>
          )}
        </div>

        <div className="bg-[#132c4f] rounded-xl shadow p-6">
          <h2 className="text-lg font-bold text-white mb-2 flex items-center gap-2">
            <span className={`inline-block w-3.5 h-3.5 rounded-full ${lightCls}`} />
            {es ? 'Semáforo del mes' : 'Month traffic light'}
          </h2>
          {income > 0 ? (
            <p className="text-slate-200">
              {es ? <>Flujo libre estimado: <b className={freeFlow >= 0 ? 'text-green-400' : 'text-red-400'}>{money(freeFlow)}</b> tras {money(committed)} en mínimos y suscripciones de los próximos 30 días.</>
                  : <>Estimated free flow: <b className={freeFlow >= 0 ? 'text-green-400' : 'text-red-400'}>{money(freeFlow)}</b> after {money(committed)} in minimums and subscriptions over the next 30 days.</>}
            </p>
          ) : (
            <p className="text-slate-200">
              {es ? <>Salidas comprometidas en 30 días: <b>{money(committed)}</b> (mínimos {money(minimums)} + suscripciones {money(subsTotal)}). Registra tu ingreso del mes y te muestro tu flujo libre.</>
                  : <>Committed outflows in 30 days: <b>{money(committed)}</b> (minimums {money(minimums)} + subscriptions {money(subsTotal)}). Log this month's income to see your free flow.</>}
            </p>
          )}
          {items.length > 0 && (
            <div className="mt-4 rounded-lg bg-[#0d2242] border border-orange-300/25 px-3 py-2.5">
              <p className="text-sm text-slate-200">
                {es ? <>Tu pago mínimo mensual total{missingMinimums.length > 0 ? ' (al menos)' : ''}: <b className="text-orange-300">{money(minimums)}/mes</b></>
                    : <>Your total monthly minimum payment{missingMinimums.length > 0 ? ' (at least)' : ''}: <b className="text-orange-300">{money(minimums)}/mo</b></>}
              </p>
              <p className="text-xs text-slate-400 mt-1">
                {es ? `Tarjetas ${money(cardsMinimums)} + otras deudas ${money(otherMinimums)}. Todo lo que pagues por encima de eso es tu ataque.`
                    : `Cards ${money(cardsMinimums)} + other debts ${money(otherMinimums)}. Everything you pay above it is your attack.`}
              </p>
              {missingMinimums.length > 0 && (
                <p className="text-xs text-amber-300 mt-1">
                  {es ? `Total incompleto: falta el mínimo de ${missingMinimums.map(i => i.name).join(', ')}.`
                      : `Incomplete total: minimum missing for ${missingMinimums.map(i => i.name).join(', ')}.`}
                </p>
              )}
            </div>
          )}
          <p className="text-slate-500 text-xs mt-3">
            {es ? 'Fórmula: ingresos registrados este mes − (mínimos + suscripciones con cobro en 30 días, tu parte si es compartida).'
                : 'Formula: income logged this month − (minimums + subscriptions billing within 30 days, your share if shared).'}
          </p>
        </div>
      </div>

      {/* 4. VENCIMIENTOS DE LA SEMANA */}
      {dues.length > 0 && (
        <div className="bg-[#132c4f] rounded-xl shadow p-6 mb-6">
          <h2 className="text-lg font-bold text-white mb-3">{es ? 'Vence esta semana' : 'Due this week'}</h2>
          <ul className="space-y-2">
            {dues.map(({ card, due }: any) => (
              <li key={card.id}>
                <Link to="/cards" className={`flex justify-between gap-2 text-sm rounded-lg px-3 py-2 border ${due.overdue || due.daysLeft <= 3 ? 'bg-red-500/15 border-red-400/40 text-red-200' : 'bg-amber-500/15 border-amber-400/40 text-amber-200'}`}>
                  <span>{card.name} · {due.overdue ? (es ? 'venció' : 'overdue') : due.daysLeft === 0 ? (es ? 'vence hoy' : 'due today') : es ? `vence en ${due.daysLeft} día(s)` : `due in ${due.daysLeft} day(s)`}</span>
                  <span className="font-semibold">{es ? 'Mínimo' : 'Minimum'} {money(Number(card.minimum_payment) || 0)}</span>
                </Link>
              </li>
            ))}
          </ul>
        </div>
      )}


      {/* RECORDATORIO DE APORTE A METAS */}
      {dueReminders.length > 0 && (
        <div className="bg-[#132c4f] border border-green-400/40 rounded-xl shadow p-6 mb-6">
          <h2 className="text-lg font-bold text-white mb-3">🔔 {es ? 'Tu recordatorio de aporte' : 'Your contribution reminder'}</h2>
          <ul className="space-y-2">
            {dueReminders.map(({ goal, reminder }: any) => (
              <li key={goal.id}>
                <Link to="/goals" className="flex justify-between gap-2 text-sm rounded-lg px-3 py-2 border bg-green-500/15 border-green-400/40 text-green-200">
                  <span>{es ? `Hoy toca aportar a ${goal.name}, como tú lo fijaste` : `Today is your day to add to ${goal.name}, as you set it`}</span>
                  <span className="font-semibold">{money(reminder.amount)}</span>
                </Link>
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* 5. ÚLTIMAS 5 TRANSACCIONES */}
      <div className="bg-[#132c4f] rounded-xl shadow p-6">
        <div className="flex justify-between items-center mb-3">
          <h2 className="text-lg font-bold text-white">{t('dashboard.recentTransactions')}</h2>
          <Link to="/transactions" className="text-cyan-300 text-sm font-medium">{es ? 'Ver todas' : 'See all'} →</Link>
        </div>
        {lastTransactions.length > 0 ? (
          <ul className="divide-y divide-slate-700/60">
            {lastTransactions.slice(0, 5).map((tx: any) => (
              <li key={tx.id} className="py-2.5 flex justify-between gap-3 text-sm">
                <span className="text-slate-100 truncate">{tx.description}
                  <span className="text-slate-500 text-xs ml-2">{new Date(String(tx.date).slice(0, 10) + 'T00:00:00').toLocaleDateString(es ? 'es-US' : 'en-US')}</span>
                </span>
                <span className={`font-semibold whitespace-nowrap ${tx.type === 'income' ? 'text-green-400' : 'text-white'}`}>
                  {tx.type === 'income' ? '+' : '−'}{money(Number(tx.amount) || 0)}
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-slate-400">{t('dashboard.noTransactions')}</p>
        )}
      </div>
    </div>
  )
}
