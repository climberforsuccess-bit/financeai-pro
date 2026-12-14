import { useState } from 'react'
import { useLanguage } from '../context/LanguageContext'
import apiClient from '../services/apiClient'
import AIChatBox from '../components/AIChatBox'

interface AIInsight {
  title: string
  message: string
  priority: 'high' | 'medium' | 'low'
}

interface FinancialAction {
  id: string
  title: string
  detail: string
  impactMonthly: number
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
  const [actions, setActions] = useState<FinancialAction[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const suggested = language === 'es'
    ? ['¿Qué deuda pago primero?', '¿Cuánto gasto en suscripciones?', '¿Cuándo salgo de deudas?']
    : ['Which debt should I pay first?', 'How much do I spend on subscriptions?', 'When will I be debt-free?']

  // La IA es pago por uso: se llama SOLO cuando el usuario pulsa el botón.
  // El servidor construye el contexto desde Supabase con el usuario autenticado;
  // el cliente ya no envía datos financieros.
  const handleGenerate = async () => {
    setLoading(true)
    setError(null)
    setInsights(null)
    setActions([])
    try {
      const res = await apiClient.post(`/api/ai/dashboard-insights?lang=${language}`, {})
      setInsights(res.data.insights || [])
      setActions(res.data.actions || [])
    } catch (err: any) {
      console.error('AI insights error:', err)
      setError(t('ai.unavailable'))
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="p-8 max-w-6xl mx-auto">
      <h1 className="text-4xl font-bold text-white mb-2">
        {t('ai.title')}
      </h1>
      <p className="text-slate-300 mb-8">{t('ai.subtitle')}</p>

      <div className="bg-[#0e2140] rounded-lg shadow p-6">
        <button
          onClick={handleGenerate}
          disabled={loading}
          className="bg-blue-600 text-white px-6 py-2 rounded-lg hover:bg-blue-700 disabled:bg-gray-400"
        >
          {loading ? t('ai.generating') : t('ai.generate')}
        </button>
        <p className="text-xs text-slate-400 mt-2">{t('ai.note')}</p>

        {error && (
          <p className="mt-4 bg-red-50 border border-red-200 text-red-700 px-4 py-3 rounded-lg">
            {error}
          </p>
        )}

        {!error && !loading && !insights && (
          <p className="mt-4 text-slate-400">{t('ai.noInsights')}</p>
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
                <p className="text-slate-200">{insight.message}</p>
              </li>
            ))}
          </ul>
        )}

        {actions.length > 0 && (
          <div className="mt-8">
            <h2 className="text-xl font-bold text-white mb-3">
              {language === 'es' ? 'Centro de acciones' : 'Action Center'}
            </h2>
            <ul className="space-y-3">
              {actions.map((action) => (
                <li key={action.id} className="border rounded-lg p-4 flex items-start justify-between gap-4">
                  <div>
                    <div className="flex items-center gap-2 mb-1">
                      <span
                        className={`px-2 py-0.5 rounded-full text-xs font-medium ${priorityStyles[action.priority] || priorityStyles.low}`}
                      >
                        {t(`ai.priority.${action.priority}`)}
                      </span>
                      <span className="font-semibold">{action.title}</span>
                    </div>
                    <p className="text-slate-200">{action.detail}</p>
                  </div>
                  {action.impactMonthly > 0 && (
                    <span className="shrink-0 font-bold text-white">
                      ${action.impactMonthly}
                      <span className="text-xs font-normal text-slate-400">/mes</span>
                    </span>
                  )}
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>

      <div className="bg-[#0e2140] rounded-lg shadow p-6 mt-6">
        <h2 className="text-xl font-bold text-white mb-1">
          {language === 'es' ? 'Chat IA' : 'AI Chat'}
          <span className="ml-2 align-middle text-xs font-semibold bg-amber-400/20 text-amber-300 border border-amber-400/40 rounded-full px-2 py-0.5">PRO</span>
        </h2>
        <p className="text-sm text-slate-400 mb-4">
          {language === 'es'
            ? 'Pregunta sobre tus finanzas. Responde solo con los datos de tu cuenta, sin inventar cifras.'
            : 'Ask about your finances. It answers only with your account data, never inventing figures.'}
        </p>

        <AIChatBox suggested={suggested} section="general" />
      </div>
    </div>
  )
}
