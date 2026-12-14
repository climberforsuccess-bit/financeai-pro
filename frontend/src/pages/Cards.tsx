import { useEffect, useState } from 'react'
import { useAuthStore } from '../stores/authStore'
import { useLanguage } from '../context/LanguageContext'
import CardModal from '../components/CardModal'
import apiClient from '../services/apiClient'
import { upcomingDues, cardDueInfo, cardStatementInfo } from '../lib/cardDue'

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

const colorList = Object.values(CARD_COLORS)

const getTextColor = (hexColor: string): string => {
  const hex = hexColor.replace('#', '')
  const r = parseInt(hex.substring(0, 2), 16)
  const g = parseInt(hex.substring(2, 4), 16)
  const b = parseInt(hex.substring(4, 6), 16)
  
  const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255
  return luminance > 0.5 ? '#000000' : '#FFFFFF'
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

  useEffect(() => {
    if (!session?.access_token) return
    loadCards()
  }, [session?.access_token])

  const loadCards = async () => {
    try {
      setError(null)
      const response = await apiClient.get('/api/cards')
      const cardsData = response.data.data || []
      const cardsWithColors = cardsData.map((card: Card, idx: number) => ({
        ...card,
        color: card.color || colorList[idx % colorList.length],
        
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
    setEditingCard(card)
    setShowModal(true)
  }

  const handleAddCard = () => {
    setEditingCard(null)
    setShowModal(true)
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
            <div className="bg-[#0e2140] rounded-lg shadow p-6 mb-8">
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
            <div className="bg-[#0e2140] rounded-lg shadow p-6 mb-8">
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
              const isCredit = card.card_type === 'credit'
              const utilization = isCredit ? Math.min((card.balance / card.limit_amount) * 100, 100) : 0
              const utilizationColor = getUtilizationColor(utilization)
              const textColor = getTextColor(card.color || '#3B82F6')
              
              return (
                <div
                  key={card.id}
                  className={`rounded-2xl p-6 flex flex-col justify-between shadow-lg transition hover:shadow-xl relative overflow-hidden group ${
                    isCredit ? 'min-h-72' : 'h-56'
                  }`}
                  style={{ backgroundColor: card.color }}
                >
                  <div className="absolute inset-0 opacity-10 bg-gradient-to-br from-white to-black" />

                  <div className="relative z-10" style={{ color: textColor }}>
                    <div className="flex justify-between items-start mb-4">
                      <div>
                        <p className="text-xs opacity-75 uppercase font-bold tracking-wide">
                          {card.bank}
                        </p>
                        <p className="text-xs opacity-60 mt-1">
                          {isCredit ? 'Credit' : 'Debit'} Card
                        </p>
                      </div>
                    </div>

                    <p className="text-2xl font-bold mb-1">{card.name}</p>
                    <p className="text-lg font-light tracking-widest opacity-90">
                      •••• {card.last_four}
                    </p>
                  </div>

                  {isCredit ? (
                    <>
                      <div className="relative z-10 grid grid-cols-3 gap-2 text-sm mb-6" style={{ color: textColor }}>
                        <div className="flex flex-col">
                          <p className="text-xs opacity-75 uppercase font-bold">Balance</p>
                          <p className="font-semibold">${card.balance?.toFixed(0) || '0'}</p>
                        </div>
                        <div className="flex flex-col">
                          <p className="text-xs opacity-75 uppercase font-bold">Limit</p>
                          <p className="font-semibold">${card.limit_amount?.toFixed(0) || '0'}</p>
                        </div>
                        <div className="flex flex-col">
                          <p className="text-xs opacity-75 uppercase font-bold">APR</p>
                          <p className="font-semibold">{card.apr?.toFixed(2) || '0'}%</p>
                        </div>
                      </div>

                      <div className="relative z-10 flex flex-col items-center justify-center">
                        <div className="relative w-24 h-24">
                          <svg
                            className="w-full h-full transform -rotate-90"
                            viewBox="0 0 100 100"
                          >
                            <circle
                              cx="50"
                              cy="50"
                              r="40"
                              fill="none"
                              stroke={textColor}
                              strokeWidth="3"
                              opacity="0.2"
                            />
                            <circle
                              cx="50"
                              cy="50"
                              r="40"
                              fill="none"
                              stroke={utilizationColor}
                              strokeWidth="3"
                              strokeDasharray={`${2 * Math.PI * 40}`}
                              strokeDashoffset={`${
                                2 * Math.PI * 40 * (1 - Math.min(utilization, 100) / 100)
                              }`}
                              strokeLinecap="round"
                              style={{ transition: 'stroke-dashoffset 0.3s ease' }}
                            />
                          </svg>
                          <div className="absolute inset-0 flex items-center justify-center">
                            <span
                              className="text-xl font-bold"
                              style={{ color: utilizationColor }}
                            >
                              {utilization.toFixed(0)}%
                            </span>
                          </div>
                        </div>
                        <p className="text-xs mt-2 opacity-90" style={{ color: textColor }}>
                          {language === 'es' ? 'Utilización' : 'Utilization'} {utilization.toFixed(1)}% ·{' '}
                          {language === 'es' ? 'Interés est.' : 'Est. interest'} ${((Number(card.balance) || 0) * (Number(card.apr) || 0) / 1200).toFixed(2)}/{language === 'es' ? 'mes' : 'mo'}
                        </p>
                      </div>

                      {card.due_day && (() => {
                        const due = cardDueInfo(Number(card.due_day))
                        const statement = cardStatementInfo(card)
                        const fmt = (d: Date) => d.toLocaleDateString(language === 'es' ? 'es-US' : 'en-US', { day: 'numeric', month: 'long' })
                        return (
                          <div className="relative z-10 mt-4 mb-10 space-y-1 text-xs" style={{ color: textColor }}>
                            {statement && (
                              <p className="opacity-90">
                                <b>{language === 'es' ? 'Corte' : 'Statement closing'}{statement.estimated ? (language === 'es' ? ' estimado' : ' (estimated)') : ''}: {fmt(statement.date)}</b>
                                {' — '}{language === 'es' ? 'paga antes para que reporten menos saldo' : 'pay before it so a lower balance gets reported'}
                              </p>
                            )}
                            <p className="opacity-90">
                              <b>{language === 'es' ? 'Vencimiento' : 'Due date'}: {fmt(due.date)}</b>
                              {' — '}{language === 'es' ? 'paga antes para evitar el cargo por pago tarde' : 'pay before it to avoid the late fee'}
                            </p>
                          </div>
                        )
                      })()}
                    </>
                  ) : (
                    <div className="relative z-10 flex flex-col text-center" style={{ color: textColor }}>
                      <p className="text-xs opacity-75 uppercase font-bold mb-2">Balance</p>
                      <p className="text-3xl font-bold">${card.balance?.toFixed(0) || '0'}</p>
                    </div>
                  )}

                  <div className="flex gap-2 absolute bottom-6 left-6 right-6 z-10 opacity-0 group-hover:opacity-100 transition-opacity">
                    <button
                      onClick={() => handleEditCard(card)}
                      className="flex-1 bg-[#0e2140]/30 hover:bg-[#0e2140]/40 backdrop-blur text-white px-3 py-2 rounded-lg text-sm font-medium transition"
                    >
                      Edit
                    </button>
                    <button
                      onClick={() => handleDeleteCard(card.id)}
                      className="flex-1 bg-red-600/70 hover:bg-red-600 text-white px-3 py-2 rounded-lg text-sm font-medium transition"
                    >
                      Delete
                    </button>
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
      </div>
    </div>
  )
}
