import { useEffect, useMemo, useState } from 'react'
import { useAuthStore } from '../stores/authStore'
import { useLanguage } from '../context/LanguageContext'
import DebtDetailModal from '../components/DebtDetailModal'
import FreedMinimumSelector from '../components/FreedMinimumSelector'
import DebtFreedCelebration from '../components/DebtFreedCelebration'
import { useFreedMinimumChoice } from '../lib/freedMinimum'
import apiClient from '../services/apiClient'
import {
  calculateAvalancheStrategy,
  calculateSnowballStrategy,
  calculateConsolidationStrategy,
  calculateHybridStrategy,
  PayoffPlan,
  SimulatableDebt,
} from '../lib/debt-strategies'

interface Debt {
  id: string
  name: string
  total_amount: number
  current_balance: number
  amount_paid: number
  interest_rate: number
  debt_type: string
  status: string
  is_card?: boolean
  bank?: string
  due_date?: string
  minimum_payment?: number
  interest_accrued?: number
  payment_frequency?: string
  currency?: string
  card_id?: string | null
}

interface Card {
  id: string
  name: string
  card_type: 'credit' | 'debit'
  card_number: string
  bank: string
  balance: number
  limit_amount?: number
  apr?: number
  utilization_ratio?: number
  minimum_payment?: number
  initial_balance?: number | null
}

export default function Debts() {
  const { session } = useAuthStore()
  const { t, language } = useLanguage()
  const [debts, setDebts] = useState<Debt[]>([])
  const [cards, setCards] = useState<Card[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [showForm, setShowForm] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [selectedDebt, setSelectedDebt] = useState<Debt | null>(null)
  const [monthlyBudget, setMonthlyBudget] = useState('')
  const [strategy, setStrategy] = useState<'avalanche' | 'snowball' | 'consolidation' | 'hybrid'>('avalanche')
  const [simPlan, setSimPlan] = useState<PayoffPlan | null>(null)
  const [simOther, setSimOther] = useState<PayoffPlan | null>(null)
  const [simError, setSimError] = useState<string | null>(null)
  const [payDebt, setPayDebt] = useState<any | null>(null)
  const [payAmount, setPayAmount] = useState('')
  const [payDate, setPayDate] = useState(new Date().toISOString().split('T')[0])
  const [paying, setPaying] = useState(false)
  const [extraMonthly, setExtraMonthly] = useState(200)
  // La app no asume el destino del mínimo liberado: decide la persona.
  const [freedChoice, setFreedChoice] = useFreedMinimumChoice()
  const [celebration, setCelebration] = useState<{ name: string; freed: number; id: string } | null>(null)
  const recycleFreed = freedChoice === 'next-debt'
  const [formData, setFormData] = useState({
    name: '',
    total_amount: '',
    current_balance: '',
    amount_paid: '',
    interest_rate: '',
    minimum_payment: '',
    debt_type: 'personal_loan',
  })

  useEffect(() => {
    if (!session?.access_token) {
      console.log('No token yet, waiting...')
      return
    }
    console.log('Token found, loading data...')
    loadData()
  }, [session?.access_token])

  const loadData = async () => {
    try {
      setError(null)
      console.log('Fetching debts and cards...')
      
      const [debtsRes, cardsRes] = await Promise.all([
        apiClient.get('/api/debts'),
        apiClient.get('/api/cards')
      ])
      
      console.log('Debts response:', debtsRes.data)
      console.log('Cards response:', cardsRes.data)
      
      setDebts(debtsRes.data.data || [])
      setCards(cardsRes.data.data || [])
    } catch (err: any) {
      console.error('Load data error:', err)
      setError(err.response?.data?.error || err.message || 'Error loading data')
    } finally {
      setLoading(false)
    }
  }

  const handleDelete = async (debt: any) => {
    const msg = language === 'es'
      ? `¿Eliminar la deuda "${debt.name}"? Esta acción no se puede deshacer.`
      : `Delete debt "${debt.name}"? This cannot be undone.`
    if (!window.confirm(msg)) return
    try {
      await apiClient.delete(`/api/debts/${debt.id}`)
      await loadData()
    } catch (err: any) {
      setError(err.response?.data?.error || err.message || 'Error deleting debt')
    }
  }

  const handlePay = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!payDebt) return
    const amount = parseFloat(payAmount)
    if (!amount || amount <= 0) {
      setError(language === 'es' ? 'Escribe un monto de pago válido.' : 'Enter a valid payment amount.')
      return
    }
    if (amount > (Number(payDebt.current_balance) || 0)) {
      setError(language === 'es'
        ? 'El pago no puede ser mayor que el balance actual.'
        : 'The payment cannot be greater than the current balance.')
      return
    }
    setPaying(true)
    setError(null)
    let txCreated = false
    try {
      await apiClient.post('/api/transactions', {
        amount,
        category: 'debt',
        description: language === 'es'
          ? `Pago ${payDebt.card_name || payDebt.name}`
          : `Payment ${payDebt.card_name || payDebt.name}`,
        date: payDate,
        type: 'expense',
        // Pago a tarjeta: el servidor baja el saldo de la tarjeta al crear
        // la transacción (y lo restaura si se edita o se borra).
        payment_method: payDebt.isCard ? 'card_payment' : 'transfer',
        ...(payDebt.isCard && { card_id: payDebt.id }),
      })
      txCreated = true
      const paidOff = amount >= (Number(payDebt.current_balance) || 0) - 0.01
      const freedInfo = paidOff ? {
        name: payDebt.card_name || payDebt.name,
        freed: Number(payDebt.minimum_payment) || 0,
        id: payDebt.id,
      } : null
      if (payDebt.isCard) {
        setPayDebt(null)
        setPayAmount('')
        await loadData()
        if (freedInfo) setCelebration(freedInfo)
        return
      }
      const newBalance = Math.max(0, (Number(payDebt.current_balance) || 0) - amount)
      const newPaid = (Number(payDebt.amount_paid) || 0) + amount
      await apiClient.put(`/api/debts/${payDebt.id}`, {
        current_balance: newBalance,
        amount_paid: newPaid,
      })
      setPayDebt(null)
      setPayAmount('')
      await loadData()
      if (freedInfo) setCelebration(freedInfo)
    } catch (err: any) {
      const base = err.response?.data?.error || err.message || 'Error'
      setError(txCreated
        ? (language === 'es'
          ? `La transacción se creó pero no se pudo actualizar el saldo de la deuda (${base}). Revisa la deuda y ajusta el balance manualmente.`
          : `The transaction was created but the debt balance could not be updated (${base}). Check the debt and adjust the balance manually.`)
        : base)
    } finally {
      setPaying(false)
    }
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!formData.name.trim() || !formData.total_amount || !formData.current_balance) {
      setError(language === 'es'
        ? 'Completa los campos obligatorios: nombre, total de la deuda y balance actual.'
        : 'Fill the required fields: name, total debt and current balance.')
      return
    }
    setError(null)
    setSubmitting(true)

    try {
      await apiClient.post('/api/debts', {
        name: formData.name,
        total_amount: parseFloat(formData.total_amount),
        current_balance: parseFloat(formData.current_balance),
        amount_paid: parseFloat(formData.amount_paid) || 0,
        interest_rate: parseFloat(formData.interest_rate) || 0,
        minimum_payment: parseFloat(formData.minimum_payment) || 0,
        debt_type: formData.debt_type,
      })

      setFormData({ 
        name: '', 
        total_amount: '', 
        current_balance: '', 
        amount_paid: '', 
        interest_rate: '', 
        minimum_payment: '',
        debt_type: 'personal_loan' 
      })
      setShowForm(false)
      await loadData()
    } catch (err: any) {
      console.error('Submit error:', err)
      setError(err.response?.data?.error || err.message)
    } finally {
      setSubmitting(false)
    }
  }

  const getDebtTypeLabel = (type: string): string => {
    const typeMap: { [key: string]: string } = {
      auto_loan: t('debtType.auto_loan'),
      student_loan: t('debtType.student_loan'),
      credit_card: t('debtType.credit_card'),
      mortgage: t('debtType.mortgage'),
      heloc: t('debtType.heloc'),
      personal_loan: t('debtType.personal_loan'),
      other: t('debtType.other'),
    }
    return typeMap[type] || type
  }

  const manualDebts = debts.filter(debt => {
    const total = Number(debt.total_amount) || 0
    const hasNoCard = !debt.card_id || debt.card_id === null
    return total > 0 && hasNoCard
  })

  const creditCards = cards.filter(card => card.card_type === 'credit' && Number(card.balance) > 0)

  console.log('Manual debts:', manualDebts)
  console.log('Credit cards:', creditCards)

  const allDebts = [
    ...manualDebts.map(d => ({ ...d, isCard: false })),
    ...creditCards.map(c => ({
      id: c.id,
      name: c.bank,
      total_amount: c.limit_amount || 0,
      current_balance: c.balance,
      amount_paid: (c.limit_amount || 0) - c.balance,
      interest_rate: c.apr || 0,
      debt_type: 'credit_card',
      status: 'active',
      isCard: true,
      bank: c.bank,
      card_name: c.name,
      limit_amount: c.limit_amount,
      balance: c.balance,
      minimum_payment: Number(c.minimum_payment) || 0,
      initial_balance: c.initial_balance ?? null,
    }))
  ]

  const totalDebt = allDebts.reduce((sum, d) => sum + Number(d.current_balance), 0)
  const activeDebts = allDebts.filter((d) => Number(d.current_balance) > 0).length

  // --- Simulador de pago de deudas (Puerta A) ---
  // Las tarjetas no traen pago mínimo en esta app: se simulan con mínimo 0.
  const simulatableDebts: SimulatableDebt[] = allDebts
    .filter((d) => Number(d.current_balance) > 0)
    .map((d) => ({
      id: d.id,
      name: d.name,
      current_balance: Number(d.current_balance),
      interest_rate: Number(d.interest_rate) || 0,
      minimum_payment: Number(d.minimum_payment) || 0,
    }))
  const totalMinimums = simulatableDebts.reduce(
    (sum, d) => sum + (d.minimum_payment || 0),
    0
  )

  const es = language === 'es'
  const money = (n: number) => `$${n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
  // Interés que come cada mes: saldo × APR ÷ 1200, deudas + tarjetas.
  const monthlyInterest = allDebts.reduce(
    (sum, d) => sum + (Number(d.current_balance) || 0) * (Number(d.interest_rate) || 0) / 1200, 0)
  const missingMinimums = allDebts.filter(d => Number(d.current_balance) > 0 && !(Number(d.minimum_payment) > 0))
  // Pago mínimo mensual total: el piso del mes antes de hablar de método.
  // Solo saldos > 0; hipoteca/carro entran si están como deuda manual.
  const activeAllDebts = allDebts.filter(d => Number(d.current_balance) > 0)
  const cardsMinimums = activeAllDebts.filter((d: any) => d.isCard)
    .reduce((sum, d) => sum + (Number(d.minimum_payment) || 0), 0)
  const otherMinimums = activeAllDebts.filter((d: any) => !d.isCard)
    .reduce((sum, d) => sum + (Number(d.minimum_payment) || 0), 0)
  const debtDisplayName = (d: any) => d.card_name || d.name
  const missingMinimumNames = missingMinimums.map(debtDisplayName).join(', ')
  // Orden de ataque: avalancha, mayor APR primero (empate: mayor interés $/mes).
  const attackOrder = [...allDebts]
    .filter(d => Number(d.current_balance) > 0)
    .sort((a, b) => (Number(b.interest_rate) || 0) - (Number(a.interest_rate) || 0)
      || Number(b.current_balance) * Number(b.interest_rate) - Number(a.current_balance) * Number(a.interest_rate))
  // Fecha en que muere cada deuda pagando mínimos. Los mínimos
  // liberados solo se reciclan si la persona así lo decidió.
  // Sin mínimos completos no se inventa fecha.
  const baselinePlan = useMemo(
    () => (simulatableDebts.length && missingMinimums.length === 0
      ? calculateAvalancheStrategy(simulatableDebts, totalMinimums, { recycleFreedMinimums: recycleFreed }) : null),
    [JSON.stringify(simulatableDebts), totalMinimums, missingMinimums.length, recycleFreed])
  const payoffById = new Map((baselinePlan?.debts || []).map(d => [d.id, d.payoffMonth]))
  const monthLabel = (months: number) => {
    const d = new Date(new Date().getFullYear(), new Date().getMonth() + months, 1)
    return d.toLocaleDateString(es ? 'es-US' : 'en-US', { month: 'long', year: 'numeric' })
  }
  // «¿Y si pago $X extra?» — simulación determinista en vivo, extra en orden avalancha.
  const extraPlan = useMemo(
    () => (simulatableDebts.length
      ? calculateAvalancheStrategy(simulatableDebts, totalMinimums + extraMonthly, { recycleFreedMinimums: recycleFreed }) : null),
    [JSON.stringify(simulatableDebts), totalMinimums, extraMonthly, recycleFreed])
  const extraFinishes = !!extraPlan && extraPlan.debts.every(d => d.payoffMonth > 0)
  const baseFinishes = !!baselinePlan && baselinePlan.debts.every(d => d.payoffMonth > 0)

  const handleSimulate = () => {
    const budget = parseFloat(monthlyBudget)
    setSimPlan(null)
    setSimOther(null)
    if (!budget || budget <= 0 || budget < totalMinimums) {
      setSimError(t('debts.simulator.budgetTooLow'))
      return
    }
    setSimError(null)
    const calc = {
      avalanche: calculateAvalancheStrategy,
      snowball: calculateSnowballStrategy,
      consolidation: calculateConsolidationStrategy,
      hybrid: calculateHybridStrategy,
    }[strategy]
    const simOpts = { recycleFreedMinimums: recycleFreed }
    const plan = calc(simulatableDebts, budget, simOpts)
    // Comparación honesta: siempre contra avalancha (la de menor interés)
    const other = strategy === 'avalanche'
      ? calculateSnowballStrategy(simulatableDebts, budget, simOpts)
      : calculateAvalancheStrategy(simulatableDebts, budget, simOpts)
    setSimPlan(plan)
    setSimOther(other)
  }

  const formatMonths = (months: number): string => {
    const years = Math.floor(months / 12)
    const rest = months % 12
    const yearWord = years === 1 ? t('debts.simulator.year') : t('debts.simulator.years')
    const monthWord = rest === 1 ? t('debts.simulator.month') : t('debts.simulator.months')
    if (years === 0) return `${months} ${monthWord}`
    if (rest === 0) return `${years} ${yearWord} (${months} ${monthWord})`
    return `${years} ${yearWord} ${rest} ${monthWord} (${months} ${monthWord})`
  }

  // 🔧 FIX: Actualizar selectedDebt cuando cambia la lista de deudas
  useEffect(() => {
    if (selectedDebt) {
      const updatedDebt = allDebts.find(d => d.id === selectedDebt.id)
      if (updatedDebt) {
        console.log('✅ Updating selectedDebt:', updatedDebt)
        setSelectedDebt(updatedDebt)
      }
    }
  }, [debts, cards])

  const handlePaymentSuccess = async () => {
    console.log('💰 Payment registered, reloading data...')
    await loadData()
  }

  if (!session?.access_token) return <div className="p-8">{t('debts.loading')}</div>
  if (loading) return <div className="p-8">{t('debts.loading')}</div>

  return (
    <div className="p-8 max-w-6xl mx-auto">
      {error && !showForm && (
        <div className="mb-6 rounded-lg bg-red-500/15 border border-red-400/40 text-red-200 px-4 py-3 text-sm">{error}</div>
      )}
      <div className="flex justify-between items-center mb-8">
        <div>
          <h1 className="text-4xl font-bold text-white">{t('debts.title')}</h1>
          <p className="text-slate-300 mt-2">Total: ${totalDebt.toFixed(2)}</p>
        </div>
        <div className="flex gap-4">
          <button
            onClick={() => setShowForm(!showForm)}
            className="bg-cyan-300 text-[#081426] font-bold px-4 py-2 rounded-lg hover:bg-cyan-200"
          >
            + {t('debts.addDebt')}
          </button>
        </div>
      </div>

      {/* PISO DEL MES + INTERÉS: antes de hablar de método */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 mb-6">
        <div className="rounded-2xl p-6 sm:p-8 bg-gradient-to-br from-[#132c4f] to-[#081426] border border-orange-300/40">
          <p className="text-slate-300 text-sm">{es ? 'Tu pago mínimo mensual total' : 'Your total monthly minimum payment'}</p>
          <p className="text-4xl sm:text-5xl font-extrabold text-orange-300">
            {missingMinimums.length > 0 && activeAllDebts.length > 0 && (
              <span className="block text-base sm:text-lg font-semibold text-amber-300">{es ? 'Al menos' : 'At least'}</span>
            )}
            {money(totalMinimums)}<span className="text-xl text-slate-400">/{es ? 'mes' : 'mo'}</span>
          </p>
          {activeAllDebts.length > 0 ? (
            <>
              <p className="text-slate-300 mt-2">
                {es ? 'Este es tu piso mensual. Todo lo que pagues por encima de eso es tu ataque.'
                    : 'This is your monthly floor. Everything you pay above it is your attack.'}
              </p>
              <div className="mt-4 flex flex-wrap gap-x-6 gap-y-1 text-sm text-slate-300">
                <span>{es ? 'Tarjetas' : 'Cards'}: <b className="text-white">{money(cardsMinimums)}</b></span>
                <span>{es ? 'Otras deudas' : 'Other debts'}: <b className="text-white">{money(otherMinimums)}</b></span>
              </div>
              {missingMinimums.length > 0 && (
                <p className="mt-3 text-sm text-amber-300">
                  {es ? `Total incompleto: falta el pago mínimo de ${missingMinimumNames}. Añádelo y esta cifra será exacta.`
                      : `Incomplete total: the minimum payment is missing for ${missingMinimumNames}. Add it and this figure will be exact.`}
                </p>
              )}
            </>
          ) : (
            <p className="text-slate-300 mt-2">
              {es ? 'Sin deudas ni tarjetas con saldo: tu piso mensual de deuda es cero.'
                  : 'No debts or card balances: your monthly debt floor is zero.'}
            </p>
          )}
        </div>

        {/* INTERÉS TOTAL AL MES: el enemigo con cifra */}
        <div className="rounded-2xl p-6 sm:p-8 bg-gradient-to-br from-[#132c4f] to-[#081426] border border-red-400/30">
          <p className="text-slate-300 text-sm">{es ? 'Interés que pagas cada mes' : 'Interest you pay every month'}</p>
          <p className="text-4xl sm:text-5xl font-extrabold text-red-400">{money(monthlyInterest)}<span className="text-xl text-slate-400">/{es ? 'mes' : 'mo'}</span></p>
          <p className="text-slate-300 mt-2">
            {totalDebt > 0
              ? (es ? `Esto te come cada mes sobre ${money(totalDebt)} de deuda en ${activeDebts} deuda(s). Cada pago a la de mayor APR lo baja.`
                    : `This eats you every month on ${money(totalDebt)} of debt across ${activeDebts} debt(s). Every payment to the highest APR lowers it.`)
              : (es ? 'Sin deudas activas: cero interés comiéndote. Ese es el destino.' : 'No active debts: zero interest eating you. That is the destination.')}
          </p>
          <div className="mt-4 flex flex-wrap gap-x-6 gap-y-1 text-sm text-slate-300">
            <span>{es ? 'Deuda total' : 'Total debt'}: <b className="text-white">{money(totalDebt)}</b></span>
          </div>
        </div>
      </div>

      {/* LA PERSONA DECIDE: destino del mínimo liberado */}
      {simulatableDebts.length > 0 && (
        <div className="rounded-2xl border border-amber-300/30 bg-[#0d2242] p-6 mb-6">
          <FreedMinimumSelector es={es} choice={freedChoice} onChange={setFreedChoice} />
        </div>
      )}

      {/* ¿Y SI PAGO $X EXTRA? */}
      {simulatableDebts.length > 0 && (
        <div className="rounded-2xl border border-cyan-300/20 bg-[#132c4f] p-6 mb-8">
          <h2 className="text-xl font-bold text-white">{es ? '¿Y si pago extra cada mes?' : 'What if I pay extra every month?'}</h2>
          <div className="mt-4 flex items-center gap-4">
            <input type="range" min={0} max={2000} step={25} value={extraMonthly}
              onChange={(e) => setExtraMonthly(Number(e.target.value))}
              className="flex-1 accent-cyan-300" aria-label={es ? 'Pago extra mensual' : 'Extra monthly payment'} />
            <span className="text-2xl font-extrabold text-cyan-300 whitespace-nowrap">+{money(extraMonthly)}</span>
          </div>
          {missingMinimums.length > 0 && (
            <p className="mt-3 text-sm text-amber-300">
              {es ? `Ojo: falta el pago mínimo de ${missingMinimumNames}; la simulación lo trata como $0. Añádelo y la fecha será real.`
                  : `Heads up: minimum payment missing for ${missingMinimumNames}; the simulation treats it as $0. Add it and the date will be real.`}
            </p>
          )}
          {extraPlan && (extraFinishes ? (
            <div className="mt-4 grid gap-4 sm:grid-cols-3">
              <div className="rounded-xl border-l-4 border-cyan-300 bg-[#0d2242] p-4">
                <p className="text-xs uppercase tracking-widest text-slate-400">{es ? 'Libre de deudas el' : 'Debt-free on'}</p>
                <p className="mt-1 text-xl font-bold text-cyan-200 first-letter:uppercase">{monthLabel(extraPlan.totalMonths)}</p>
                <p className="text-xs text-slate-400">{formatMonths(extraPlan.totalMonths)}</p>
              </div>
              <div className="rounded-xl border-l-4 border-green-400 bg-[#0d2242] p-4">
                <p className="text-xs uppercase tracking-widest text-slate-400">{es ? 'Meses que te ahorras' : 'Months you save'}</p>
                <p className="mt-1 text-xl font-bold text-green-300">{baseFinishes && baselinePlan ? Math.max(0, baselinePlan.totalMonths - extraPlan.totalMonths) : '—'}</p>
                <p className="text-xs text-slate-400">{es ? 'vs solo mínimos' : 'vs minimums only'}</p>
              </div>
              <div className="rounded-xl border-l-4 border-green-400 bg-[#0d2242] p-4">
                <p className="text-xs uppercase tracking-widest text-slate-400">{es ? 'Interés que te ahorras' : 'Interest you save'}</p>
                <p className="mt-1 text-xl font-bold text-green-300">{baseFinishes && baselinePlan ? money(Math.max(0, baselinePlan.totalInterestPaid - extraPlan.totalInterestPaid)) : '—'}</p>
                <p className="text-xs text-slate-400">{es ? `Interés total: ${money(extraPlan.totalInterestPaid)}` : `Total interest: ${money(extraPlan.totalInterestPaid)}`}</p>
              </div>
            </div>
          ) : (
            <p className="mt-4 text-sm text-amber-300">
              {es ? 'Con ese extra las deudas no se liquidan en 50 años: algún mínimo no cubre ni el interés. Sube el extra o revisa los mínimos.'
                  : 'With that extra the debts do not pay off within 50 years: some minimum does not even cover interest. Raise the extra or check the minimums.'}
            </p>
          ))}
          <p className="mt-3 text-xs text-slate-500">
            {es ? 'Simulación mes a mes con interés (saldo × APR ÷ 1200): mínimos a todas y el extra a la de mayor APR.'
                : 'Month-by-month simulation with interest (balance × APR ÷ 1200): minimums to all, extra to the highest APR.'}
            {' '}
            {freedChoice === 'next-debt'
              ? (es ? 'Según tu decisión, al morir una deuda su mínimo ataca la siguiente.'
                    : 'Per your decision, when a debt dies its minimum attacks the next one.')
              : freedChoice === 'goal'
                ? (es ? 'Según tu decisión, el mínimo liberado va a tu meta: aquí no se recicla a otra deuda.'
                      : 'Per your decision, the freed minimum goes to your goal: it is not rolled into another debt here.')
                : (es ? 'Sin reciclar mínimos liberados, porque aún no decides qué hacer con ese dinero.'
                      : 'Freed minimums are not rolled over, because you have not decided what to do with that money yet.')}
          </p>
        </div>
      )}

      {showForm && (
        <div className="bg-[#132c4f] rounded-lg shadow p-6 mb-8">
          <h2 className="text-xl font-bold mb-4">{t('debts.addDebt')}</h2>
          <form onSubmit={handleSubmit} noValidate className="space-y-4">
            {error && (
              <div className="rounded-lg bg-red-500/15 border border-red-400/40 text-red-200 px-4 py-3 text-sm">{error}</div>
            )}
            <div>
              <label className="block text-sm font-medium text-slate-200 mb-1">{t('debts.name')} *</label>
              <input
                type="text"
                value={formData.name}
                onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                className="w-full px-4 py-2 border border-white/20 rounded-lg focus:ring-2 focus:ring-cyan-300 outline-none"
                placeholder="e.g., Auto Loan"
                required
              />
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-medium text-slate-200 mb-1">Total Deuda *</label>
                <input
                  type="number"
                  value={formData.total_amount}
                  onChange={(e) => setFormData({ ...formData, total_amount: e.target.value })}
                  className="w-full px-4 py-2 border border-white/20 rounded-lg focus:ring-2 focus:ring-cyan-300 outline-none"
                  placeholder="0.00"
                  step="0.01"
                  required
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-slate-200 mb-1">Balance Actual *</label>
                <input
                  type="number"
                  value={formData.current_balance}
                  onChange={(e) => setFormData({ ...formData, current_balance: e.target.value })}
                  className="w-full px-4 py-2 border border-white/20 rounded-lg focus:ring-2 focus:ring-cyan-300 outline-none"
                  placeholder="0.00"
                  step="0.01"
                  required
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-medium text-slate-200 mb-1">Ya Pagado</label>
                <input
                  type="number"
                  value={formData.amount_paid}
                  onChange={(e) => setFormData({ ...formData, amount_paid: e.target.value })}
                  className="w-full px-4 py-2 border border-white/20 rounded-lg focus:ring-2 focus:ring-cyan-300 outline-none"
                  placeholder="0.00"
                  step="0.01"
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-slate-200 mb-1">{t('debts.interestRate')} (%)</label>
                <input
                  type="number"
                  value={formData.interest_rate}
                  onChange={(e) => setFormData({ ...formData, interest_rate: e.target.value })}
                  className="w-full px-4 py-2 border border-white/20 rounded-lg focus:ring-2 focus:ring-cyan-300 outline-none"
                  placeholder="0.00"
                  step="0.01"
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-slate-200 mb-1">{t('debts.minimumPayment')} ($)</label>
                <input
                  type="number"
                  value={formData.minimum_payment}
                  onChange={(e) => setFormData({ ...formData, minimum_payment: e.target.value })}
                  className="w-full px-4 py-2 border border-white/20 rounded-lg focus:ring-2 focus:ring-cyan-300 outline-none"
                  placeholder="0.00"
                  step="0.01"
                />
              </div>
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-200 mb-1">{t('debts.type')}</label>
              <select
                value={formData.debt_type}
                onChange={(e) => setFormData({ ...formData, debt_type: e.target.value })}
                className="w-full px-4 py-2 border border-white/20 rounded-lg focus:ring-2 focus:ring-cyan-300 outline-none"
              >
                <option value="personal_loan">{t('debtType.personal_loan')}</option>
                <option value="auto_loan">{t('debtType.auto_loan')}</option>
                <option value="student_loan">{t('debtType.student_loan')}</option>
                <option value="mortgage">{t('debtType.mortgage')}</option>
                <option value="heloc">{t('debtType.heloc')}</option>
                <option value="credit_card">{t('debtType.credit_card')}</option>
                <option value="other">{t('debtType.other')}</option>
              </select>
            </div>

            <div className="flex gap-4">
              <button
                type="submit"
                disabled={submitting}
                className="flex-1 bg-green-600 text-white px-6 py-2 rounded-lg hover:bg-green-700 disabled:bg-gray-400"
              >
                {submitting ? t('debts.adding') : t('debts.add')}
              </button>
              <button
                type="button"
                onClick={() => setShowForm(false)}
                className="flex-1 bg-gray-300 text-white px-6 py-2 rounded-lg hover:bg-gray-400"
              >
                {t('debts.cancel')}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Simulador de pago de deudas */}
      <div className="bg-[#132c4f] rounded-lg shadow p-6 mb-8">
        <h2 className="text-xl font-bold mb-4">{t('debts.simulator.title')}</h2>
        {simulatableDebts.length === 0 ? (
          <p className="text-slate-400">{t('debts.simulator.noDebts')}</p>
        ) : (
          <>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 items-end">
              <div>
                <label className="block text-sm font-medium text-slate-200 mb-1">
                  {t('debts.simulator.monthlyBudget')}
                </label>
                <input
                  type="number"
                  value={monthlyBudget}
                  onChange={(e) => setMonthlyBudget(e.target.value)}
                  className="w-full px-4 py-2 border border-white/20 rounded-lg focus:ring-2 focus:ring-cyan-300 outline-none"
                  placeholder="1000.00"
                  step="0.01"
                  min="0"
                />
                <p className="text-xs text-slate-400 mt-1">
                  {t('debts.simulator.minimumsTotal')}: ${totalMinimums.toFixed(2)}
                </p>
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-200 mb-1">
                  {t('debts.simulator.strategy')}
                </label>
                <select
                  value={strategy}
                  onChange={(e) => setStrategy(e.target.value as 'avalanche' | 'snowball' | 'consolidation' | 'hybrid')}
                  className="w-full px-4 py-2 border border-white/20 rounded-lg focus:ring-2 focus:ring-cyan-300 outline-none"
                >
                  <option value="avalanche">{t('debts.simulator.avalanche')}</option>
                  <option value="snowball">{t('debts.simulator.snowball')}</option>
                  <option value="hybrid">Híbrida (tasa alta primero, luego saldo)</option>
                  <option value="consolidation">Consolidación (una sola deuda)</option>
                </select>
              </div>
              <button
                onClick={handleSimulate}
                className="bg-cyan-300 text-[#081426] font-bold px-6 py-2 rounded-lg hover:bg-cyan-200"
              >
                {t('debts.simulator.calculate')}
              </button>
            </div>

            <p className="mt-3 text-xs text-slate-500">
              {freedChoice === 'next-debt'
                ? (es ? 'Según tu decisión, el mínimo liberado ataca la siguiente deuda. Puedes cambiarlo arriba.'
                      : 'Per your decision, the freed minimum attacks the next debt. You can change it above.')
                : freedChoice === 'goal'
                  ? (es ? 'Según tu decisión, el mínimo liberado va a tu meta: esta simulación no lo recicla a otra deuda. Puedes cambiarlo arriba.'
                        : 'Per your decision, the freed minimum goes to your goal: this simulation does not roll it into another debt. You can change it above.')
                  : (es ? 'Sin reciclar mínimos liberados, porque aún no decides. Escoge arriba qué hacer con ese dinero.'
                        : 'Freed minimums are not rolled over, because you have not decided yet. Choose above what to do with that money.')}
            </p>
            {simError && (
              <p className="mt-4 text-red-600 font-medium">{simError}</p>
            )}

            {simPlan && simOther && (
              <div className="mt-6">
                {simPlan.debts.some((d) => d.payoffMonth === 0) && (
                  <p className="mb-4 bg-yellow-50 border border-yellow-200 text-yellow-800 px-4 py-3 rounded-lg">
                    {t('debts.simulator.warningNotPaidOff')}
                  </p>
                )}
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-6">
                  <div className="bg-[#0d2242] rounded-lg p-4">
                    <p className="text-sm text-slate-300">{t('debts.simulator.monthsToPayoff')}</p>
                    <p className="text-2xl font-bold">{formatMonths(simPlan.totalMonths)}</p>
                  </div>
                  <div className="bg-[#0d2242] rounded-lg p-4">
                    <p className="text-sm text-slate-300">{t('debts.simulator.totalInterest')}</p>
                    <p className="text-2xl font-bold text-red-600">${simPlan.totalInterestPaid.toFixed(2)}</p>
                  </div>
                  <div className="bg-[#0d2242] rounded-lg p-4">
                    <p className="text-sm text-slate-300">{t('debts.simulator.totalPaid')}</p>
                    <p className="text-2xl font-bold">${(totalDebt + simPlan.totalInterestPaid).toFixed(2)}</p>
                  </div>
                </div>
                {/* Ventaja / desventaja de la estrategia, como la antigua */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-6">
                  <div className="rounded-xl border-t-4 border-green-400 bg-[#0d2242] p-4">
                    <p className="text-xs uppercase tracking-widest text-slate-400">Ventaja</p>
                    <p className="mt-2 font-semibold text-white">
                      {strategy === 'avalanche' && 'Menor interés total pagado: atacas primero la tasa más alta.'}
                      {strategy === 'snowball' && 'Victorias rápidas: eliminas deudas pequeñas y ganas motivación.'}
                      {strategy === 'hybrid' && 'Equilibrio: primero las tasas altas (>15%), después victorias por saldo.'}
                      {strategy === 'consolidation' && 'Un solo pago y una sola fecha: simplicidad total.'}
                    </p>
                  </div>
                  <div className="rounded-xl border-t-4 border-orange-400 bg-[#0d2242] p-4">
                    <p className="text-xs uppercase tracking-widest text-slate-400">Desventaja</p>
                    <p className="mt-2 font-semibold text-white">
                      {strategy === 'avalanche' && 'Menos motivación inicial: la primera deuda puede tardar en caer.'}
                      {strategy === 'snowball' && 'Pagas más interés total que con avalancha.'}
                      {strategy === 'hybrid' && 'Ni el mínimo interés ni la victoria más rápida: término medio.'}
                      {strategy === 'consolidation' && 'Depende de la tasa que te aprueben; aquí se simula con tu tasa promedio ponderada.'}
                    </p>
                  </div>
                </div>
                <p className="mb-4 text-green-700 font-medium">
                  {t('debts.simulator.savingsVsOther')}: $
                  {(simOther.totalInterestPaid - simPlan.totalInterestPaid).toFixed(2)}
                </p>
                <h3 className="text-lg font-semibold mb-2">{t('debts.simulator.payoffOrder')}</h3>
                <ol className="space-y-2">
                  {simPlan.debts.map((d, i) => (
                    <li key={d.id} className="flex justify-between bg-[#0d2242] rounded-lg px-4 py-2">
                      <span>
                        {i + 1}. {d.name} — ${Number(d.current_balance).toFixed(2)}
                      </span>
                      <span className={d.payoffMonth === 0 ? 'text-red-600 font-medium' : 'text-slate-200'}>
                        {d.payoffMonth === 0
                          ? t('debts.simulator.notPaidOff')
                          : `${t('debts.simulator.paidOffMonth')} ${d.payoffMonth}`}
                      </span>
                    </li>
                  ))}
                </ol>
              </div>
            )}
          </>
        )}
      </div>

      {/* ORDEN DE ATAQUE: avalancha, mayor APR primero */}
      <div className="mb-8">
        <h2 className="text-xl font-bold text-white mb-1">{es ? 'Orden de ataque' : 'Attack order'}</h2>
        <p className="text-sm text-slate-400 mb-4">
          {es ? 'Avalancha: mayor APR primero, es el orden que menos interés paga.' : 'Avalanche: highest APR first, the order that pays the least interest.'}
          {missingMinimums.length > 0 && (es
            ? ` Sin fecha de muerte hasta que añadas el mínimo de ${missingMinimumNames}.`
            : ` No payoff dates until you add the minimum for ${missingMinimumNames}.`)}
        </p>
        {attackOrder.length > 0 ? (
          <ol className="space-y-3">
            {attackOrder.map((debt: any, i: number) => {
              const balance = Number(debt.current_balance) || 0
              const apr = Number(debt.interest_rate) || 0
              const interestMo = balance * apr / 1200
              const payoffMonth = payoffById.get(debt.id)
              // Progreso: manuales contra total_amount/amount_paid; tarjetas contra initial_balance.
              const start = debt.isCard
                ? (debt.initial_balance != null ? Number(debt.initial_balance) : null)
                : (Number(debt.total_amount) > 0 ? Number(debt.total_amount) : null)
              const delta = start !== null ? start - balance : null
              const pct = start !== null && start > 0 ? Math.max(0, Math.min(100, (delta! / start) * 100)) : null
              return (
                <li key={debt.id}
                  className={`rounded-2xl border p-4 sm:p-5 bg-[#132c4f] ${i === 0 ? 'border-amber-400/60' : 'border-white/10'} ${!debt.isCard ? 'cursor-pointer' : ''}`}
                  onClick={() => !debt.isCard && setSelectedDebt(debt)}>
                  <div className="flex items-start gap-3">
                    <span className={`flex-none w-9 h-9 rounded-full flex items-center justify-center font-extrabold ${i === 0 ? 'bg-amber-400 text-slate-900' : 'bg-[#0d2242] text-cyan-300 border border-cyan-300/30'}`}>{i + 1}</span>
                    <div className="flex-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-bold text-white truncate">{debt.card_name || debt.name}</span>
                        {debt.isCard && debt.bank && debt.card_name !== debt.bank && <span className="text-xs text-slate-400">{debt.bank}</span>}
                        {i === 0 && <span className="rounded-md bg-amber-400/15 px-2 py-0.5 text-xs font-bold text-amber-300">🎯 {es ? 'Ataca esta primero' : 'Attack this one first'}</span>}
                        <span className="text-xs text-slate-400">{getDebtTypeLabel(debt.isCard ? 'credit_card' : debt.debt_type)}</span>
                      </div>
                      <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-sm text-slate-300">
                        <span>{es ? 'Saldo' : 'Balance'} <b className="text-white">{money(balance)}</b></span>
                        <span>APR <b className={apr >= 20 ? 'text-red-400' : apr >= 10 ? 'text-amber-300' : 'text-green-300'}>{apr}%</b></span>
                        <span>{es ? 'Interés' : 'Interest'} <b className="text-red-400">{money(interestMo)}/{es ? 'mes' : 'mo'}</b></span>
                        {Number(debt.minimum_payment) > 0 && <span>{es ? 'Mínimo' : 'Minimum'} <b className="text-orange-300">{money(Number(debt.minimum_payment))}</b></span>}
                        {payoffMonth ? (
                          <span>{es ? 'Muere el' : 'Dies'} <b className="text-cyan-200 inline-block first-letter:uppercase">{monthLabel(payoffMonth)}</b> <span className="text-slate-500">({es ? 'pagando mínimos' : 'paying minimums'}{freedChoice === 'next-debt' ? (es ? ', reciclando según tu decisión' : ', rolling over per your decision') : (es ? ', sin reciclar' : ', no rollover')})</span></span>
                        ) : missingMinimums.length === 0 ? (
                          <span className="text-amber-300">{es ? 'El mínimo no cubre el interés: no muere pagando solo el mínimo.' : 'The minimum does not cover interest: it never dies on minimums alone.'}</span>
                        ) : null}
                      </div>
                      {delta !== null && pct !== null ? (
                        <div className="mt-3">
                          <div className="flex justify-between text-xs mb-1">
                            <span className={delta > 0 ? 'text-green-300' : delta < 0 ? 'text-red-300' : 'text-slate-400'}>
                              {delta > 0
                                ? (es ? `🎉 Bajó ${money(delta)} desde ${money(start!)}` : `🎉 Down ${money(delta)} from ${money(start!)}`)
                                : delta < 0
                                  ? (es ? `Subió ${money(-delta)} desde ${money(start!)}. Sin maquillar: a bajarlo.` : `Up ${money(-delta)} from ${money(start!)}. No sugarcoating: bring it down.`)
                                  : (es ? `Sin cambio desde ${money(start!)}` : `No change from ${money(start!)}`)}
                            </span>
                            <span className="text-slate-400">{pct.toFixed(0)}%</span>
                          </div>
                          <div className="h-2 rounded-full bg-[#0d2242] overflow-hidden">
                            <div className={`h-full rounded-full ${delta >= 0 ? 'bg-green-400' : 'bg-red-400'}`} style={{ width: `${delta >= 0 ? pct : 100}%` }} />
                          </div>
                        </div>
                      ) : (
                        <p className="mt-2 text-xs text-slate-500">{es ? 'Progreso desde hoy: el punto de partida se fija al abrir Tarjetas.' : 'Progress from today: the starting point is set when you open Cards.'}</p>
                      )}
                    </div>
                    <div className="flex flex-col sm:flex-row gap-2 flex-none">
                      <button
                        onClick={(e) => { e.stopPropagation(); setPayDebt(debt); setPayAmount(''); setPayDate(new Date().toISOString().split('T')[0]) }}
                        className="px-3 py-1.5 rounded-lg bg-cyan-300 text-[#081426] hover:bg-cyan-200 text-xs font-bold transition whitespace-nowrap">
                        {es ? 'Registrar pago' : 'Record payment'}
                      </button>
                      {!debt.isCard && (
                        <button
                          onClick={(e) => { e.stopPropagation(); handleDelete(debt) }}
                          className="px-3 py-1.5 rounded-lg bg-red-500/15 text-red-300 hover:bg-red-500/30 text-xs font-medium transition">
                          {es ? 'Eliminar' : 'Delete'}
                        </button>
                      )}
                    </div>
                  </div>
                </li>
              )
            })}
          </ol>
        ) : (
          <div className="rounded-2xl border border-white/10 bg-[#132c4f] p-8 text-center text-slate-400">{t('debts.noDebts')}</div>
        )}
      </div>

      {payDebt && (
        <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50 px-4" onClick={() => setPayDebt(null)}>
          <form onSubmit={handlePay} onClick={(e) => e.stopPropagation()} className="bg-[#132c4f] rounded-xl shadow-lg max-w-sm w-full p-6 space-y-4">
            <h2 className="text-xl font-bold text-white">
              {language === 'es' ? `Registrar pago — ${payDebt.name}` : `Record payment — ${payDebt.name}`}
            </h2>
            <p className="text-sm text-slate-300">
              {language === 'es' ? 'Balance actual' : 'Current balance'}: ${Number(payDebt.current_balance || 0).toFixed(2)}
            </p>
            {error && <div className="rounded-lg bg-red-500/15 border border-red-400/40 text-red-200 px-4 py-3 text-sm">{error}</div>}
            <div>
              <label className="block text-sm font-medium text-slate-200 mb-1">{language === 'es' ? 'Monto del pago ($)' : 'Payment amount ($)'}</label>
              <input type="number" step="0.01" min="0" value={payAmount} onChange={(e) => setPayAmount(e.target.value)} placeholder="0.00" required
                className="w-full px-4 py-2 border border-white/20 rounded-lg focus:ring-2 focus:ring-cyan-300 outline-none" />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-200 mb-1">{language === 'es' ? 'Fecha' : 'Date'}</label>
              <input type="date" value={payDate} onChange={(e) => setPayDate(e.target.value)} required
                className="w-full px-4 py-2 border border-white/20 rounded-lg focus:ring-2 focus:ring-cyan-300 outline-none" />
            </div>
            <div className="flex gap-3">
              <button type="submit" disabled={paying} className="flex-1 bg-cyan-300 text-[#081426] font-bold px-4 py-2 rounded-lg hover:bg-cyan-200 disabled:bg-gray-400">
                {paying ? (language === 'es' ? 'Guardando…' : 'Saving…') : (language === 'es' ? 'Guardar pago' : 'Save payment')}
              </button>
              <button type="button" onClick={() => setPayDebt(null)} className="flex-1 bg-white/10 text-white px-4 py-2 rounded-lg hover:bg-white/20">
                {language === 'es' ? 'Cancelar' : 'Cancel'}
              </button>
            </div>
          </form>
        </div>
      )}

      {celebration && (
        <DebtFreedCelebration es={es} name={celebration.name} freedMonthly={celebration.freed}
          excludeId={celebration.id} onClose={() => setCelebration(null)} />
      )}

      {selectedDebt && !selectedDebt.is_card && (
        <DebtDetailModal 
          debt={selectedDebt} 
          onClose={() => setSelectedDebt(null)}
          onPaymentSuccess={handlePaymentSuccess}
        />
      )}
    </div>
  )
}
