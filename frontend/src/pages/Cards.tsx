import { useEffect, useState } from 'react'
import { dateKeyInTimezone } from '../lib/timezone'
import { useAuthStore } from '../stores/authStore'
import { useLanguage } from '../context/LanguageContext'
import CardModal from '../components/CardModal'
import apiClient from '../services/apiClient'
import { upcomingDues, cardDueInfo, cardStatementInfo } from '../lib/cardDue'
import AIChatBox from '../components/AIChatBox'
import DebtFreedCelebration from '../components/DebtFreedCelebration'
import { X } from 'lucide-react'

interface Card {
  id: string
  name: string
  bank: string
  balance: number
  limit_amount: number
  apr: number
  color?: string
  last_four?: string
  card_type?: 'credit' | 'debit'
  due_day?: number | null
  minimum_payment?: number
  statement_day?: number | null
  initial_balance?: number | null
}

const CARD_COLORS = {
  blue: '#0066FF',
  purple: '#9D00FF',
  green: '#00D084',
  cyan: '#00D9FF',
  indigo: '#5B4FFF',
  pink: '#FF1B9C',
  teal: '#00C9A7',
  black: '#1A1A1A',
  gold: '#FFC300',
  yellow: '#FFEB3B',
  silver: '#E8E8E8',
  lime: '#00FF41',
}

// Colores que las capas viejas ponían por defecto sin que el usuario
// escogiera: se tratan como "sin color" y se resuelven por banco/nombre.
const UNSET_COLORS = new Set(['#00eeff', '#3b82f6'])

const BANK_COLORS: Array<[string[], string]> = [
  [['amex', 'american express'], '#2E77BC'],
  [['capital one'], '#C0392B'],
  [['dcu', 'digital federal'], '#0E7C5B'],
  [['apple'], '#4A4A52'],
  [["bj's", 'bjs', 'bj '], '#D22630'],
  [['amazon'], '#E07B00'],
  [['veridian'], '#007A33'],
  [['chase'], '#117ACA'],
  [['citi'], '#2557D6'],
  [['discover'], '#F48120'],
  [['wells fargo'], '#B31B34'],
  [['bank of america', 'bofa'], '#8C1D40'],
]

const AUTO_PALETTE = ['#0066FF', '#9D00FF', '#00A86B', '#E91E63', '#FF6D00', '#00838F', '#5B4FFF', '#C2185B', '#2E7D32', '#6A1B9A']

// Color efectivo de la tarjeta: el escogido por el usuario manda; si no
// hay uno escogido, tono del banco conocido o hash estable del nombre.
const resolveCardColor = (card: Card): string => {
  const saved = (card.color || '').trim().toLowerCase()
  if (saved && !UNSET_COLORS.has(saved)) return card.color as string
  const haystack = `${card.bank || ''} ${card.name || ''}`.toLowerCase()
  for (const [keys, color] of BANK_COLORS) {
    if (keys.some((k) => haystack.includes(k))) return color
  }
  let hash = 0
  for (let i = 0; i < haystack.length; i++) hash = (hash * 31 + haystack.charCodeAt(i)) >>> 0
  return AUTO_PALETTE[hash % AUTO_PALETTE.length]
}

// Oscurece un hex multiplicando sus canales (factor < 1), para el
// degradado de la tarjeta manteniendo el texto blanco legible.
const shade = (hex: string, factor: number): string => {
  const m = hex.replace('#', '')
  if (m.length !== 6) return hex
  const ch = (i: number) => Math.max(0, Math.min(255, Math.round(parseInt(m.slice(i, i + 2), 16) * factor)))
  return `rgb(${ch(0)},${ch(2)},${ch(4)})`
}

const getUtilizationColor = (utilization: number) => {
  if (utilization < 30) return '#22C55E'
  if (utilization <= 50) return '#F59E0B'
  return '#FF2D2D'
}

export default function Cards() {
  const { session } = useAuthStore()
  const { t, language } = useLanguage()
  const [cards, setCards] = useState<Card[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [showModal, setShowModal] = useState(false)
  const [editingCard, setEditingCard] = useState<Card | null>(null)
  const [saving, setSaving] = useState(false)
  const [activeTab, setActiveTab] = useState<'all' | 'credit' | 'debit'>('all')
  const [flipped, setFlipped] = useState<Record<string, boolean>>({})
  const [payCard, setPayCard] = useState<Card | null>(null)
  const [celebration, setCelebration] = useState<{ name: string; freed: number; id: string } | null>(null)
  const [payAmount, setPayAmount] = useState('')
  const [paying, setPaying] = useState(false)
  const [aiCard, setAiCard] = useState<Card | null>(null)
  const [purchaseAmount, setPurchaseAmount] = useState('')

  useEffect(() => {
    if (!session?.access_token) return
    loadCards()
  }, [session?.access_token])

  const loadCards = async () => {
    try {
      setError(null)
      const response = await apiClient.get('/api/cards')
      const cardsData = response.data.data || []
      const cardsWithColors = cardsData.map((card: Card) => ({
        ...card,
        card_type: card.card_type || 'credit',
      }))
      setCards(cardsWithColors)
    } catch (err: any) {
      console.error('Cards error:', err)
      setError(err.response?.data?.error || err.message)
    } finally {
      setLoading(false)
    }
  }

  const handleSaveCard = async (cardData: any) => {
    setSaving(true)
    console.log('🔵 Guardando tarjeta con datos:', cardData)
    try {
      if (editingCard?.id) {
        console.log(`🔵 PUT /api/cards/${editingCard.id}`, cardData)
        const response = await apiClient.put(`/api/cards/${editingCard.id}`, cardData)
        console.log('🟢 Respuesta del PUT:', response.data)
      } else {
        console.log('🔵 POST /api/cards', cardData)
        const response = await apiClient.post('/api/cards', cardData)
        console.log('🟢 Respuesta del POST:', response.data)
      }
      await loadCards()
      setEditingCard(null)
      setShowModal(false)
    } catch (err: any) {
      console.error('❌ Save error:', err)
      setError(err.response?.data?.error || err.message)
    } finally {
      setSaving(false)
    }
  }

  const handleDeleteCard = async (id: string) => {
    if (!confirm(t('cards.confirmDelete'))) return
    try {
      await apiClient.delete(`/api/cards/${id}`)
      await loadCards()
    } catch (err: any) {
      console.error('Delete error:', err)
      setError(err.response?.data?.error || err.message)
    }
  }

  const handleEditCard = (card: Card) => {
    // El formulario muestra el color efectivo (escogido o automático),
    // para que guardar sin tocar el color no lo pise con un defecto.
    setEditingCard({ ...card, color: resolveCardColor(card) })
    setShowModal(true)
  }

  const handleAddCard = () => {
    setEditingCard(null)
    setShowModal(true)
  }

  const handlePayCard = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!payCard) return
    const amount = parseFloat(payAmount)
    if (!amount || amount <= 0) { setError(language === 'es' ? 'Escribe un monto de pago válido.' : 'Enter a valid payment amount.'); return }
    if (amount > (Number(payCard.balance) || 0)) { setError(language === 'es' ? 'El pago no puede ser mayor que el saldo actual.' : 'The payment cannot be greater than the current balance.'); return }
    setPaying(true); setError(null)
    try {
      await apiClient.post('/api/transactions', {
        amount, category: 'debt',
        description: language === 'es' ? `Pago ${payCard.name}` : `Payment ${payCard.name}`,
        date: dateKeyInTimezone(), type: 'expense',
        payment_method: 'card_payment', card_id: payCard.id,
      })
      const paidOff = amount >= (Number(payCard.balance) || 0) - 0.01
      const freedInfo = paidOff ? { name: payCard.name, freed: Number(payCard.minimum_payment) || 0, id: payCard.id } : null
      setPayCard(null); setPayAmount(''); await loadCards()
      if (freedInfo) setCelebration(freedInfo)
    } catch (err: any) { setError(err.response?.data?.error || err.message || 'Error') }
    finally { setPaying(false) }
  }

  const filteredCards = cards.filter((card) => {
    if (activeTab === 'all') return true
    return card.card_type === activeTab
  })

  if (loading)
    return (
      <div className="p-8 text-center text-slate-500">
        {t('cards.loading')}
      </div>
    )

  return (
    <div className="min-h-screen bg-gray-900 text-white p-8">
      <div className="max-w-6xl mx-auto">
        <div className="flex justify-between items-center mb-8">
          <div>
            <h1 className="text-3xl font-bold mb-2">💳 {t('cards.title')}</h1>
            <p className="text-slate-500 text-sm">
              {t('cards.subtitle')}
            </p>
          </div>
          <div className="flex gap-4">
            <button
              onClick={handleAddCard}
              className="bg-cyan-300 hover:bg-cyan-200 text-[#081426] px-6 py-2 rounded-lg font-medium transition"
            >
              + {t('cards.addCard')}
            </button>
          </div>
        </div>

        {error && (
          <div className="bg-red-900/50 border border-red-500 rounded-lg p-4 mb-6 text-red-200 text-sm">
            {error}
          </div>
        )}

        {showModal && (
          <CardModal
            onClose={() => setShowModal(false)}
            onSave={handleSaveCard}
            isLoading={saving}
            initialData={editingCard}
            availableColors={CARD_COLORS}
          />
        )}

        {/* Engine 2: resumen determinista de crédito */}
        {(() => {
          const credit = cards.filter((c) => (c.card_type || 'credit') === 'credit')
          if (credit.length === 0) return null
          const totalBalance = credit.reduce((sum, c) => sum + (Number(c.balance) || 0), 0)
          const totalLimit = credit.reduce((sum, c) => sum + (Number(c.limit_amount) || 0), 0)
          const totalUtil = totalLimit > 0 ? (totalBalance / totalLimit) * 100 : 0
          const monthlyInterest = credit.reduce((sum, c) => sum + ((Number(c.balance) || 0) * (Number(c.apr) || 0)) / 1200, 0)
          const alerts = credit
            .map((c) => ({ card: c, util: c.limit_amount > 0 ? (c.balance / c.limit_amount) * 100 : 0 }))
            .filter((a) => a.util > 30)
            .sort((a, b) => b.util - a.util)
          return (
            <div className="bg-[#132c4f] rounded-lg shadow p-6 mb-8">
              <h2 className="text-xl font-bold mb-4 text-white">
                {language === 'es' ? 'Resumen de crédito' : 'Credit summary'}
              </h2>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-4">
                <div>
                  <p className="text-slate-300 text-sm">{language === 'es' ? 'Utilización total' : 'Total utilization'}</p>
                  <p className={`text-3xl font-bold ${totalUtil > 50 ? 'text-red-400' : totalUtil >= 30 ? 'text-amber-400' : 'text-green-400'}`}>
                    {totalUtil.toFixed(1)}%
                  </p>
                  <p className="text-slate-400 text-xs mt-1">${totalBalance.toFixed(2)} / ${totalLimit.toFixed(2)}</p>
                </div>
                <div>
                  <p className="text-slate-300 text-sm">{language === 'es' ? 'Interés estimado mensual' : 'Estimated monthly interest'}</p>
                  <p className="text-3xl font-bold text-orange-400">${monthlyInterest.toFixed(2)}</p>
                  <p className="text-slate-400 text-xs mt-1">
                    {language === 'es' ? 'Suma de saldo × APR ÷ 1200 por tarjeta' : 'Sum of balance × APR ÷ 1200 per card'}
                  </p>
                </div>
                <div>
                  <p className="text-slate-300 text-sm">{language === 'es' ? 'Tarjetas de crédito' : 'Credit cards'}</p>
                  <p className="text-3xl font-bold text-white">{credit.length}</p>
                </div>
              </div>
              {alerts.length > 0 && (
                <div className="space-y-2">
                  {alerts.map(({ card, util }) => (
                    <div key={card.id} className={`rounded-lg px-4 py-3 text-sm border ${util > 50 ? 'bg-red-500/15 border-red-400/40 text-red-200' : 'bg-amber-500/15 border-amber-400/40 text-amber-200'}`}>
                      {util > 50
                        ? (language === 'es'
                          ? `⚠️ ${card.name} está al ${util.toFixed(0)}% de su límite. Bajarla del 50% protege tu crédito y tu bolsillo.`
                          : `⚠️ ${card.name} is at ${util.toFixed(0)}% of its limit. Getting it below 50% protects your credit and your wallet.`)
                        : (language === 'es'
                          ? `${card.name} está al ${util.toFixed(0)}% de su límite. Por encima del 30% empieza a pesar en tu crédito.`
                          : `${card.name} is at ${util.toFixed(0)}% of its limit. Above 30% it starts hurting your credit.`)}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )
        })()}


        {/* Calendario de vencimientos */}
        {(() => {
          const dues = upcomingDues(cards)
          const creditWithBalance = cards.filter((c) => (c.card_type || 'credit') === 'credit' && Number(c.balance) > 0)
          if (creditWithBalance.length === 0) return null
          return (
            <div className="bg-[#132c4f] rounded-lg shadow p-6 mb-8">
              <h2 className="text-xl font-bold mb-4 text-white">
                {language === 'es' ? 'Próximos vencimientos' : 'Upcoming due dates'}
              </h2>
              {dues.length === 0 ? (
                <p className="text-slate-300 text-sm">
                  {language === 'es'
                    ? 'Ninguna tarjeta tiene día de vencimiento todavía. Edita una tarjeta y añádelo para verla aquí y recibir aviso 3 días antes.'
                    : 'No card has a due day yet. Edit a card and add it to see it here and get an alert 3 days before.'}
                </p>
              ) : (
                <div className="space-y-2">
                  {dues.map(({ card, due, statement }) => {
                    const urgent = due.overdue || due.daysLeft <= 3
                    const soon = !urgent && due.daysLeft <= 7
                    const fecha = due.date.toLocaleDateString(language === 'es' ? 'es-US' : 'en-US', { weekday: 'long', day: 'numeric', month: 'long' })
                    const falta = due.overdue
                      ? (language === 'es' ? `venció hace ${Math.abs(due.daysLeft)} día(s)` : `overdue by ${Math.abs(due.daysLeft)} day(s)`)
                      : due.daysLeft === 0
                        ? (language === 'es' ? 'vence hoy' : 'due today')
                        : (language === 'es' ? `en ${due.daysLeft} día(s)` : `in ${due.daysLeft} day(s)`)
                    const cortePronto = statement && statement.daysLeft <= 7
                    const fechaCorte = statement?.date.toLocaleDateString(language === 'es' ? 'es-US' : 'en-US', { weekday: 'long', day: 'numeric', month: 'long' })
                    return (
                      <div key={card.id} className={`rounded-lg px-4 py-3 text-sm border ${urgent ? 'bg-red-500/15 border-red-400/40 text-red-200' : soon ? 'bg-amber-500/15 border-amber-400/40 text-amber-200' : 'bg-white/5 border-white/10 text-slate-200'}`}>
                        <div className="flex flex-wrap justify-between gap-2">
                          <span><b>{card.name}</b> · {fecha} · {falta}</span>
                          <span>
                            {language === 'es' ? 'Mínimo' : 'Minimum'} <b>${(Number(card.minimum_payment) || 0).toFixed(2)}</b>
                            {' · '}{language === 'es' ? 'Saldo' : 'Balance'} <b>${(Number(card.balance) || 0).toFixed(2)}</b>
                          </span>
                        </div>
                        {cortePronto && (
                          <p className="text-xs opacity-80 mt-1">
                            {language === 'es'
                              ? `Corte${statement.estimated ? ' estimado' : ''}: ${fechaCorte} (${statement.daysLeft === 0 ? 'hoy' : `en ${statement.daysLeft} día(s)`}) — paga antes para que reporten menos saldo.`
                              : `Statement closing${statement.estimated ? ' (estimated)' : ''}: ${fechaCorte} (${statement.daysLeft === 0 ? 'today' : `in ${statement.daysLeft} day(s)`}) — pay before it so a lower balance gets reported.`}
                          </p>
                        )}
                      </div>
                    )
                  })}
                </div>
              )}
            </div>
          )
        })()}


        {/* ¿Cuánto me cuesta esta compra? — calculadora determinista, sin IA */}
        {(() => {
          const es = language === 'es'
          const amount = parseFloat(purchaseAmount)
          const credit = cards.filter((c) => (c.card_type || 'credit') === 'credit' && Number(c.limit_amount) > 0)
          const evaluated = credit.map((c) => {
            const bal = Number(c.balance) || 0
            const lim = Number(c.limit_amount) || 0
            const apr = Number(c.apr) || 0
            return { card: c, bal, lim, apr, available: lim - bal,
              utilBefore: lim > 0 ? (bal / lim) * 100 : 0,
              utilAfter: lim > 0 && amount > 0 ? ((bal + amount) / lim) * 100 : 0 }
          })
          const eligible = amount > 0 ? evaluated.filter((e) => e.available >= amount) : []
          const under30 = eligible.filter((e) => e.utilAfter <= 30).sort((a, b) => a.apr - b.apr || a.utilAfter - b.utilAfter)
          const rest = eligible.filter((e) => e.utilAfter > 30).sort((a, b) => a.apr - b.apr || a.utilAfter - b.utilAfter)
          const ranked = [...under30, ...rest]
          const best = ranked[0]
          const fmtD = (d: Date) => d.toLocaleDateString(es ? 'es-US' : 'en-US', { day: 'numeric', month: 'long' })
          const bestStatement = best ? cardStatementInfo(best.card) : null
          const bestDue = best?.card.due_day ? cardDueInfo(Number(best.card.due_day)) : null
          return (
            <div className="bg-[#132c4f] rounded-lg shadow p-6 mb-8">
              <h2 className="text-xl font-bold mb-1 text-white">{es ? '¿Cuánto me cuesta esta compra?' : 'What will this purchase cost me?'}</h2>
              <p className="text-slate-400 text-sm mb-4">{es ? 'Escribe el monto y te decimos qué tarjeta duele menos: menor APR sin pasar del 30% de uso. Sin IA, sin gastar cuota.' : 'Enter the amount and we tell you which card hurts least: lowest APR without going over 30% usage. No AI, no quota spent.'}</p>
              <div className="flex items-center gap-2 max-w-xs">
                <span className="text-slate-300 font-bold">$</span>
                <input type="number" step="0.01" min="0" inputMode="decimal" value={purchaseAmount}
                  onChange={(e) => setPurchaseAmount(e.target.value)}
                  placeholder={es ? 'Monto de la compra' : 'Purchase amount'}
                  aria-label={es ? 'Monto de la compra' : 'Purchase amount'}
                  className="w-full bg-[#081426] border border-white/15 rounded-lg px-3 py-2 text-white" />
              </div>
              {credit.length === 0 && (
                <p className="text-slate-300 text-sm mt-4">{es ? 'Todavía no tienes tarjetas de crédito registradas. Añade una y aquí verás cuál te conviene para cada compra.' : 'You have no credit cards registered yet. Add one and here you will see which one suits each purchase.'}</p>
              )}
              {credit.length > 0 && amount > 0 && !best && (
                <p className="text-amber-200 text-sm mt-4">{es ? `Ninguna de tus tarjetas tiene $${amount.toFixed(2)} de disponible. La de más espacio tiene $${Math.max(0, ...evaluated.map((e) => e.available)).toFixed(2)}.` : `None of your cards has $${amount.toFixed(2)} available. The one with the most room has $${Math.max(0, ...evaluated.map((e) => e.available)).toFixed(2)}.`}</p>
              )}
              {best && (
                <div className="mt-4">
                  <div className="rounded-lg px-4 py-3 border bg-green-500/10 border-green-400/40 text-slate-100 text-sm">
                    <p className="font-bold text-green-300">{es ? `Usa ${best.card.name}` : `Use ${best.card.name}`} · APR {best.apr.toFixed(2)}%</p>
                    <p className="mt-1">{es ? 'Utilización' : 'Usage'}: {best.utilBefore.toFixed(0)}% → <b style={{ color: getUtilizationColor(best.utilAfter) }}>{best.utilAfter.toFixed(0)}%</b>
                      {best.utilAfter > 30 && <span className="text-amber-300"> — {es ? 'ojo: ninguna opción queda bajo el 30%; esta es la de menor interés.' : 'heads up: no option stays under 30%; this is the lowest-interest one.'}</span>}</p>
                    <p className="mt-1">{es ? `Si no la saldas en el ciclo, esta compra te costaría unos $${(amount * best.apr / 1200).toFixed(2)} de interés al mes.` : `If you don't pay it off within the cycle, this purchase would cost you about $${(amount * best.apr / 1200).toFixed(2)} in interest per month.`}</p>
                    {(bestStatement || bestDue) && (
                      <p className="mt-1 text-slate-300">
                        {bestStatement && <>{es ? 'Corte' : 'Statement closing'}{bestStatement.estimated ? (es ? ' estimado' : ' (estimated)') : ''}: <b className="text-white">{fmtD(bestStatement.date)}</b>{bestDue ? ' · ' : ''}</>}
                        {bestDue && <>{es ? 'Vencimiento' : 'Due date'}: <b className="text-white">{fmtD(bestDue.date)}</b></>}
                        {' — '}{best.bal > 0
                          ? (es ? 'ojo: esta tarjeta ya lleva saldo, así que normalmente no hay período de gracia y el interés corre desde la compra.' : 'heads up: this card already carries a balance, so there is usually no grace period and interest runs from the purchase.')
                          : (es ? 'págala completa antes del vencimiento y no te cuesta interés.' : 'pay it in full before the due date and it costs you no interest.')}
                      </p>
                    )}
                  </div>
                  {ranked.length > 1 && (
                    <div className="mt-3 space-y-1 text-sm text-slate-300">
                      <p className="text-xs uppercase font-bold text-slate-500">{es ? 'Otras opciones' : 'Other options'}</p>
                      {ranked.slice(1).map((e) => (
                        <p key={e.card.id} className="flex flex-wrap justify-between gap-2 rounded-lg bg-white/5 border border-white/10 px-4 py-2">
                          <span>{e.card.name}</span>
                          <span>APR {e.apr.toFixed(2)}% · {es ? 'quedaría al' : 'would be at'} <b style={{ color: getUtilizationColor(e.utilAfter) }}>{e.utilAfter.toFixed(0)}%</b> · ${(amount * e.apr / 1200).toFixed(2)}{es ? '/mes si no saldas' : '/mo if not paid off'}</span>
                        </p>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          )
        })()}

        <div className="flex gap-6 mb-8 border-b border-gray-700">
          {(['all', 'credit', 'debit'] as const).map((tab) => (
            <button
              key={tab}
              onClick={() => setActiveTab(tab)}
              className={`px-4 py-3 font-medium text-sm transition ${
                activeTab === tab
                  ? 'text-blue-400 border-b-2 border-blue-400'
                  : 'text-slate-500 hover:text-gray-300'
              }`}
            >
              {tab === 'all' && 'All Cards'}
              {tab === 'credit' && 'Credit'}
              {tab === 'debit' && 'Debit'}
            </button>
          ))}
        </div>

        {filteredCards.length > 0 ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {filteredCards.map((card) => {
              const isCredit = (card.card_type || 'credit') === 'credit'
              const balance = Number(card.balance) || 0
              const limit = Number(card.limit_amount) || 0
              const apr = Number(card.apr) || 0
              const utilization = isCredit && limit > 0 ? Math.min((balance / limit) * 100, 100) : 0
              const utilizationColor = getUtilizationColor(utilization)
              const isFlipped = !!flipped[card.id]
              const due = card.due_day ? cardDueInfo(Number(card.due_day)) : null
              const statement = cardStatementInfo(card)
              const fmt = (d: Date) => d.toLocaleDateString(language === 'es' ? 'es-US' : 'en-US', { day: 'numeric', month: 'long' })
              const urgentLine = (() => {
                if (due?.overdue) return language === 'es' ? `⚠️ Venció hace ${Math.abs(due.daysLeft)} día(s) · mínimo $${(Number(card.minimum_payment) || 0).toFixed(2)}` : `⚠️ Overdue by ${Math.abs(due.daysLeft)} day(s) · minimum $${(Number(card.minimum_payment) || 0).toFixed(2)}`
                if (statement && (!due || statement.daysLeft < due.daysLeft)) return language === 'es' ? `Corte${statement.estimated ? ' estimado' : ''} en ${statement.daysLeft} día(s) · ${fmt(statement.date)}` : `Statement closing${statement.estimated ? ' (estimated)' : ''} in ${statement.daysLeft} day(s) · ${fmt(statement.date)}`
                if (due) return language === 'es' ? `Vence en ${due.daysLeft} día(s) · mínimo $${(Number(card.minimum_payment) || 0).toFixed(2)}` : `Due in ${due.daysLeft} day(s) · minimum $${(Number(card.minimum_payment) || 0).toFixed(2)}`
                return `APR ${apr.toFixed(2)}%`
              })()
              const cardColor = resolveCardColor(card)
              const toggle = () => setFlipped((f) => ({ ...f, [card.id]: !f[card.id] }))
              const face = "absolute inset-0 rounded-2xl p-6 flex flex-col justify-between shadow-lg overflow-hidden [backface-visibility:hidden]"
              return (
                <div key={card.id} className="h-80 [perspective:1200px]">
                  <div
                    role="button" tabIndex={0}
                    aria-label={language === 'es' ? `Tarjeta ${card.name}. Toca para ${isFlipped ? 'ver el frente' : 'ver el detalle'}` : `Card ${card.name}. Tap to ${isFlipped ? 'see the front' : 'see details'}`}
                    aria-pressed={isFlipped}
                    onClick={toggle}
                    onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggle() } }}
                    className="relative w-full h-full cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-cyan-300 rounded-2xl transition-transform duration-700 [transform-style:preserve-3d]"
                    style={{ transform: isFlipped ? 'rotateY(180deg)' : 'rotateY(0deg)' }}
                  >
                    {/* FRENTE */}
                    <div className={face} style={{ background: `linear-gradient(135deg,${shade(cardColor, 0.22)} 0%,${shade(cardColor, 0.45)} 55%,${shade(cardColor, 0.68)} 100%)` }}>
                      <div className="absolute -right-10 -top-10 w-44 h-44 rounded-full bg-white/10" />
                      <div className="absolute -left-16 -bottom-20 w-52 h-52 rounded-full bg-white/5" />
                      <div className="relative flex justify-between items-start">
                        <div>
                          <p className="text-xs uppercase font-bold tracking-widest text-white/75">{card.bank}</p>
                          <p className="text-xl font-bold text-white mt-1">{card.name}</p>
                          {card.last_four && <p className="text-sm tracking-[0.3em] text-slate-300 mt-1">•••• {card.last_four}</p>}
                        </div>
                        <span className="text-[11px] font-bold uppercase tracking-wide bg-white/15 text-white border border-white/30 rounded-full px-2 py-1">
                          {isCredit ? (language === 'es' ? 'Crédito' : 'Credit') : (language === 'es' ? 'Débito' : 'Debit')}
                        </span>
                      </div>
                      <div className="relative flex items-end justify-between gap-4">
                        <div>
                          <p className="text-xs uppercase font-bold text-slate-400">{language === 'es' ? 'Saldo' : 'Balance'}</p>
                          <p className="text-4xl font-bold text-white">${balance.toFixed(2)}</p>
                          <p className="text-sm text-amber-300 font-semibold mt-2">{urgentLine}</p>
                          <p className="text-[11px] text-slate-500 mt-2">{language === 'es' ? 'Toca para ver el detalle ↻' : 'Tap to see details ↻'}</p>
                        </div>
                        {isCredit && (
                          <div className="relative w-24 h-24 shrink-0">
                            <svg className="w-full h-full -rotate-90" viewBox="0 0 100 100">
                              <circle cx="50" cy="50" r="40" fill="none" stroke="#ffffff" strokeWidth="6" opacity="0.15" />
                              <circle cx="50" cy="50" r="40" fill="none" stroke={utilizationColor} strokeWidth="6"
                                strokeDasharray={`${2 * Math.PI * 40}`}
                                strokeDashoffset={`${2 * Math.PI * 40 * (1 - utilization / 100)}`}
                                strokeLinecap="round" style={{ transition: 'stroke-dashoffset 0.3s ease' }} />
                            </svg>
                            <div className="absolute inset-0 flex flex-col items-center justify-center">
                              <span className="text-lg font-bold" style={{ color: utilizationColor }}>{utilization.toFixed(0)}%</span>
                              <span className="text-[9px] uppercase text-slate-400">{language === 'es' ? 'uso' : 'used'}</span>
                            </div>
                          </div>
                        )}
                      </div>
                    </div>
                    {/* REVERSO */}
                    <div className={`${face} [transform:rotateY(180deg)]`} style={{ background: `linear-gradient(135deg,${shade(cardColor, 0.42)} 0%,${shade(cardColor, 0.2)} 100%)` }}>
                      <div className="relative">
                        <p className="text-xs uppercase font-bold tracking-widest text-white/75">{card.name}</p>
                        <div className="grid grid-cols-2 gap-x-4 gap-y-3 mt-4 text-sm">
                          <div><p className="text-[11px] uppercase text-slate-400">APR</p><p className="font-bold text-white">{apr.toFixed(2)}%</p></div>
                          <div><p className="text-[11px] uppercase text-slate-400">{language === 'es' ? 'Interés est./mes' : 'Est. interest/mo'}</p><p className="font-bold text-orange-300">${(balance * apr / 1200).toFixed(2)}</p></div>
                          <div><p className="text-[11px] uppercase text-slate-400">{language === 'es' ? 'Límite' : 'Limit'}</p><p className="font-bold text-white">${limit.toFixed(2)}</p></div>
                          <div><p className="text-[11px] uppercase text-slate-400">{language === 'es' ? 'Disponible' : 'Available'}</p><p className="font-bold text-green-300">${Math.max(0, limit - balance).toFixed(2)}</p></div>
                        </div>
                        <div className="mt-4 space-y-1.5 text-xs text-slate-300">
                          {statement && <p><b className="text-white">{language === 'es' ? 'Corte' : 'Statement closing'}{statement.estimated ? (language === 'es' ? ' estimado' : ' (estimated)') : ''}: {fmt(statement.date)}</b> — {language === 'es' ? 'paga antes para que reporten menos saldo' : 'pay before it so a lower balance gets reported'}</p>}
                          {due && <p><b className="text-white">{language === 'es' ? 'Vencimiento' : 'Due date'}: {fmt(due.date)}</b> — {language === 'es' ? 'paga antes para evitar el cargo por pago tarde' : 'pay before it to avoid the late fee'}</p>}
                          {!due && isCredit && <p className="text-slate-400">{language === 'es' ? 'Sin día de vencimiento: edita la tarjeta y añádelo para ver corte, vencimiento y avisos.' : 'No due day yet: edit the card and add it to see closing, due date and alerts.'}</p>}
                        </div>
                      </div>

                        {isCredit && (() => {
                          const initial = card.initial_balance
                          if (initial === null || initial === undefined) {
                            return <p className="mt-3 text-xs text-slate-400">{language === 'es' ? 'Progreso desde hoy: tu saldo actual queda como punto de partida.' : 'Progress from today: your current balance becomes the starting point.'}</p>
                          }
                          const init = Number(initial) || 0
                          const diff = init - balance
                          const pct = init > 0 ? (diff / init) * 100 : 0
                          const barPct = Math.max(0, Math.min(100, pct))
                          return (
                            <div className="mt-3">
                              <p className="text-xs text-slate-300">
                                {diff > 0
                                  ? (language === 'es' ? <>🎉 <b className="text-green-300">Bajó ${diff.toFixed(2)}</b> desde ${init.toFixed(2)} ({pct.toFixed(0)}%)</> : <>🎉 <b className="text-green-300">Down ${diff.toFixed(2)}</b> from ${init.toFixed(2)} ({pct.toFixed(0)}%)</>)
                                  : diff < 0
                                    ? (language === 'es' ? <><b className="text-red-300">Subió ${Math.abs(diff).toFixed(2)}</b> desde ${init.toFixed(2)}. Sin maquillar: a bajarlo.</> : <><b className="text-red-300">Up ${Math.abs(diff).toFixed(2)}</b> from ${init.toFixed(2)}. No sugarcoating: time to bring it down.</>)
                                    : (language === 'es' ? <>Sin cambio desde ${init.toFixed(2)}.</> : <>No change from ${init.toFixed(2)}.</>)}
                              </p>
                              <div className="mt-1.5 h-2 rounded-full bg-white/15 overflow-hidden" role="progressbar" aria-valuenow={Math.round(barPct)} aria-valuemin={0} aria-valuemax={100} aria-label={language === 'es' ? 'Progreso de pago' : 'Payoff progress'}>
                                <div className={`h-full rounded-full ${diff >= 0 ? 'bg-green-400' : 'bg-red-400'}`} style={{ width: `${diff >= 0 ? barPct : Math.min(100, Math.abs(pct))}%`, transition: 'width 0.4s ease' }} />
                              </div>
                            </div>
                          )
                        })()}
                      <div className="relative grid grid-cols-2 gap-2" onClick={(e) => e.stopPropagation()} onKeyDown={(e) => e.stopPropagation()}>
                        {isCredit && balance > 0 && (
                          <button onClick={() => { setPayCard(card); setPayAmount(String(Number(card.minimum_payment) || '')) }} className="bg-cyan-300 hover:bg-cyan-200 text-[#081426] px-3 py-2 rounded-lg text-sm font-bold transition">
                            {language === 'es' ? 'Registrar pago' : 'Record payment'}
                          </button>
                        )}
                        <button onClick={() => setAiCard(card)} className="bg-amber-400 hover:bg-amber-300 text-[#081426] px-3 py-2 rounded-lg text-sm font-bold transition">
                          {language === 'es' ? 'Preguntar IA' : 'Ask AI'}
                        </button>
                        <button onClick={() => handleEditCard(card)} className="bg-white/10 hover:bg-white/20 text-white px-3 py-2 rounded-lg text-sm font-medium transition">
                          {language === 'es' ? 'Editar' : 'Edit'}
                        </button>
                        <button onClick={() => handleDeleteCard(card.id)} className="bg-red-600/70 hover:bg-red-600 text-white px-3 py-2 rounded-lg text-sm font-medium transition">
                          {language === 'es' ? 'Eliminar' : 'Delete'}
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              )
            })}
          </div>
        ) : (
          <div className="text-center py-16 text-slate-500">
            <p className="text-lg">{t('cards.noCards')}</p>
            <button
              onClick={handleAddCard}
              className="mt-6 bg-cyan-300 hover:bg-cyan-200 text-[#081426] px-6 py-2 rounded-lg font-medium transition"
            >
              + {t('cards.addCard')}
            </button>
          </div>
        )}

        {payCard && (
          <div className="fixed inset-0 bg-black/70 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4" onClick={() => setPayCard(null)}>
            <form onSubmit={handlePayCard} onClick={(e) => e.stopPropagation()} className="bg-[#132c4f] w-full sm:max-w-md rounded-t-2xl sm:rounded-2xl p-6 shadow-xl">
              <h2 className="text-lg font-bold text-white mb-1">{language === 'es' ? `Registrar pago — ${payCard.name}` : `Record payment — ${payCard.name}`}</h2>
              <p className="text-sm text-slate-400 mb-4">{language === 'es' ? 'Saldo actual' : 'Current balance'}: ${(Number(payCard.balance) || 0).toFixed(2)}</p>
              <label className="block text-sm text-slate-300 mb-1">{language === 'es' ? 'Monto del pago' : 'Payment amount'}</label>
              <input type="number" step="0.01" min="0" autoFocus value={payAmount} onChange={(e) => setPayAmount(e.target.value)} className="w-full bg-[#081426] border border-white/15 rounded-lg px-3 py-2 text-white mb-4" />
              <div className="flex gap-2">
                <button type="submit" disabled={paying} className="flex-1 bg-cyan-300 hover:bg-cyan-200 text-[#081426] px-4 py-2 rounded-lg font-bold transition disabled:opacity-50">{paying ? (language === 'es' ? 'Guardando…' : 'Saving…') : (language === 'es' ? 'Guardar pago' : 'Save payment')}</button>
                <button type="button" onClick={() => setPayCard(null)} className="flex-1 bg-white/10 hover:bg-white/20 text-white px-4 py-2 rounded-lg font-medium transition">{language === 'es' ? 'Cancelar' : 'Cancel'}</button>
              </div>
            </form>
          </div>
        )}

        {celebration && (
          <DebtFreedCelebration es={language === 'es'} name={celebration.name} freedMonthly={celebration.freed}
            excludeId={celebration.id} onClose={() => setCelebration(null)} />
        )}

        {aiCard && (
          <div className="fixed inset-0 bg-black/70 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4" onClick={() => setAiCard(null)}>
            <div onClick={(e) => e.stopPropagation()} className="bg-[#132c4f] w-full sm:max-w-lg rounded-t-2xl sm:rounded-2xl shadow-xl p-5 max-h-[88vh] overflow-y-auto">
              <div className="flex items-start justify-between gap-3 mb-1">
                <h2 className="text-lg font-bold text-white">{language === 'es' ? `IA sobre ${aiCard.name}` : `AI about ${aiCard.name}`}</h2>
                <button onClick={() => setAiCard(null)} aria-label={language === 'es' ? 'Cerrar' : 'Close'} className="p-1.5 text-slate-300 hover:text-white"><X size={20} /></button>
              </div>
              <p className="text-sm text-slate-400 mb-4">{language === 'es' ? 'Responde con los datos reales de tu cuenta, sin inventar cifras.' : 'Answers with your real account data, never inventing figures.'}</p>
              <AIChatBox key={aiCard.id} section="cards" compact suggested={language === 'es'
                ? [`¿Cuánto interés me cuesta ${aiCard.name} al mes?`, `¿Me conviene usar ${aiCard.name} para una compra?`, '¿Cuál tarjeta tiene menor interés?']
                : [`How much interest does ${aiCard.name} cost me monthly?`, `Should I use ${aiCard.name} for a purchase?`, 'Which card has the lowest interest?']} />
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
