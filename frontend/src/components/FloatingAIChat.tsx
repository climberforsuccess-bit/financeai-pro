import { useState } from 'react'
import { useLocation } from 'react-router-dom'
import { MessageSquare, X } from 'lucide-react'
import { useLanguage } from '../context/LanguageContext'
import AIChatBox from './AIChatBox'

// Contexto por sección: qué puede hacer la IA aquí. El título y las
// preguntas sugeridas cambian según la ruta; el chat es el mismo.
const SECTIONS: Record<string, { es: string; en: string; hintEs: string; hintEn: string; qEs: string[]; qEn: string[] }> = {
  '/cards': {
    es: 'IA en Tarjetas', en: 'AI on Cards',
    hintEs: 'Pregunta por tus tarjetas: intereses, saldos, utilización y cuál conviene usar.',
    hintEn: 'Ask about your cards: interest, balances, utilization and which one to use.',
    qEs: ['¿Cuál tarjeta tiene menor interés?', '¿Cuál tiene menos saldo?', '¿Cuál me conviene para una compra?'],
    qEn: ['Which card has the lowest interest?', 'Which has the lowest balance?', 'Which card should I use for a purchase?'],
  },
  '/debts': {
    es: 'IA en Deudas', en: 'AI on Debts',
    hintEs: 'Pregunta por tus deudas: orden de pago, mínimos y tu fecha libre de deuda.',
    hintEn: 'Ask about your debts: payment order, minimums and your debt-free date.',
    qEs: ['¿Qué deuda pago primero?', '¿Cuándo salgo de deudas?', '¿Cuánto pago al mes en mínimos?'],
    qEn: ['Which debt should I pay first?', 'When will I be debt-free?', 'How much do I pay monthly in minimums?'],
  },
  '/dashboard': {
    es: 'IA en tu resumen', en: 'AI on your summary',
    hintEs: 'Pregunta cómo vas este mes y qué conviene pagar primero.',
    hintEn: 'Ask how you are doing this month and what to pay first.',
    qEs: ['¿Cómo voy este mes?', '¿Qué pago primero?'],
    qEn: ['How am I doing this month?', 'What should I pay first?'],
  },
  '/subscriptions': {
    es: 'IA en Suscripciones', en: 'AI on Subscriptions',
    hintEs: 'Pregunta cuánto suman tus suscripciones y cuáles revisar.',
    hintEn: 'Ask how much your subscriptions add up to and which to review.',
    qEs: ['¿Cuánto gasto al mes en suscripciones?', '¿Cuál suscripción debería cancelar?'],
    qEn: ['How much do I spend monthly on subscriptions?', 'Which subscription should I cancel?'],
  },
  '/goals': {
    es: 'IA en Metas', en: 'AI on Goals',
    hintEs: 'Pregunta si vas a tiempo con tus metas y a qué ritmo.',
    hintEn: 'Ask if your goals are on track and at what pace.',
    qEs: ['¿Voy a tiempo con mis metas?'],
    qEn: ['Are my goals on track?'],
  },
  '/transactions': {
    es: 'IA en Transacciones', en: 'AI on Transactions',
    hintEs: 'Pregunta en qué gastas más y cómo va tu flujo.',
    hintEn: 'Ask where you spend the most and how your cash flow looks.',
    qEs: ['¿En qué gasto más?'],
    qEn: ['Where do I spend the most?'],
  },
}

const GENERAL = {
  es: 'Chat IA', en: 'AI Chat',
  hintEs: 'Pregunta sobre tus finanzas. Responde solo con los datos de tu cuenta, sin inventar cifras.',
  hintEn: 'Ask about your finances. It answers only with your account data, never inventing figures.',
  qEs: ['¿Qué deuda pago primero?', '¿Cuánto gasto en suscripciones?', '¿Cuándo salgo de deudas?'],
  qEn: ['Which debt should I pay first?', 'How much do I spend on subscriptions?', 'When will I be debt-free?'],
}

export default function FloatingAIChat({ inDock = false }: { inDock?: boolean }) {
  const [open, setOpen] = useState(false)
  const location = useLocation()
  const { language } = useLanguage()
  const ctx = SECTIONS[location.pathname] || GENERAL
  const section = SECTIONS[location.pathname] ? location.pathname.slice(1) : 'general'

  return (
    <>
      {/* Junto al botón de cámara (bottom-6 right-6), sin taparse.
          Con etiqueta visible: un icono oscuro sin texto no se descubre
          sobre el fondo oscuro, y la cámara (cian brillante) gana. */}
      <button
        data-floating-dock-button
        onClick={() => setOpen(true)}
        aria-label={language === 'es' ? 'Abrir chat IA' : 'Open AI chat'}
        className={`${inDock ? '' : 'fixed bottom-40 right-4 lg:bottom-24 lg:right-6 z-40 '}h-12 px-4 rounded-full touch-none select-none bg-amber-400 hover:bg-amber-300 text-[#081426] shadow-lg flex items-center gap-2 font-bold text-sm transition`}
      >
        <MessageSquare size={20} />
        {language === 'es' ? 'Preguntar IA' : 'Ask AI'}
      </button>

      {open && (
        <div className="fixed inset-0 bg-black/70 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4" onClick={() => setOpen(false)}>
          <div
            className="bg-[#132c4f] w-full sm:max-w-lg rounded-t-2xl sm:rounded-2xl shadow-xl p-5 max-h-[88vh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3 mb-1">
              <h2 className="text-lg font-bold text-white">
                {language === 'es' ? ctx.es : ctx.en}
                <span className="ml-2 align-middle text-xs font-semibold bg-amber-400/20 text-amber-300 border border-amber-400/40 rounded-full px-2 py-0.5">PRO</span>
              </h2>
              <button onClick={() => setOpen(false)} aria-label={language === 'es' ? 'Cerrar' : 'Close'} className="p-1.5 text-slate-300 hover:text-white">
                <X size={20} />
              </button>
            </div>
            <p className="text-sm text-slate-400 mb-4">{language === 'es' ? ctx.hintEs : ctx.hintEn}</p>
            <AIChatBox
              key={section}
              suggested={language === 'es' ? ctx.qEs : ctx.qEn}
              section={section}
              compact
            />
          </div>
        </div>
      )}
    </>
  )
}
