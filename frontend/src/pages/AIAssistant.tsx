import { useState } from 'react'
import { useLanguage } from '../context/LanguageContext'
import apiClient from '../services/apiClient'

interface AIInsight {
  title: string
  message: string
  priority: 'high' | 'medium' | 'low'
}

const priorityStyles: Record<AIInsight['priority'], string> = {
  high: 'bg-red-100 text-red-800',
  medium: 'bg-yellow-100 text-yellow-800',
  low: 'bg-green-100 text-green-800',
}

export default function AIAssistant() {
  const { language, t } = useLanguage()
  const [insights, setInsights] = useState<AIInsight[] | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  // La IA es pago por uso: se llama SOLO cuando el usuario pulsa el botón.
  // Nada de auto-refresh ni llamadas al cargar la página.
  const handleGenerate = async () => {
    setLoading(true)
    setError(null)
    setInsights(null)
    try {
      const [dashboardRes, debtsRes, transactionsRes] = await Promise.all([
        apiClient.get('/api/dashboard'),
        apiClient.get('/api/debts'),
        apiClient.get('/api/transactions'),
      ])

      const dashboard = dashboardRes.data.data || {}
      const summary = dashboard.summary || {}
      const transactions = transactionsRes.data.data || []

      const totalIncome = transactions
        .filter((tx: any) => tx.type === 'income')
        .reduce((sum: number, tx: any) => sum + Number(tx.amount || 0), 0)
      const totalExpenses = transactions
        .filter((tx: any) => tx.type === 'expense')
        .reduce((sum: number, tx: any) => sum + Number(tx.amount || 0), 0)

      const payload = {
        summary: {
          totalDebt: summary.totalDebt || 0,
          totalIncome,
          totalExpenses,
          totalSaved: summary.totalSaved || 0,
          lastTransactions: (dashboard.lastTransactions || []).map((tx: any) => ({
            description: tx.description,
            type: tx.type,
            amount: tx.amount,
            date: tx.date,
          })),
        },
        debts: (debtsRes.data.data || []).map((d: any) => ({
          id: d.id,
          name: d.name,
          current_balance: d.current_balance,
          interest_rate: d.interest_rate || 0,
          debt_type: d.debt_type,
        })),
      }

      const res = await apiClient.post(`/api/ai/dashboard-insights?lang=${language}`, payload)
      setInsights(res.data.insights || [])
    } catch (err: any) {
      console.error('AI insights error:', err)
      // 500 sin OPENAI_API_KEY en el entorno, 400, red caída, etc.:
      // mensaje claro en la UI en vez de romperse.
      setError(t('ai.unavailable'))
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="p-8 max-w-6xl mx-auto">
      <h1 className="text-4xl font-bold text-gray-900 mb-2">
        {t('ai.title')}
      </h1>
      <p className="text-gray-600 mb-8">{t('ai.subtitle')}</p>

      <div className="bg-white rounded-lg shadow p-6">
        <button
          onClick={handleGenerate}
          disabled={loading}
          className="bg-blue-600 text-white px-6 py-2 rounded-lg hover:bg-blue-700 disabled:bg-gray-400"
        >
          {loading ? t('ai.generating') : t('ai.generate')}
        </button>
        <p className="text-xs text-gray-500 mt-2">{t('ai.note')}</p>

        {error && (
          <p className="mt-4 bg-red-50 border border-red-200 text-red-700 px-4 py-3 rounded-lg">
            {error}
          </p>
        )}

        {!error && !loading && !insights && (
          <p className="mt-4 text-gray-500">{t('ai.noInsights')}</p>
        )}

        {insights && insights.length > 0 && (
          <ul className="mt-6 space-y-4">
            {insights.map((insight, i) => (
              <li key={i} className="border rounded-lg p-4">
                <div className="flex items-center gap-2 mb-1">
                  <span
                    className={`px-2 py-0.5 rounded-full text-xs font-medium ${priorityStyles[insight.priority] || priorityStyles.low}`}
                  >
                    {t(`ai.priority.${insight.priority}`)}
                  </span>
                  <span className="font-semibold">{insight.title}</span>
                </div>
                <p className="text-gray-700">{insight.message}</p>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  )
}
