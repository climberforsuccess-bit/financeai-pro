import { useEffect, useState } from 'react'
import { useAuthStore } from '../stores/authStore'
import { useLanguage } from '../context/LanguageContext'
import LanguageToggle from '../components/LanguageToggle'
import apiClient from '../services/apiClient'
import { Link } from 'react-router-dom'
import { upcomingDues } from '../lib/cardDue'

interface Debt {
  id: string
  name: string
  current_balance: number
  interest_rate: number
  debt_type: string
  status: string
  bank?: string
}

interface Transaction {
  id: string
  description: string
  type: 'income' | 'expense'
  amount: number
  date: string
}

export default function Dashboard() {
  const { session } = useAuthStore()
  const { t, language } = useLanguage()
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [data, setData] = useState<any>(null)

  useEffect(() => {
    if (!session?.access_token) return

    const loadDashboard = async () => {
      try {
        setError(null)
        await apiClient.post('/api/subscriptions/process-due', {}).catch(() => {})
        // Correo de bienvenida: una vez por sesión, sin bloquear ni UI.
        if (!sessionStorage.getItem('welcome-checked')) {
          sessionStorage.setItem('welcome-checked', '1')
          apiClient.post('/api/welcome', {}).catch(() => {})
        }
        const response = await apiClient.get('/api/dashboard')
        const dash = response.data.data
        // Engine 4: mínimos reales + ingresos del mes en curso
        try {
          const [debtsRes, txRes, cardsRes] = await Promise.all([
            apiClient.get('/api/debts'),
            apiClient.get('/api/transactions'),
            apiClient.get('/api/cards').catch(() => ({ data: { data: [] } })),
          ])
          dash.allCards = cardsRes.data.data || []
          dash.allDebts = debtsRes.data.data || []
          const now = new Date()
          dash.monthIncome = (txRes.data.data || [])
            .filter((tx: any) => tx.type === 'income' && tx.date &&
              new Date(tx.date).getFullYear() === now.getFullYear() &&
              new Date(tx.date).getMonth() === now.getMonth())
            .reduce((sum: number, tx: any) => sum + (Number(tx.amount) || 0), 0)
        } catch { dash.allDebts = []; dash.monthIncome = 0 }
        setData(dash)
      } catch (err: any) {
        console.error('Dashboard error:', err)
        setError(err.response?.data?.error || err.message || t('dashboard.error'))
      } finally {
        setLoading(false)
      }
    }

    loadDashboard()
  }, [session?.access_token, t])

  if (loading) return <div className="p-8">{t('dashboard.loading')}</div>
  if (error) return <div className="p-8 text-red-600">{t('dashboard.error')}: {error}</div>
  if (!data) return <div className="p-8">{t('dashboard.noData')}</div>

  const { summary = {}, debts = [], lastTransactions = [], subscriptions = [] } = data
  const { totalDebt = 0, totalSaved = 0, monthlySubscriptionCost = 0 } = summary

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

  return (
    <div className="p-8 max-w-6xl mx-auto">
      <div className="flex justify-between items-center mb-8">
        <div>
          <h1 className="text-4xl font-bold text-white">{t('dashboard.title')}</h1>
        </div>
        <LanguageToggle />
      </div>


      {(() => {
        const dues = upcomingDues((data.allCards || []) as any[]).filter(({ due }) => due.daysLeft <= 7)
        if (dues.length === 0) return null
        const { card, due } = dues[0]
        const urgent = due.overdue || due.daysLeft <= 3
        const fecha = due.date.toLocaleDateString(language === 'es' ? 'es-US' : 'en-US', { weekday: 'long', day: 'numeric', month: 'long' })
        return (
          <Link to="/cards" className={`block rounded-lg px-4 py-3 mb-8 text-sm border ${urgent ? 'bg-red-500/15 border-red-400/40 text-red-200' : 'bg-amber-500/15 border-amber-400/40 text-amber-200'}`}>
            {language === 'es'
              ? `⚠️ ${card.name} ${due.overdue ? 'venció' : due.daysLeft === 0 ? 'vence hoy' : `vence en ${due.daysLeft} día(s)`} (${fecha}). Mínimo $${(Number(card.minimum_payment) || 0).toFixed(2)} · Saldo $${(Number(card.balance) || 0).toFixed(2)}. Toca para ver vencimientos.`
              : `⚠️ ${card.name} ${due.overdue ? 'is overdue' : due.daysLeft === 0 ? 'is due today' : `is due in ${due.daysLeft} day(s)`} (${fecha}). Minimum $${(Number(card.minimum_payment) || 0).toFixed(2)} · Balance $${(Number(card.balance) || 0).toFixed(2)}. Tap to see due dates.`}
            {dues.length > 1 && (language === 'es' ? ` Y ${dues.length - 1} más esta semana.` : ` And ${dues.length - 1} more this week.`)}
          </Link>
        )
      })()}

      <div className="grid grid-cols-1 md:grid-cols-3 gap-6 mb-8">
        <div className="bg-[#0e2140] rounded-lg shadow p-6">
          <h3 className="text-slate-300 text-sm font-medium mb-2">{t('dashboard.totalDebt')}</h3>
          <p className="text-3xl font-bold text-red-600">${totalDebt.toFixed(2)}</p>
          <p className="text-slate-400 text-xs mt-2">{debts.length} {t('dashboard.debts')}</p>
        </div>

        <div className="bg-[#0e2140] rounded-lg shadow p-6">
          <h3 className="text-slate-300 text-sm font-medium mb-2">{t('dashboard.activeSubscriptions')}</h3>
          <p className="text-3xl font-bold text-cyan-300">${monthlySubscriptionCost.toFixed(2)}</p>
          <p className="text-slate-400 text-xs mt-2">{subscriptions.length} {t('dashboard.subscriptions')}</p>
        </div>

        <div className="bg-[#0e2140] rounded-lg shadow p-6">
          <h3 className="text-slate-300 text-sm font-medium mb-2">{t('dashboard.savings')}</h3>
          <p className="text-3xl font-bold text-green-600">${totalSaved.toFixed(2)}</p>
          <p className="text-slate-400 text-xs mt-2">{t('dashboard.totalIncome')}</p>
        </div>
      </div>

      {/* Engine 4: pronóstico determinista próximos 30 días */}
      {(() => {
        const now = new Date()
        const in30 = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000)
        const subsDue = (subscriptions || []).filter((sub: any) => {
          if (!sub.next_billing_date) return false
          const d = new Date(sub.next_billing_date + 'T00:00:00')
          return d >= new Date(now.toDateString()) && d <= in30
        })
        const subsTotal = subsDue.reduce((sum: number, sub: any) => sum + (Number(sub.my_share ?? sub.amount) || 0), 0)
        const minimums = (data.allDebts || []).reduce((sum: number, d: any) => sum + (Number(d.minimum_payment) || 0), 0)
        const committed = subsTotal + minimums
        const income = Number(data.monthIncome) || 0
        return (
          <div className="bg-[#0e2140] rounded-lg shadow p-6 mb-8">
            <h2 className="text-xl font-bold mb-4 text-white">
              {language === 'es' ? 'Pronóstico próximos 30 días' : 'Next 30 days forecast'}
            </h2>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div>
                <p className="text-slate-300 text-sm">{language === 'es' ? 'Suscripciones que vencen' : 'Subscriptions due'}</p>
                <p className="text-2xl font-bold text-orange-400">${subsTotal.toFixed(2)}</p>
                <p className="text-slate-400 text-xs mt-1">{subsDue.length} {language === 'es' ? 'cobros en 30 días' : 'charges in 30 days'}</p>
              </div>
              <div>
                <p className="text-slate-300 text-sm">{language === 'es' ? 'Pagos mínimos de deudas' : 'Debt minimum payments'}</p>
                <p className="text-2xl font-bold text-orange-400">${minimums.toFixed(2)}</p>
              </div>
              <div>
                <p className="text-slate-300 text-sm">{language === 'es' ? 'Salidas comprometidas' : 'Committed outflows'}</p>
                <p className="text-2xl font-bold text-white">${committed.toFixed(2)}</p>
                {income > 0 ? (
                  <p className={`text-sm mt-1 ${income - committed >= 0 ? 'text-green-400' : 'text-red-400'}`}>
                    {language === 'es' ? 'Flujo libre estimado' : 'Estimated free flow'}: ${(income - committed).toFixed(2)}
                  </p>
                ) : (
                  <p className="text-slate-400 text-xs mt-1">
                    {language === 'es' ? 'Registra ingresos este mes para ver tu flujo libre.' : 'Log income this month to see your free flow.'}
                  </p>
                )}
              </div>
            </div>
            <p className="text-slate-500 text-xs mt-4">
              {language === 'es'
                ? 'Fórmula: salidas = suscripciones con cobro en 30 días (tu parte si es compartida) + pagos mínimos registrados. Flujo libre = ingresos registrados este mes − salidas.'
                : 'Formula: outflows = subscriptions billing within 30 days (your share if shared) + registered minimum payments. Free flow = income logged this month − outflows.'}
            </p>
          </div>
        )
      })()}

      <div className="bg-[#0e2140] rounded-lg shadow p-6 mb-8">
        <h2 className="text-xl font-bold mb-4">{t('dashboard.debtsSection')}</h2>
        {debts.length > 0 ? (
          <table className="w-full text-sm">
            <thead className="border-b">
              <tr>
                <th className="text-left py-2 font-medium text-slate-200">{t('dashboard.name')}</th>
                <th className="text-left py-2 font-medium text-slate-200">{t('dashboard.type')}</th>
                <th className="text-right py-2 font-medium text-slate-200">{t('dashboard.balance')}</th>
              </tr>
            </thead>
            <tbody>
              {debts.slice(0, 5).map((debt: Debt) => (
                <tr key={debt.id} className="border-b border-slate-700/60 hover:bg-[#0a1a33]">
                  <td className="py-2 text-slate-100">{debt.name}</td>
                  <td className="py-2 text-slate-100">{getDebtTypeLabel(debt.debt_type)}</td>
                  <td className="text-right py-2 font-semibold text-white">${debt.current_balance?.toFixed(2) || '0.00'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <p className="text-slate-400">{t('dashboard.noDebts')}</p>
        )}
      </div>

      <div className="bg-[#0e2140] rounded-lg shadow p-6">
        <h2 className="text-xl font-bold mb-4">{t('dashboard.recentTransactions')}</h2>
        {lastTransactions.length > 0 ? (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="border-b bg-[#0a1a33]">
                <tr>
                  <th className="text-left py-3 px-2 font-medium text-slate-200">{t('dashboard.description')}</th>
                  <th className="text-left py-3 px-2 font-medium text-slate-200">{t('dashboard.type')}</th>
                  <th className="text-right py-3 px-2 font-medium text-slate-200">{t('dashboard.amount')}</th>
                  <th className="text-left py-3 px-2 font-medium text-slate-200">{t('dashboard.date')}</th>
                </tr>
              </thead>
              <tbody>
                {lastTransactions.map((tx: Transaction) => (
                  <tr key={tx.id} className="border-b border-slate-700/60 hover:bg-[#0a1a33]">
                    <td className="py-3 px-2 text-slate-100">{tx.description}</td>
                    <td className="py-3 px-2 text-xs">
                      <span className={`px-2 py-1 rounded ${tx.type === 'income' ? 'bg-green-100 text-green-800' : 'bg-red-100 text-red-800'}`}>
                        {tx.type === 'income' ? t('transactions.income') : t('transactions.expense')}
                      </span>
                    </td>
                    <td className="py-3 px-2 text-right font-semibold text-white">${tx.amount.toFixed(2)}</td>
                    <td className="py-3 px-2 text-slate-400 text-xs">{new Date(tx.date).toLocaleDateString(language === 'es' ? 'es-ES' : 'en-US')}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="text-slate-400">{t('dashboard.noTransactions')}</p>
        )}
      </div>
    </div>
  )
}
