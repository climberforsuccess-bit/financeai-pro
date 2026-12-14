import { useRef, useState } from 'react'
import { useLanguage } from '../context/LanguageContext'
import apiClient from '../services/apiClient'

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

interface ChatMessage {
  role: 'user' | 'assistant'
  content: string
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
  const [messages, setMessages] = useState<ChatMessage[]>([])
  const [input, setInput] = useState('')
  const [sending, setSending] = useState(false)
  const [chatError, setChatError] = useState<string | null>(null)
  const [proRequired, setProRequired] = useState(false)
  const chatEndRef = useRef<HTMLDivElement>(null)

  const suggested = language === 'es'
    ? ['¿Qué deuda pago primero?', '¿Cuánto gasto en suscripciones?', '¿Cuándo salgo de deudas?']
    : ['Which debt should I pay first?', 'How much do I spend on subscriptions?', 'When will I be debt-free?']

  // Chat IA (plan Pro): el servidor responde solo con hechos de tu cuenta.
  const sendChat = async (text: string) => {
    const message = text.trim()
    if (!message || sending) return
    const history = messages.slice(-6)
    setMessages((m) => [...m, { role: 'user', content: message }])
    setInput('')
    setSending(true)
    setChatError(null)
    try {
      const res = await apiClient.post(`/api/ai/chat?lang=${language}`, { message, history })
      setMessages((m) => [...m, { role: 'assistant', content: res.data.reply || '' }])
    } catch (err: any) {
      const data = err?.response?.data
      if (err?.response?.status === 403 && data?.code === 'pro-required') {
        setProRequired(true)
      } else {
        setChatError(
          data?.error ||
            (language === 'es'
              ? 'No se pudo enviar tu pregunta. Inténtalo de nuevo.'
              : 'Your question could not be sent. Try again.'),
        )
      }
    } finally {
      setSending(false)
      setTimeout(() => chatEndRef.current?.scrollIntoView({ behavior: 'smooth' }), 50)
    }
  }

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

        {proRequired ? (
          <div className="border border-amber-400/40 bg-amber-400/10 rounded-lg p-5">
            <p className="font-semibold text-white mb-2">
              {language === 'es' ? 'El chat IA es parte del plan Pro' : 'AI chat is part of the Pro plan'}
            </p>
            <ul className="text-slate-200 text-sm space-y-1 mb-3">
              <li>• {language === 'es' ? 'Chat IA sobre tus datos, 10 consultas al día' : 'AI chat over your data, 10 queries a day'}</li>
              <li>• {language === 'es' ? 'Escáner de recibos: 10 al día (gratis: 2 al día, 20 al mes)' : 'Receipt scanner: 10 a day (free: 2 a day, 20 a month)'}</li>
              <li>• {language === 'es' ? 'Insights IA: 10 al día (gratis: 1 al día)' : 'AI insights: 10 a day (free: 1 a day)'}</li>
            </ul>
            <p className="text-sm text-slate-300">
              {language === 'es'
                ? 'Precio de lanzamiento por anunciar. Mientras tanto, tu plan gratis sigue completo: registro, simulador, escáner e insight diario.'
                : 'Launch pricing to be announced. Meanwhile your free plan stays complete: tracking, simulator, scanner and a daily insight.'}
            </p>
          </div>
        ) : (
          <>
            {messages.length === 0 && (
              <div className="flex flex-wrap gap-2 mb-4">
                {suggested.map((q) => (
                  <button
                    key={q}
                    onClick={() => sendChat(q)}
                    disabled={sending}
                    className="text-sm bg-[#081426] border border-cyan-300/30 text-cyan-200 rounded-full px-3 py-1.5 hover:bg-cyan-300/10 disabled:opacity-50"
                  >
                    {q}
                  </button>
                ))}
              </div>
            )}

            {messages.length > 0 && (
              <div className="space-y-3 mb-4 max-h-96 overflow-y-auto pr-1">
                {messages.map((m, i) => (
                  <div key={i} className={m.role === 'user' ? 'flex justify-end' : 'flex justify-start'}>
                    <p
                      className={
                        m.role === 'user'
                          ? 'max-w-[85%] whitespace-pre-line bg-cyan-300 text-[#081426] rounded-2xl rounded-br-sm px-4 py-2.5 text-sm'
                          : 'max-w-[85%] whitespace-pre-line bg-[#081426] border border-slate-700 text-slate-100 rounded-2xl rounded-bl-sm px-4 py-2.5 text-sm'
                      }
                    >
                      {m.content}
                    </p>
                  </div>
                ))}
                {sending && (
                  <p className="text-sm text-slate-400">{language === 'es' ? 'Pensando…' : 'Thinking…'}</p>
                )}
                <div ref={chatEndRef} />
              </div>
            )}

            {chatError && (
              <p className="mb-4 bg-red-500/10 border border-red-400/40 text-red-200 px-4 py-3 rounded-lg text-sm">
                {chatError}
              </p>
            )}

            <div className="flex gap-2">
              <input
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => { if (e.key === 'Enter') sendChat(input) }}
                disabled={sending}
                placeholder={language === 'es' ? 'Pregunta sobre tus deudas, gastos, metas…' : 'Ask about your debts, spending, goals…'}
                className="flex-1 min-w-0 bg-[#081426] border border-slate-700 rounded-lg px-4 py-2.5 text-white placeholder:text-slate-500 focus:outline-none focus:border-cyan-300/60 disabled:opacity-50"
              />
              <button
                onClick={() => sendChat(input)}
                disabled={sending || !input.trim()}
                className="shrink-0 bg-cyan-300 text-[#081426] font-semibold px-5 py-2.5 rounded-lg hover:bg-cyan-200 disabled:opacity-50"
              >
                {language === 'es' ? 'Enviar' : 'Send'}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  )
}
