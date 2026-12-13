import { useEffect, useState } from 'react'
import { useAuthStore } from '../stores/authStore'
import { useLanguage } from '../context/LanguageContext'
import apiClient from '../services/apiClient'
import { Trash2, Edit2, Plus } from 'lucide-react'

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

export default function Transactions() {
  const { user } = useAuthStore()
  const { language, t } = useLanguage()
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
    date: new Date().toISOString().split('T')[0],
    merchant: '',
    payment_method: 'credit_card',
    card_id: '',
    notes: '',
  })

  const categories = [
    'food', 'transport', 'utilities', 'entertainment', 'health',
    'shopping', 'education', 'subscriptions', 'salary', 'debt', 'other'
  ]

  const paymentMethods = [
    { value: 'credit_card', label: t('paymentMethod.creditCard') },
    { value: 'debit_card', label: t('paymentMethod.debitCard') },
    { value: 'cash', label: t('paymentMethod.cash') },
    { value: 'transfer', label: t('paymentMethod.transfer') },
    { value: 'check', label: t('paymentMethod.check') },
    { value: 'other', label: t('paymentMethod.other') },
    { value: 'card_payment', label: language === 'es' ? 'Pago a tarjeta' : 'Card payment' },
  ]

  const translatePaymentMethod = (method: string): string => {
    const found = paymentMethods.find(m => m.value === method)
    return found ? found.label : method
  }

  const translateCategory = (cat: string): string => {
    const key = `category.${cat}`
    const translated = t(key)
    return translated === key ? cat : translated
  }

  const [cards, setCards] = useState<any[]>([])

  useEffect(() => {
    if (!user?.id) return
    loadTransactions()
    apiClient.get('/api/cards')
      .then((r) => setCards((r.data.data || []).filter((c: any) => c.card_type !== 'debit')))
      .catch(() => setCards([]))
  }, [user?.id])

  const loadTransactions = async () => {
    try {
      setLoading(true)
      setError(null)
      const response = await apiClient.get('/api/transactions')
      setTransactions(response.data.data || response.data || [])
    } catch (err: any) {
      console.error('Error loading transactions:', err)
      setError(err.response?.data?.error || err.message || 'Error al cargar transacciones')
    } finally {
      setLoading(false)
    }
  }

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
      date: transaction.date,
      merchant: transaction.merchant || '',
      payment_method: transaction.payment_method || 'credit_card',
      card_id: transaction.card_id || '',
      notes: transaction.notes || '',
    })
    setEditingId(transaction.id)
    setShowForm(true)
  }

  const handleDelete = async (id: string) => {
    if (!confirm(language === 'es' ? '¿Eliminar esta transacción?' : 'Delete this transaction?')) return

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
      date: new Date().toISOString().split('T')[0],
      merchant: '',
      payment_method: 'credit_card',
      card_id: '',
      notes: '',
    })
    setEditingId(null)
  }

  const filteredTransactions = transactions.filter(tx => {
    const matchesSearch = tx.description.toLowerCase().includes(searchTerm.toLowerCase()) ||
                         (tx.merchant?.toLowerCase().includes(searchTerm.toLowerCase()))
    const matchesType = filterType === 'all' || tx.type === filterType
    const matchesCategory = filterCategory === 'all' || tx.category === filterCategory
    const txDate = new Date(tx.date)
    const matchesDateFrom = !filterDateFrom || txDate >= new Date(filterDateFrom)
    const matchesDateTo = !filterDateTo || txDate <= new Date(filterDateTo)

    return matchesSearch && matchesType && matchesCategory && matchesDateFrom && matchesDateTo
  })

  const totalIncome = filteredTransactions.filter(tx => tx.type === 'income').reduce((sum, tx) => sum + tx.amount, 0)
  const totalExpense = filteredTransactions.filter(tx => tx.type === 'expense').reduce((sum, tx) => sum + tx.amount, 0)

  if (loading) return <div className="p-8">{t('common.loading')}</div>
  if (error) return <div className="p-8 text-red-600">{t('common.error')}: {error}</div>

  const exportCsv = () => {
    const header = 'fecha,descripcion,comercio,categoria,tipo,monto'
    const rows = filteredTransactions.map(tx =>
      [tx.date, `"${(tx.description || '').replace(/"/g, '""')}"`, `"${(tx.merchant || '').replace(/"/g, '""')}"`, tx.category, tx.type, tx.amount].join(',')
    )
    const blob = new Blob([[header, ...rows].join('\n')], { type: 'text/csv;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = 'transacciones-financeai.csv'
    a.click()
    URL.revokeObjectURL(url)
  }

  return (
    <div className="p-8 max-w-6xl mx-auto">
      <div className="flex justify-between items-center mb-8">
        <h1 className="text-4xl font-bold text-white">{t('transactions.title')}</h1>
        <button
          onClick={() => {
            resetForm()
            setShowForm(true)
          }}
          className="bg-cyan-300 text-[#081426] font-bold px-4 py-2 rounded-lg hover:bg-cyan-200 flex items-center gap-2"
        >
          <Plus size={20} /> {t('transactions.addNew')}
        </button>
        <button
          onClick={exportCsv}
          className="ml-3 bg-[#0e2140] border border-cyan-300/40 text-cyan-200 font-semibold px-4 py-2 rounded-lg hover:bg-[#12294d]"
        >
          Exportar CSV
        </button>
      </div>

      <div className="grid gap-4 sm:grid-cols-3 mb-8">
        <div className="rounded-2xl border border-white/10 bg-[#0e2140] p-5">
          <p className="text-xs uppercase tracking-widest text-slate-400">{t('transactions.incomeTotal')}</p>
          <p className="mt-2 text-3xl font-extrabold text-green-400">${totalIncome.toFixed(2)}</p>
        </div>
        <div className="rounded-2xl border border-white/10 bg-[#0e2140] p-5">
          <p className="text-xs uppercase tracking-widest text-slate-400">{t('transactions.expenseTotal')}</p>
          <p className="mt-2 text-3xl font-extrabold text-red-400">${totalExpense.toFixed(2)}</p>
        </div>
        <div className="rounded-2xl border border-white/10 bg-[#0e2140] p-5">
          <p className="text-xs uppercase tracking-widest text-slate-400">Balance</p>
          <p className={`mt-2 text-3xl font-extrabold ${totalIncome - totalExpense >= 0 ? 'text-cyan-300' : 'text-red-400'}`}>${(totalIncome - totalExpense).toFixed(2)}</p>
        </div>
      </div>

      {showForm && (
        <div className="bg-[#0e2140] rounded-lg shadow p-6 mb-8">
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
              const days = Math.abs(new Date(tx.date).getTime() - new Date(formData.date).getTime()) / 86400000
              return days <= 3
            })
            if (!dup) return null
            return (
              <div className="mb-4 rounded-lg bg-amber-500/15 border border-amber-400/40 text-amber-200 px-4 py-3 text-sm">
                {language === 'es'
                  ? `Posible duplicado: ya registraste $${Number(dup.amount).toFixed(2)} en ${dup.description} el ${new Date(dup.date).toLocaleDateString('es-ES')}. Puedes guardar igual si es otro gasto.`
                  : `Possible duplicate: you already recorded $${Number(dup.amount).toFixed(2)} for ${dup.description} on ${new Date(dup.date).toLocaleDateString('en-US')}. You can still save it if it's a separate expense.`}
              </div>
            )
          })()}
          <form onSubmit={handleSubmit} className="grid grid-cols-2 gap-4">
            <div className="col-span-2">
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
                    ? (language === 'es' ? '¿A cuál tarjeta pagaste?' : 'Which card did you pay?')
                    : (language === 'es' ? '¿Cuál tarjeta usaste?' : 'Which card did you use?')}
                </label>
                {cards.length > 0 ? (
                  <select
                    value={formData.card_id}
                    onChange={(e) => setFormData({ ...formData, card_id: e.target.value })}
                    className="w-full border rounded px-3 py-2"
                    required
                  >
                    <option value="">{language === 'es' ? 'Selecciona tu tarjeta' : 'Select your card'}</option>
                    {cards.map((c: any) => (
                      <option key={c.id} value={c.id}>
                        {c.name}{c.last_four ? ` •••• ${c.last_four}` : ''} — ${Number(c.balance || 0).toFixed(2)}
                      </option>
                    ))}
                  </select>
                ) : (
                  <p className="text-sm text-slate-400">
                    {language === 'es'
                      ? 'Aún no tienes tarjetas registradas. Agrégala en Tarjetas para llevar su saldo al día.'
                      : 'No cards registered yet. Add one in Cards to track its balance.'}
                  </p>
                )}
              </div>
            )}

            <div className="col-span-2">
              <label className="block text-sm font-medium mb-2">{t('transactions.notes')}</label>
              <textarea
                value={formData.notes}
                onChange={(e) => setFormData({ ...formData, notes: e.target.value })}
                className="w-full border rounded px-3 py-2"
                rows={3}
              />
            </div>

            <div className="col-span-2 flex gap-4">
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

      <div className="bg-[#0e2140] rounded-lg shadow p-4 mb-8">
        <div className="grid grid-cols-2 md:grid-cols-5 gap-4">
          <input
            type="text"
            placeholder={t('transactions.search')}
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="border rounded px-3 py-2"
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
          />

          <input
            type="date"
            value={filterDateTo}
            onChange={(e) => setFilterDateTo(e.target.value)}
            className="border rounded px-3 py-2"
          />
        </div>
      </div>

      <div className="bg-[#0e2140] rounded-lg shadow overflow-hidden">
        <table className="w-full text-sm">
          <thead className="bg-[#12294d] border-b">
            <tr>
              <th className="text-left py-3 px-4 font-medium">{t('transactions.description')}</th>
              <th className="text-left py-3 px-4 font-medium">{t('transactions.category')}</th>
              <th className="text-left py-3 px-4 font-medium">{t('transactions.merchant')}</th>
              <th className="text-left py-3 px-4 font-medium">{t('transactions.paymentMethod')}</th>
              <th className="text-right py-3 px-4 font-medium">{t('transactions.amount')}</th>
              <th className="text-left py-3 px-4 font-medium">{t('transactions.date')}</th>
              <th className="text-center py-3 px-4 font-medium">{t('transactions.actions')}</th>
            </tr>
          </thead>
          <tbody>
            {filteredTransactions.length > 0 ? (
              filteredTransactions.map((tx) => (
                <tr key={tx.id} className="border-b hover:bg-[#0a1a33]">
                  <td className="py-3 px-4">{tx.description}</td>
                  <td className="py-3 px-4">{translateCategory(tx.category)}</td>
                  <td className="py-3 px-4">{tx.merchant || '-'}</td>
                  <td className="py-3 px-4"><span className="text-xs bg-cyan-300/15 text-blue-800 px-2 py-1 rounded">{translatePaymentMethod(tx.payment_method || 'other')}</span></td>
                  <td className={`text-right py-3 px-4 font-semibold ${tx.type === 'income' ? 'text-green-600' : 'text-red-600'}`}>
                    {tx.type === 'income' ? '+' : '-'}${tx.amount.toFixed(2)}
                  </td>
                  <td className="py-3 px-4 text-slate-400">{new Date(tx.date).toLocaleDateString(language === 'es' ? 'es-ES' : 'en-US')}</td>
                  <td className="py-3 px-4 text-center flex gap-2 justify-center">
                    <button
                      onClick={() => handleEdit(tx)}
                      className="text-cyan-300 hover:text-blue-800"
                    >
                      <Edit2 size={18} />
                    </button>
                    <button
                      onClick={() => handleDelete(tx.id)}
                      className="text-red-600 hover:text-red-800"
                    >
                      <Trash2 size={18} />
                    </button>
                  </td>
                </tr>
              ))
            ) : (
              <tr>
                <td colSpan={7} className="py-8 text-center text-slate-400">
                  {t('dashboard.noTransactions')}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  )
}
