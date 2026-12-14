import { useRef, useState } from 'react'
import { useLanguage } from '../context/LanguageContext'
import apiClient from '../services/apiClient'

interface ChatMessage {
  role: 'user' | 'assistant'
  content: string
}

// Chat IA compartido (Asistente IA y panel flotante contextual).
// El servidor responde solo con hechos de la cuenta; cuota y caché
// son los mismos en ambos sitios porque es el mismo endpoint.
export default function AIChatBox({
  suggested,
  section,
  compact = false,
}: {
  suggested: string[]
  section?: string
  compact?: boolean
}) {
  const { language } = useLanguage()
  const [messages, setMessages] = useState<ChatMessage[]>([])
  const [input, setInput] = useState('')
  const [sending, setSending] = useState(false)
  const [chatError, setChatError] = useState<string | null>(null)
  const [proRequired, setProRequired] = useState(false)
  const chatEndRef = useRef<HTMLDivElement>(null)

  const sendChat = async (text: string) => {
    const message = text.trim()
    if (!message || sending) return
    const history = messages.slice(-6)
    setMessages((m) => [...m, { role: 'user', content: message }])
    setInput('')
    setSending(true)
    setChatError(null)
    try {
      const res = await apiClient.post(`/api/ai/chat?lang=${language}`, { message, history, section })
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

  if (proRequired) {
    return (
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
            ? 'Pro cuesta $7.99/mes o $59/año (fundadores: $4.99/mes de por vida, primeros 100 o hasta el 31 de enero de 2027). El cobro se activa pronto; mientras tanto, tu plan gratis sigue completo.'
            : 'Pro is $7.99/mo or $59/yr (founders: $4.99/mo for life, first 100 or until January 31, 2027). Billing activates soon; meanwhile your free plan stays complete.'}
        </p>
      </div>
    )
  }

  return (
    <>
      {messages.length === 0 && (
        <div className="flex flex-wrap gap-2 mb-4">
          {suggested.map((q) => (
            <button
              key={q}
              onClick={() => sendChat(q)}
              disabled={sending}
              className="text-sm bg-[#081426] border border-cyan-300/30 text-cyan-200 rounded-full px-3 py-1.5 hover:bg-cyan-300/10 disabled:opacity-50 text-left"
            >
              {q}
            </button>
          ))}
        </div>
      )}

      {messages.length > 0 && (
        <div className={`space-y-3 mb-4 overflow-y-auto pr-1 ${compact ? 'max-h-[45vh]' : 'max-h-96'}`}>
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
          placeholder={language === 'es' ? 'Pregunta sobre tus finanzas…' : 'Ask about your finances…'}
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
  )
}
