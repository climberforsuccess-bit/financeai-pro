import { useEffect, useMemo, useRef, useState } from 'react'
import { useAuthStore } from '../stores/authStore'
import { useLanguage } from '../context/LanguageContext'
import apiClient, { DATA_CHANGED_EVENT } from '../services/apiClient'
import { Trash2, Edit2, Plus, Download } from 'lucide-react'
import { categoryLabel, paymentMethodLabel } from '../lib/labels'

interface Transaction {
  id: string
  description: string
  amount: number
  type: 'income' | 'expense'
  category: string
  date: string
  merchant?: string
  payment_method?: string
  card_id?: string
  notes?: string
  status?: string
}

const money = (n: number) =>
  `$${Math.abs(n).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`

// Las fechas vienen como 'YYYY-MM-DD'. new Date('2026-12-14') se parsea como
// medianoche UTC y en America/New_York se muestra el día anterior (13/12).
// Parsear siempre como fecha local.
const dateKey = (d: string) => String(d || '').slice(0, 10)
const parseLocalDate = (d: string) => new Date(`${dateKey(d)}T00:00:00`)
const localTodayKey = () => {
  const n = new Date()
  const p = (x: number) => String(x).padStart(2, '0')
  return `${n.getFullYear()}-${p(n.getMonth() + 1)}-${p(n.getDate())}`
}

export default function Transactions() {
  const { user } = useAuthStore()
  const { language, t } = useLanguage()
  const es = language === 'es'
  const [transactions, setTransactions] = useState<Transaction[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [showForm, setShowForm] = useState(false)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [searchTerm, setSearchTerm] = useState('')
  const [filterType, setFilterType] = useState<'all' | 'income' | 'expense'>('all')
  const [filterCategory, setFilterCategory] = useState('all')
  const [filterDateFrom, setFilterDateFrom] = useState('')
  const [filterDateTo, setFilterDateTo] = useState('')

  const [formData, setFormData] = useState({
    description: '',
    amount: '',
    type: 'expense' as 'income' | 'expense',
    category: 'food',
    date: localTodayKey(),
    merchant: '',
    payment_method: 'credit_card',
    card_id: '',
    notes: '',
  })

  const categories = [
    'food', 'transport', 'utilities', 'entertainment', 'health',
    'shopping', 'education', 'subscriptions', 'salary', 'debt', 'other'
  ]

  const paymentMethods = ['credit_card', 'debit_card', 'cash', 'transfer', 'check', 'other', 'card_payment']
    .map((value) => ({ value, label: paymentMethodLabel(value, es) }))

  const translatePaymentMethod = (method: string): string => paymentMethodLabel(method, es)
  const translateCategory = (cat: string): string => categoryLabel(cat, es)

  const [cards, setCards] = useState<any[]>([])

  // Presupuestos por categoría: la persona pone su límite, la app no asume.
  const [budgets, setBudgets] = useState<any[]>([])
  const [budgetsReady, setBudgetsReady] = useState<boolean | null>(null)
  const [budgetForm, setBudgetForm] = useState({ category: 'food', monthly_limit: '' })
  const loadBudgets = () => {
    apiClient.get('/api/budgets')
      .then((r) => { setBudgets(r.data.data || []); setBudgetsReady(r.data.configured !== false) })
      .catch(() => setBudgetsReady(false))
  }
  useEffect(() => { if (user?.id) loadBudgets() }, [user?.id])
  const saveBudget = async (e: React.FormEvent) => {
    e.preventDefault()
    const limit = parseFloat(budgetForm.monthly_limit)
    if (!limit || limit <= 0) return
    try {
      await apiClient.post('/api/budgets', { category: budgetForm.category, monthly_limit: limit })
      setBudgetForm({ ...budgetForm, monthly_limit: '' })
      loadBudgets()
    } catch { setBudgetsReady(false) }
  }
  const deleteBudget = async (id: string) => {
    try { await apiClient.delete(`/api/budgets/${id}`); loadBudgets() } catch { /* sin romper */ }
  }
  const spentThisMonth = (category: string) => {
    const now = new Date()
    const mk = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`
    return transactions
      .filter((tx) => tx.type === 'expense' && tx.category === category && dateKey(tx.date).startsWith(mk))
      .reduce((sum, tx) => sum + (Number(tx.amount) || 0), 0)
  }

  useEffect(() => {
    if (!user?.id) return
    loadTransactions()
    apiClient.get('/api/cards')
      .then((r) => setCards((r.data.data || []).filter((c: any) => c.card_type !== 'debit')))
      .catch(() => setCards([]))
  }, [user?.id])

  const loadTransactions = async (silent = false) => {
    try {
      if (!silent) setLoading(true)
      setError(null)
      const response = await apiClient.get('/api/transactions')
      setTransactions(response.data.data || response.data || [])
    } catch (err: any) {
      console.error('Error loading transactions:', err)
      setError(err.response?.data?.error || err.message || 'Error al cargar transacciones')
    } finally {
      if (!silent) setLoading(false)
    }
  }

  // El escáner de recibos (y cualquier escritura fuera de esta pantalla)
  // guarda sin remontar Movimientos: sin este aviso, lista y resumen del
  // mes quedaban con el estado viejo hasta recargar la página. El resumen
  // se deriva de `transactions`, así que recargar basta para ambos.
  const reloadRef = useRef(() => {})
  reloadRef.current = () => { loadTransactions(true); loadBudgets() }
  useEffect(() => {
    const onDataChanged = (e: Event) => {
      const url = String((e as CustomEvent).detail?.url || '')
      if (url.startsWith('/api/transaction') || url.startsWith('/api/budgets')) reloadRef.current()
    }
    window.addEventListener(DATA_CHANGED_EVENT, onDataChanged)
    return () => window.removeEventListener(DATA_CHANGED_EVENT, onDataChanged)
  }, [])

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!user?.id) return

    try {
      setError(null)
      const payload = {
        ...formData,
        amount: parseFloat(formData.amount),
      }

      if (editingId) {
        await apiClient.put(`/api/transaction/${editingId}`, payload)
      } else {
        await apiClient.post('/api/transactions', payload)
      }

      await loadTransactions()
      resetForm()
      setShowForm(false)
    } catch (err: any) {
      console.error('Error saving transaction:', err)
      setError(err.response?.data?.error || err.message || 'Error al guardar transacción')
    }
  }

  const handleEdit = (transaction: Transaction) => {
    setFormData({
      description: transaction.description,
      amount: transaction.amount.toString(),
      type: transaction.type,
      category: transaction.category,
      date: dateKey(transaction.date),
      merchant: transaction.merchant || '',
      payment_method: transaction.payment_method || 'credit_card',
      card_id: transaction.card_id || '',
      notes: transaction.notes || '',
    })
    setEditingId(transaction.id)
    setShowForm(true)
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  const handleDelete = async (id: string) => {
    if (!confirm(es ? '¿Eliminar esta transacción?' : 'Delete this transaction?')) return

    try {
      setError(null)
      await apiClient.delete(`/api/transaction/${id}`)
      await loadTransactions()
    } catch (err: any) {
      console.error('Error deleting transaction:', err)
      setError(err.response?.data?.error || err.message || 'Error al eliminar transacción')
    }
  }

  const resetForm = () => {
    setFormData({
      description: '',
      amount: '',
      type: 'expense',
      category: 'food',
      date: localTodayKey(),
      merchant: '',
      payment_method: 'credit_card',
      card_id: '',
      notes: '',
    })
    setEditingId(null)
  }

  // Comparación de fechas como texto 'YYYY-MM-DD' (orden lexicográfico = cronológico),
  // sin pasar por Date/UTC.
  const filteredTransactions = useMemo(() => transactions.filter(tx => {
    const matchesSearch = tx.description.toLowerCase().includes(searchTerm.toLowerCase()) ||
                         (tx.merchant?.toLowerCase().includes(searchTerm.toLowerCase()))
    const matchesType = filterType === 'all' || tx.type === filterType
    const matchesCategory = filterCategory === 'all' || tx.category === filterCategory
    const k = dateKey(tx.date)
    const matchesDateFrom = !filterDateFrom || k >= filterDateFrom
    const matchesDateTo = !filterDateTo || k <= filterDateTo
    return matchesSearch && matchesType && matchesCategory && matchesDateFrom && matchesDateTo
  }), [transactions, searchTerm, filterType, filterCategory, filterDateFrom, filterDateTo])

  const filtersActive = !!(searchTerm || filterType !== 'all' || filterCategory !== 'all' || filterDateFrom || filterDateTo)
  const filteredIncome = filteredTransactions.filter(tx => tx.type === 'income').reduce((s, tx) => s + (Number(tx.amount) || 0), 0)
  const filteredExpense = filteredTransactions.filter(tx => tx.type === 'expense').reduce((s, tx) => s + (Number(tx.amount) || 0), 0)

  // ── Héroe del mes en curso (determinista, sobre TODAS las transacciones,
  //    no sobre los filtros) ──────────────────────────────────────────────
  const hero = useMemo(() => {
    const now = new Date()
    const y = now.getFullYear(), m = now.getMonth(), today = now.getDate()
    const monthKey = `${y}-${String(m + 1).padStart(2, '0')}`
    const prev = new Date(y, m - 1, 1)
    const prevKey = `${prev.getFullYear()}-${String(prev.getMonth() + 1).padStart(2, '0')}`
    // Mismo período del mes anterior: del día 1 al mismo día de hoy
    // (tope = último día de ese mes si hoy es 29/30/31 y el anterior es más corto).
    const prevLastDay = new Date(prev.getFullYear(), prev.getMonth() + 1, 0).getDate()
    const prevCutoffDay = Math.min(today, prevLastDay)

    let income = 0, expense = 0, prevIncome = 0, prevExpense = 0, prevCount = 0
    const byCategory = new Map<string, number>()
    for (const tx of transactions) {
      const k = dateKey(tx.date)
      const amt = Number(tx.amount) || 0
      if (k.startsWith(monthKey)) {
        if (tx.type === 'income') income += amt
        else { expense += amt; byCategory.set(tx.category, (byCategory.get(tx.category) || 0) + amt) }
      } else if (k.startsWith(prevKey) && Number(k.slice(8, 10)) <= prevCutoffDay) {
        prevCount++
        if (tx.type === 'income') prevIncome += amt
        else prevExpense += amt
      }
    }
    const topCategories = [...byCategory.entries()]
      .map(([category, total]) => ({ category, total, pct: expense > 0 ? (total / expense) * 100 : 0 }))
      .sort((a, b) => b.total - a.total)
      .slice(0, 3)
    return {
      monthName: now.toLocaleDateString(es ? 'es-US' : 'en-US', { month: 'long', year: 'numeric' }),
      prevMonthName: prev.toLocaleDateString(es ? 'es-US' : 'en-US', { month: 'long' }),
      today, prevCutoffDay,
      income, expense, balance: income - expense,
      prevIncome, prevExpense, prevBalance: prevIncome - prevExpense, prevCount,
      topCategories,
    }
  }, [transactions, es])

  // ── Lista agrupada por día, más reciente primero ────────────────────────
  const grouped = useMemo(() => {
    const sorted = [...filteredTransactions].sort((a, b) => dateKey(b.date).localeCompare(dateKey(a.date)))
    const groups: { key: string; items: Transaction[]; net: number }[] = []
    for (const tx of sorted) {
      const k = dateKey(tx.date)
      let g = groups[groups.length - 1]
      if (!g || g.key !== k) { g = { key: k, items: [], net: 0 }; groups.push(g) }
      g.items.push(tx)
      g.net += (tx.type === 'income' ? 1 : -1) * (Number(tx.amount) || 0)
    }
    return groups
  }, [filteredTransactions])

  const dayLabel = (k: string) => {
    const todayK = localTodayKey()
    const yest = new Date(); yest.setDate(yest.getDate() - 1)
    const p = (x: number) => String(x).padStart(2, '0')
    const yestK = `${yest.getFullYear()}-${p(yest.getMonth() + 1)}-${p(yest.getDate())}`
    const fecha = parseLocalDate(k).toLocaleDateString(es ? 'es-US' : 'en-US', { weekday: 'long', day: 'numeric', month: 'long' })
    if (k === todayK) return `${es ? 'Hoy' : 'Today'} · ${fecha}`
    if (k === yestK) return `${es ? 'Ayer' : 'Yesterday'} · ${fecha}`
    return fecha
  }

  if (loading) return <div className="p-8">{t('common.loading')}</div>
  if (error) return <div className="p-8 text-red-600">{t('common.error')}: {error}</div>

  const exportCsv = () => {
    const header = 'fecha,descripcion,comercio,categoria,tipo,monto'
    const rows = filteredTransactions.map(tx =>
      [dateKey(tx.date), `"${(tx.description || '').replace(/"/g, '""')}"`, `"${(tx.merchant || '').replace(/"/g, '""')}"`, categoryLabel(tx.category, es), tx.type, tx.amount].join(',')
    )
    const blob = new Blob([[header, ...rows].join('\n')], { type: 'text/csv;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = 'transacciones-financeai.csv'
    a.click()
    URL.revokeObjectURL(url)
  }

  // Comparación honesta: diferencia contra el mismo período del mes anterior.
  // Sin movimientos en ese período no se inventa porcentaje: se dice.
  const deltaLine = (current: number, prev: number, invertGood: boolean) => {
    if (hero.prevCount === 0) return null
    const diff = current - prev
    if (Math.abs(diff) < 0.005)
      return <span className="text-slate-400">{es ? 'igual que' : 'same as'} {hero.prevMonthName} 1–{hero.prevCutoffDay}</span>
    const good = invertGood ? diff < 0 : diff > 0
    const pct = prev > 0 ? ` (${diff > 0 ? '+' : '−'}${Math.abs((diff / prev) * 100).toFixed(0)}%)` : ''
    return (
      <span className={good ? 'text-green-400' : 'text-red-400'}>
        {diff > 0 ? '▲ +' : '▼ −'}{money(diff)}{pct}
        <span className="text-slate-400"> {es ? 'vs' : 'vs'} {hero.prevMonthName} 1–{hero.prevCutoffDay}</span>
      </span>
    )
  }

  return (
    <div className="p-4 sm:p-8 max-w-6xl mx-auto">
      <div className="flex flex-wrap justify-between items-center gap-3 mb-6">
        <h1 className="text-3xl sm:text-4xl font-bold text-white">{t('transactions.title')}</h1>
        <div className="flex gap-2">
          <button
            onClick={exportCsv}
            className="bg-[#132c4f] border border-cyan-300/40 text-cyan-200 font-semibold px-3 sm:px-4 py-2 rounded-lg hover:bg-[#12294d] flex items-center gap-2 text-sm sm:text-base"
          >
            <Download size={18} /> CSV
          </button>
          <button
            onClick={() => { resetForm(); setShowForm(true) }}
            className="bg-cyan-300 text-[#081426] font-bold px-3 sm:px-4 py-2 rounded-lg hover:bg-cyan-200 flex items-center gap-2 text-sm sm:text-base"
          >
            <Plus size={20} /> {t('transactions.addNew')}
          </button>
        </div>
      </div>

      {/* 1. HÉROE DEL MES */}
      <div className="rounded-2xl p-6 sm:p-8 mb-6 bg-gradient-to-br from-[#132c4f] to-[#081426] border border-cyan-300/30">
        <p className="text-slate-300 text-sm first-letter:uppercase">
          {es ? `Gasto de ${hero.monthName} (día 1 a hoy, ${hero.today})` : `Spending in ${hero.monthName} (day 1 to today, ${hero.today})`}
        </p>
        <p className="text-4xl sm:text-5xl font-bold text-white mt-1">{money(hero.expense)}</p>
        <p className="mt-2 text-sm">
          {hero.prevCount === 0
            ? <span className="text-slate-400">{es
                ? `Sin movimientos registrados en ${hero.prevMonthName} (1–${hero.prevCutoffDay}) para comparar.`
                : `No movements logged in ${hero.prevMonthName} (1–${hero.prevCutoffDay}) to compare against.`}</span>
            : deltaLine(hero.expense, hero.prevExpense, true)}
        </p>

        <div className="grid grid-cols-2 gap-4 mt-6">
          <div className="rounded-xl bg-[#081426]/60 border border-white/10 p-4">
            <p className="text-xs uppercase tracking-widest text-slate-400">{es ? 'Ingresos del mes' : 'Income this month'}</p>
            <p className="mt-1 text-2xl font-extrabold text-green-400">{money(hero.income)}</p>
            <p className="mt-1 text-xs">{deltaLine(hero.income, hero.prevIncome, false)}</p>
          </div>
          <div className="rounded-xl bg-[#081426]/60 border border-white/10 p-4">
            <p className="text-xs uppercase tracking-widest text-slate-400">{es ? 'Balance del mes' : 'Balance this month'}</p>
            <p className={`mt-1 text-2xl font-extrabold ${hero.balance >= 0 ? 'text-cyan-300' : 'text-red-400'}`}>
              {hero.balance < 0 ? '−' : ''}{money(hero.balance)}
            </p>
            <p className="mt-1 text-xs">{deltaLine(hero.balance, hero.prevBalance, false)}</p>
          </div>
        </div>

        {/* 2. TOP CATEGORÍAS DEL MES */}
        {hero.topCategories.length > 0 ? (
          <div className="mt-6">
            <p className="text-xs uppercase tracking-widest text-slate-400 mb-3">
              {es ? 'En qué se fue este mes' : 'Where it went this month'}
            </p>
            <ul className="space-y-3">
              {hero.topCategories.map(({ category, total, pct }) => (
                <li key={category}>
                  <div className="flex justify-between gap-3 text-sm mb-1">
                    <span className="text-slate-100">{translateCategory(category)}</span>
                    <span className="text-slate-300 whitespace-nowrap">
                      <b className="text-white">{money(total)}</b> · {pct.toFixed(0)}% {es ? 'del gasto' : 'of spending'}
                    </span>
                  </div>
                  <div className="h-2.5 rounded-full bg-slate-700 overflow-hidden">
                    <div className="h-full bg-cyan-300 rounded-full" style={{ width: `${Math.min(100, pct)}%` }} />
                  </div>
                </li>
              ))}
            </ul>
            <p className="text-slate-500 text-xs mt-3">
              {es
                ? 'Incluye todo gasto registrado del mes, también pagos de deuda/tarjeta si los registraste como gasto.'
                : 'Includes every expense logged this month, including debt/card payments if you logged them as expenses.'}
            </p>
          </div>
        ) : (
          <p className="text-slate-400 text-sm mt-6">
            {es ? 'Aún no hay gastos registrados este mes.' : 'No expenses logged yet this month.'}
          </p>
        )}
      </div>

      {/* PRESUPUESTOS DEL MES: límite que pone la persona, alerta 75%/100% */}
      <div className="rounded-2xl p-6 mb-6 bg-[#132c4f] border border-cyan-300/30">
        <h2 className="text-xl font-bold text-white mb-1">
          {es ? '🎯 Presupuestos del mes' : '🎯 Monthly budgets'}
        </h2>
        {budgetsReady === false ? (
          <p className="text-slate-400 text-sm">
            {es
              ? 'Los presupuestos se activan en breve. Mientras tanto, tus movimientos siguen igual.'
              : 'Budgets are being switched on shortly. Your transactions keep working as usual.'}
          </p>
        ) : (
          <>
            <p className="text-slate-400 text-sm mb-4">
              {es
                ? 'Tú pones el límite por categoría; te avisamos al 75% y si te pasas.'
                : 'You set the limit per category; we flag it at 75% and if you go over.'}
            </p>
            {budgets.length === 0 ? (
              <p className="text-slate-300 text-sm mb-4">
                {es
                  ? 'Aún no tienes presupuestos. Crea el primero: elige una categoría y cuánto quieres gastar como máximo este mes.'
                  : 'No budgets yet. Create your first: pick a category and the most you want to spend this month.'}
              </p>
            ) : (
              <ul className="space-y-4 mb-5">
                {budgets.map((b) => {
                  const spent = spentThisMonth(b.category)
                  const limit = Number(b.monthly_limit) || 0
                  const pct = limit > 0 ? (spent / limit) * 100 : 0
                  const bar = pct >= 100 ? 'bg-red-400' : pct >= 75 ? 'bg-amber-400' : 'bg-green-400'
                  return (
                    <li key={b.id}>
                      <div className="flex justify-between gap-3 text-sm mb-1">
                        <span className="text-slate-100 font-medium">{translateCategory(b.category)}</span>
                        <span className="text-slate-300 whitespace-nowrap">
                          <b className="text-white">{money(spent)}</b> / {money(limit)}
                          <button onClick={() => deleteBudget(b.id)} className="ml-2 text-red-400 hover:text-red-300" aria-label={es ? 'Borrar presupuesto' : 'Delete budget'}>🗑️</button>
                        </span>
                      </div>
                      <div className="h-2.5 rounded-full bg-slate-700 overflow-hidden">
                        <div className={`h-full ${bar} rounded-full`} style={{ width: `${Math.min(100, pct)}%` }} />
                      </div>
                      {pct >= 100 ? (
                        <p className="text-red-400 text-xs mt-1 font-semibold">
                          {es ? `🚨 Te pasaste por ${money(spent - limit)} (${pct.toFixed(0)}%)` : `🚨 Over by ${money(spent - limit)} (${pct.toFixed(0)}%)`}
                        </p>
                      ) : pct >= 75 ? (
                        <p className="text-amber-300 text-xs mt-1 font-semibold">
                          {es ? `⚠️ Vas en ${pct.toFixed(0)}% — te quedan ${money(limit - spent)}` : `⚠️ You're at ${pct.toFixed(0)}% — ${money(limit - spent)} left`}
                        </p>
                      ) : (
                        <p className="text-slate-400 text-xs mt-1">
                          {es ? `Vas en ${pct.toFixed(0)}% — te quedan ${money(limit - spent)}` : `You're at ${pct.toFixed(0)}% — ${money(limit - spent)} left`}
                        </p>
                      )}
                    </li>
                  )
                })}
              </ul>
            )}
            <form onSubmit={saveBudget} className="flex flex-wrap gap-2">
              <select
                value={budgetForm.category}
                onChange={(e) => setBudgetForm({ ...budgetForm, category: e.target.value })}
                className="border rounded-lg px-3 py-2 bg-[#0d2242] text-white"
                aria-label={es ? 'Categoría' : 'Category'}
              >
                {categories.filter((c) => c !== 'salary').map((cat) => (
                  <option key={cat} value={cat}>{translateCategory(cat)}</option>
                ))}
              </select>
              <input
                type="number" min="1" step="0.01" required
                placeholder={es ? 'Límite mensual $' : 'Monthly limit $'}
                value={budgetForm.monthly_limit}
                onChange={(e) => setBudgetForm({ ...budgetForm, monthly_limit: e.target.value })}
                className="border rounded-lg px-3 py-2 w-40"
              />
              <button type="submit" className="bg-cyan-300 text-[#081426] font-bold px-4 py-2 rounded-lg hover:bg-cyan-200">
                {es ? 'Guardar presupuesto' : 'Save budget'}
              </button>
            </form>
          </>
        )}
      </div>

      {showForm && (
        <div className="bg-[#132c4f] rounded-lg shadow p-4 sm:p-6 mb-8">
          <h2 className="text-2xl font-bold mb-6">{editingId ? t('transactions.editTitle') : t('transactions.newTitle')}</h2>
          {(() => {
            const amt = parseFloat(formData.amount)
            if (!amt || !formData.description.trim()) return null
            const norm = (x: string) => x.toLowerCase().trim()
            const dup = transactions.find((tx) => {
              if (editingId && tx.id === editingId) return false
              if (Math.abs(Number(tx.amount) - amt) > 0.001) return false
              const descMatch = norm(tx.description || '') === norm(formData.description)
                || (!!formData.merchant.trim() && norm(tx.merchant || '') === norm(formData.merchant))
              if (!descMatch) return false
              const days = Math.abs(parseLocalDate(tx.date).getTime() - parseLocalDate(formData.date).getTime()) / 86400000
              return days <= 3
            })
            if (!dup) return null
            return (
              <div className="mb-4 rounded-lg bg-amber-500/15 border border-amber-400/40 text-amber-200 px-4 py-3 text-sm">
                {es
                  ? `Posible duplicado: ya registraste $${Number(dup.amount).toFixed(2)} en ${dup.description} el ${parseLocalDate(dup.date).toLocaleDateString('es-ES')}. Puedes guardar igual si es otro gasto.`
                  : `Possible duplicate: you already recorded $${Number(dup.amount).toFixed(2)} for ${dup.description} on ${parseLocalDate(dup.date).toLocaleDateString('en-US')}. You can still save it if it's a separate expense.`}
              </div>
            )
          })()}
          <form onSubmit={handleSubmit} className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="sm:col-span-2">
              <label className="block text-sm font-medium mb-2">{t('transactions.description')}</label>
              <input
                type="text"
                value={formData.description}
                onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                required
                className="w-full border rounded px-3 py-2"
              />
            </div>

            <div>
              <label className="block text-sm font-medium mb-2">{t('transactions.amount')}</label>
              <input
                type="number"
                step="0.01"
                value={formData.amount}
                onChange={(e) => setFormData({ ...formData, amount: e.target.value })}
                required
                className="w-full border rounded px-3 py-2"
              />
            </div>

            <div>
              <label className="block text-sm font-medium mb-2">{t('transactions.type')}</label>
              <select
                value={formData.type}
                onChange={(e) => setFormData({ ...formData, type: e.target.value as 'income' | 'expense' })}
                className="w-full border rounded px-3 py-2"
              >
                <option value="expense">{t('transactions.expense')}</option>
                <option value="income">{t('transactions.income')}</option>
              </select>
            </div>

            <div>
              <label className="block text-sm font-medium mb-2">{t('transactions.category')}</label>
              <select
                value={formData.category}
                onChange={(e) => setFormData({ ...formData, category: e.target.value })}
                className="w-full border rounded px-3 py-2"
              >
                {categories.map(cat => (
                  <option key={cat} value={cat}>{translateCategory(cat)}</option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-sm font-medium mb-2">{t('transactions.date')}</label>
              <input
                type="date"
                value={formData.date}
                onChange={(e) => setFormData({ ...formData, date: e.target.value })}
                required
                className="w-full border rounded px-3 py-2"
              />
            </div>

            <div>
              <label className="block text-sm font-medium mb-2">{t('transactions.merchant')}</label>
              <input
                type="text"
                value={formData.merchant}
                onChange={(e) => setFormData({ ...formData, merchant: e.target.value })}
                className="w-full border rounded px-3 py-2"
              />
            </div>

            <div>
              <label className="block text-sm font-medium mb-2">{t('transactions.paymentMethod')}</label>
              <select
                value={formData.payment_method}
                onChange={(e) => setFormData({ ...formData, payment_method: e.target.value })}
                className="w-full border rounded px-3 py-2"
              >
                {paymentMethods.map(method => (
                  <option key={method.value} value={method.value}>{method.label}</option>
                ))}
              </select>
            </div>

            {(formData.payment_method === 'credit_card' || formData.payment_method === 'card_payment') && formData.type === 'expense' && (
              <div>
                <label className="block text-sm font-medium mb-2">
                  {formData.payment_method === 'card_payment'
                    ? (es ? '¿A cuál tarjeta pagaste?' : 'Which card did you pay?')
                    : (es ? '¿Cuál tarjeta usaste?' : 'Which card did you use?')}
                </label>
                {cards.length > 0 ? (
                  <select
                    value={formData.card_id}
                    onChange={(e) => setFormData({ ...formData, card_id: e.target.value })}
                    className="w-full border rounded px-3 py-2"
                    required
                  >
                    <option value="">{es ? 'Selecciona tu tarjeta' : 'Select your card'}</option>
                    {cards.map((c: any) => (
                      <option key={c.id} value={c.id}>
                        {c.name}{c.last_four ? ` •••• ${c.last_four}` : ''} — ${Number(c.balance || 0).toFixed(2)}
                      </option>
                    ))}
                  </select>
                ) : (
                  <p className="text-sm text-slate-400">
                    {es
                      ? 'Aún no tienes tarjetas registradas. Agrégala en Tarjetas para llevar su saldo al día.'
                      : 'No cards registered yet. Add one in Cards to track its balance.'}
                  </p>
                )}
              </div>
            )}

            <div className="sm:col-span-2">
              <label className="block text-sm font-medium mb-2">{t('transactions.notes')}</label>
              <textarea
                value={formData.notes}
                onChange={(e) => setFormData({ ...formData, notes: e.target.value })}
                className="w-full border rounded px-3 py-2"
                rows={3}
              />
            </div>

            <div className="sm:col-span-2 flex gap-4">
              <button
                type="submit"
                className="bg-blue-600 text-white px-6 py-2 rounded hover:bg-blue-700"
              >
                {editingId ? t('transactions.update') : t('common.save')}
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowForm(false)
                  resetForm()
                }}
                className="bg-gray-300 text-slate-100 px-6 py-2 rounded hover:bg-gray-400"
              >
                {t('common.cancel')}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* FILTROS */}
      <div className="bg-[#132c4f] rounded-lg shadow p-4 mb-4">
        <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
          <input
            type="text"
            placeholder={t('transactions.search')}
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="border rounded px-3 py-2 col-span-2 md:col-span-1"
          />
          <select
            value={filterType}
            onChange={(e) => setFilterType(e.target.value as any)}
            className="border rounded px-3 py-2"
          >
            <option value="all">{t('transactions.all')}</option>
            <option value="income">{t('transactions.income')}</option>
            <option value="expense">{t('transactions.expense')}</option>
          </select>
          <select
            value={filterCategory}
            onChange={(e) => setFilterCategory(e.target.value)}
            className="border rounded px-3 py-2"
          >
            <option value="all">{t('transactions.allCategories')}</option>
            {categories.map(cat => (
              <option key={cat} value={cat}>{translateCategory(cat)}</option>
            ))}
          </select>
          <input
            type="date"
            value={filterDateFrom}
            onChange={(e) => setFilterDateFrom(e.target.value)}
            className="border rounded px-3 py-2"
            aria-label={es ? 'Desde' : 'From'}
          />
          <input
            type="date"
            value={filterDateTo}
            onChange={(e) => setFilterDateTo(e.target.value)}
            className="border rounded px-3 py-2"
            aria-label={es ? 'Hasta' : 'To'}
          />
        </div>
      </div>

      {/* Totales de la lista visible: etiquetados como según filtros, nunca como del mes */}
      <p className="text-sm text-slate-400 mb-4 px-1">
        {filtersActive
          ? (es ? 'Según filtros: ' : 'Per filters: ')
          : (es ? 'Historial completo: ' : 'Full history: ')}
        <span className="text-slate-200">{filteredTransactions.length} {es ? 'movimientos' : 'movements'}</span>
        {' · '}<span className="text-green-400">+{money(filteredIncome)}</span>
        {' · '}<span className="text-red-400">−{money(filteredExpense)}</span>
        {' · '}{es ? 'balance' : 'balance'}{' '}
        <span className={filteredIncome - filteredExpense >= 0 ? 'text-cyan-300' : 'text-red-400'}>
          {filteredIncome - filteredExpense < 0 ? '−' : ''}{money(filteredIncome - filteredExpense)}
        </span>
        {filtersActive && (
          <button
            onClick={() => { setSearchTerm(''); setFilterType('all'); setFilterCategory('all'); setFilterDateFrom(''); setFilterDateTo('') }}
            className="ml-3 text-cyan-300 underline"
          >
            {es ? 'Limpiar filtros' : 'Clear filters'}
          </button>
        )}
      </p>

      {/* 3. LISTA AGRUPADA POR DÍA */}
      <div className="bg-[#132c4f] rounded-xl shadow overflow-hidden">
        {grouped.length > 0 ? grouped.map(group => (
          <div key={group.key}>
            <div className="flex justify-between items-center gap-3 px-4 py-2.5 bg-[#12294d] border-b border-white/5">
              <h3 className="text-sm font-semibold text-slate-200 first-letter:uppercase">{dayLabel(group.key)}</h3>
              <span className={`text-sm font-semibold whitespace-nowrap ${group.net >= 0 ? 'text-green-400' : 'text-slate-300'}`}>
                {group.net >= 0 ? '+' : '−'}{money(group.net)}
              </span>
            </div>
            <ul className="divide-y divide-slate-700/60">
              {group.items.map(tx => (
                <li key={tx.id} className="flex items-center gap-3 px-4 py-3 hover:bg-[#0d2242]">
                  <div className="flex-1 min-w-0">
                    <p className="text-slate-100 truncate">{tx.description}</p>
                    <p className="text-xs text-slate-400 truncate">
                      {translateCategory(tx.category)}
                      {tx.merchant ? ` · ${tx.merchant}` : ''}
                      {' · '}{translatePaymentMethod(tx.payment_method || 'other')}
                    </p>
                  </div>
                  <span className={`font-semibold whitespace-nowrap ${tx.type === 'income' ? 'text-green-400' : 'text-white'}`}>
                    {tx.type === 'income' ? '+' : '−'}{money(Number(tx.amount) || 0)}
                  </span>
                  <button
                    onClick={() => handleEdit(tx)}
                    className="text-cyan-300 hover:text-cyan-100 p-1.5 shrink-0"
                    aria-label={es ? 'Editar' : 'Edit'}
                  >
                    <Edit2 size={17} />
                  </button>
                  <button
                    onClick={() => handleDelete(tx.id)}
                    className="text-red-400 hover:text-red-300 p-1.5 shrink-0"
                    aria-label={es ? 'Eliminar' : 'Delete'}
                  >
                    <Trash2 size={17} />
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )) : (
          <p className="py-10 text-center text-slate-400 px-4">
            {transactions.length === 0
              ? (es ? 'Aún no tienes transacciones. Registra la primera con «+ Nueva Transacción».' : 'No transactions yet. Log your first one with “+ New Transaction”.')
              : (es ? 'Ningún movimiento coincide con esos filtros.' : 'No movements match those filters.')}
          </p>
        )}
      </div>
    </div>
  )
}
