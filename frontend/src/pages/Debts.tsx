import { useEffect, useState } from 'react'
import { useAuthStore } from '../stores/authStore'
import { useLanguage } from '../context/LanguageContext'
import DebtDetailModal from '../components/DebtDetailModal'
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
      if (payDebt.isCard) {
        setPayDebt(null)
        setPayAmount('')
        await loadData()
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
      personal_loan: t('debtType.personal_loan'),
      other: t('debtType.other'),
    }
    return typeMap[type] || type
  }

  const getStatusLabel = (status: string): string => {
    const statusMap: { [key: string]: string } = {
      active: t('debts.status.active'),
      inactive: t('debts.status.inactive'),
      paid: t('debts.status.paid'),
    }
    return statusMap[status] || t('debts.status.active')
  }

  const getPaymentProgress = (debt: any, isCard: boolean = false): number => {
    if (isCard) {
      const limit = Number(debt.limit_amount) || 1
      const balance = Number(debt.balance) || 0
      const available = limit - balance
      const progress = (available / limit) * 100
      
      return Math.min(progress, 100)
    }
    
    const total = Number(debt.total_amount) || 0
    const balance = Number(debt.current_balance) || 0
    const paid = Math.max(0, total - balance)
    const progress = total > 0 ? (paid / total) * 100 : 0

    return Math.min(progress, 100)
  }

  const getProgressColor = (progress: number): string => {
    if (progress < 25) return 'bg-red-500'
    if (progress < 50) return 'bg-yellow-500'
    if (progress < 75) return 'bg-cyan-400'
    return 'bg-green-500'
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
      minimum_payment: 0,
    }))
  ]

  const totalDebt = allDebts.reduce((sum, d) => sum + Number(d.current_balance), 0)
  const totalOriginal = allDebts.reduce((sum, d) => sum + Number(d.total_amount || d.current_balance), 0)
  const totalPaid = Math.max(0, totalOriginal - totalDebt)
  const paidPct = totalOriginal > 0 ? Math.min(100, (totalPaid / totalOriginal) * 100) : 0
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
    const plan = calc(simulatableDebts, budget)
    // Comparación honesta: siempre contra avalancha (la de menor interés)
    const other = strategy === 'avalanche'
      ? calculateSnowballStrategy(simulatableDebts, budget)
      : calculateAvalancheStrategy(simulatableDebts, budget)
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

      {/* KPI + progreso, como la pantalla Salir de Deudas de la antigua */}
      <div className="grid gap-4 sm:grid-cols-3 mb-6">
        <div className="rounded-2xl border border-white/10 bg-[#0e2140] p-5">
          <p className="text-xs uppercase tracking-widest text-slate-400">Deuda total</p>
          <p className="mt-2 text-3xl font-extrabold text-red-400">${totalDebt.toLocaleString('en-US', { maximumFractionDigits: 0 })}</p>
        </div>
        <div className="rounded-2xl border border-white/10 bg-[#0e2140] p-5">
          <p className="text-xs uppercase tracking-widest text-slate-400">Pago mínimo total</p>
          <p className="mt-2 text-3xl font-extrabold text-orange-400">${totalMinimums.toLocaleString('en-US', { maximumFractionDigits: 0 })}</p>
        </div>
        <div className="rounded-2xl border border-white/10 bg-[#0e2140] p-5">
          <p className="text-xs uppercase tracking-widest text-slate-400">Deudas activas</p>
          <p className="mt-2 text-3xl font-extrabold text-cyan-300">{activeDebts}</p>
        </div>
      </div>

      <div className="rounded-2xl border border-cyan-300/20 bg-[#0e2140] p-6 mb-8">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <h2 className="text-xl font-bold text-white">Progreso para salir de deudas</h2>
          <span className="rounded-md bg-green-400/15 px-2 py-1 text-sm font-bold text-green-300">{paidPct.toFixed(0)}%</span>
        </div>
        <div className="mt-5 grid gap-4 sm:grid-cols-3">
          <div className="rounded-xl border-l-4 border-cyan-300 bg-[#0a1a33] p-4">
            <p className="text-xs uppercase tracking-widest text-slate-400">Pagado</p>
            <p className="mt-1 text-xl font-bold text-cyan-200">${totalPaid.toLocaleString('en-US', { maximumFractionDigits: 0 })}</p>
          </div>
          <div className="rounded-xl border-l-4 border-cyan-300 bg-[#0a1a33] p-4">
            <p className="text-xs uppercase tracking-widest text-slate-400">Falta</p>
            <p className="mt-1 text-xl font-bold text-cyan-200">${totalDebt.toLocaleString('en-US', { maximumFractionDigits: 0 })}</p>
          </div>
          <div className="rounded-xl border-l-4 border-cyan-300 bg-[#0a1a33] p-4">
            <p className="text-xs uppercase tracking-widest text-slate-400">Estimado</p>
            <p className="mt-1 text-xl font-bold text-cyan-200">{simPlan ? formatMonths(simPlan.totalMonths) : 'Simula abajo'}</p>
          </div>
        </div>
        <div className="mt-5 h-3 overflow-hidden rounded-full bg-[#0a1a33]">
          <div className="h-full rounded-full bg-gradient-to-r from-green-400 to-cyan-300 transition-all" style={{ width: `${paidPct}%` }} />
        </div>
        <p className="mt-4 text-sm text-slate-300">
          {totalDebt <= 0
            ? 'Sin deudas activas. Ese es el destino.'
            : `Vas ${paidPct.toFixed(0)}% del camino. Mantén el ritmo y ataca primero la deuda que más interés te cobra.`}
        </p>
      </div>

      {showForm && (
        <div className="bg-[#0e2140] rounded-lg shadow p-6 mb-8">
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
      <div className="bg-[#0e2140] rounded-lg shadow p-6 mb-8">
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
                  <div className="bg-[#0a1a33] rounded-lg p-4">
                    <p className="text-sm text-slate-300">{t('debts.simulator.monthsToPayoff')}</p>
                    <p className="text-2xl font-bold">{formatMonths(simPlan.totalMonths)}</p>
                  </div>
                  <div className="bg-[#0a1a33] rounded-lg p-4">
                    <p className="text-sm text-slate-300">{t('debts.simulator.totalInterest')}</p>
                    <p className="text-2xl font-bold text-red-600">${simPlan.totalInterestPaid.toFixed(2)}</p>
                  </div>
                  <div className="bg-[#0a1a33] rounded-lg p-4">
                    <p className="text-sm text-slate-300">{t('debts.simulator.totalPaid')}</p>
                    <p className="text-2xl font-bold">${(totalDebt + simPlan.totalInterestPaid).toFixed(2)}</p>
                  </div>
                </div>
                {/* Ventaja / desventaja de la estrategia, como la antigua */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-6">
                  <div className="rounded-xl border-t-4 border-green-400 bg-[#0a1a33] p-4">
                    <p className="text-xs uppercase tracking-widest text-slate-400">Ventaja</p>
                    <p className="mt-2 font-semibold text-white">
                      {strategy === 'avalanche' && 'Menor interés total pagado: atacas primero la tasa más alta.'}
                      {strategy === 'snowball' && 'Victorias rápidas: eliminas deudas pequeñas y ganas motivación.'}
                      {strategy === 'hybrid' && 'Equilibrio: primero las tasas altas (>15%), después victorias por saldo.'}
                      {strategy === 'consolidation' && 'Un solo pago y una sola fecha: simplicidad total.'}
                    </p>
                  </div>
                  <div className="rounded-xl border-t-4 border-orange-400 bg-[#0a1a33] p-4">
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
                    <li key={d.id} className="flex justify-between bg-[#0a1a33] rounded-lg px-4 py-2">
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

      <div className="bg-[#0e2140] rounded-lg shadow overflow-x-auto">
        {allDebts.length > 0 ? (
          <table className="w-full text-sm">
            <thead className="border-b bg-[#0a1a33]">
              <tr>
                <th className="text-left py-3 px-4 font-medium text-slate-200">{t('debts.name')}</th>
                <th className="text-left py-3 px-4 font-medium text-slate-200">{t('debts.type')}</th>
                <th className="text-right py-3 px-4 font-medium text-slate-200">Total / Límite</th>
                <th className="text-right py-3 px-4 font-medium text-slate-200">Pagado / Disponible</th>
                <th className="text-right py-3 px-4 font-medium text-slate-200">Falta / Balance</th>
                <th className="text-center py-3 px-4 font-medium text-slate-200">Progreso</th>
                <th className="text-left py-3 px-4 font-medium text-slate-200">{t('debts.status')}</th>
                <th className="text-center py-3 px-4 font-medium text-slate-200">{language === 'es' ? 'Acciones' : 'Actions'}</th>
              </tr>
            </thead>
            <tbody>
              {allDebts.map((debt: any) => {
                const progress = getPaymentProgress(debt, debt.isCard)
                const progressColor = getProgressColor(progress)
                const debtType = debt.isCard ? 'credit_card' : debt.debt_type
                const totalAmount = debt.total_amount || 0
                const paidAmount = Math.max(0, totalAmount - Number(debt.current_balance || 0))
                return (
                  <tr 
                    key={debt.id} 
                    className="border-b hover:bg-cyan-300/10 transition cursor-pointer"
                    onClick={() => !debt.isCard && setSelectedDebt(debt)}
                  >
                    <td className="py-3 px-4 font-medium">
                      {debt.name}
                    </td>
                    <td className="py-3 px-4">{getDebtTypeLabel(debtType)}</td>
                    <td className="text-right py-3 px-4 font-semibold">${totalAmount?.toFixed(2) || '0.00'}</td>
                    <td className="text-right py-3 px-4 font-semibold text-green-600">${paidAmount?.toFixed(2) || '0.00'}</td>
                    <td className="text-right py-3 px-4 font-semibold text-red-600">${debt.current_balance?.toFixed(2) || '0.00'}</td>
                    <td className="text-center py-3 px-4">
                      <div className="flex items-center justify-center gap-2">
                        <div className="w-24 bg-[#1a3560] rounded-full h-2">
                          <div
                            className={`h-full ${progressColor} rounded-full transition-all`}
                            style={{ width: `${Math.min(progress, 100)}%` }}
                          />
                        </div>
                        <span className="text-xs font-semibold text-slate-200 w-8">{progress.toFixed(0)}%</span>
                      </div>
                    </td>
                    <td className="py-3 px-4">
                      <span className="px-3 py-1 rounded-full text-xs font-medium bg-green-100 text-green-800">
                        {getStatusLabel(debt.status)}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-center">
                      <div className="flex gap-2 justify-center">
                        <button
                          onClick={(e) => { e.stopPropagation(); setPayDebt(debt); setPayAmount(''); setPayDate(new Date().toISOString().split('T')[0]) }}
                          className="px-3 py-1 rounded-lg bg-cyan-300/15 text-cyan-200 hover:bg-cyan-300/30 text-xs font-medium transition whitespace-nowrap"
                        >
                          {language === 'es' ? 'Registrar pago' : 'Record payment'}
                        </button>
                        {!debt.isCard && (
                          <button
                            onClick={(e) => { e.stopPropagation(); handleDelete(debt) }}
                            className="px-3 py-1 rounded-lg bg-red-500/15 text-red-300 hover:bg-red-500/30 text-xs font-medium transition"
                          >
                            {language === 'es' ? 'Eliminar' : 'Delete'}
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        ) : (
          <div className="p-8 text-center text-slate-400">
            {t('debts.noDebts')}
          </div>
        )}
      </div>

      {payDebt && (
        <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50 px-4" onClick={() => setPayDebt(null)}>
          <form onSubmit={handlePay} onClick={(e) => e.stopPropagation()} className="bg-[#0e2140] rounded-xl shadow-lg max-w-sm w-full p-6 space-y-4">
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
