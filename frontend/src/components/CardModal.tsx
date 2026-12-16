import { useState, useEffect } from 'react'
import { useLanguage } from '../context/LanguageContext'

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

interface CardModalProps {
  onClose: () => void
  onSave: (cardData: any) => Promise<void>
  isLoading: boolean
  initialData: Card | null
  availableColors: { [key: string]: string }
}

export default function CardModal({ onClose, onSave, isLoading, initialData, availableColors }: CardModalProps) {
  const { language } = useLanguage()
  const es = language === 'es'
  const [formData, setFormData] = useState({
    name: '',
    bank: '',
    balance: '',
    limit_amount: '',
    apr: '',
    color: '#0066FF',
    last_four: '',
    card_type: 'credit' as 'credit' | 'debit',
    due_day: '',
    minimum_payment: '',
    statement_day: '',
  })
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (initialData) {
      setFormData({
        name: initialData.name || '',
        bank: initialData.bank || '',
        balance: initialData.balance ? String(initialData.balance) : '',
        limit_amount: initialData.limit_amount ? String(initialData.limit_amount) : '',
        apr: initialData.apr ? String(initialData.apr) : '',
        color: initialData.color || '#0066FF',
        last_four: initialData.last_four || '',
        card_type: initialData.card_type || 'credit',
        due_day: initialData.due_day ? String(initialData.due_day) : '',
        minimum_payment: initialData.minimum_payment ? String(initialData.minimum_payment) : '',
        statement_day: initialData.statement_day ? String(initialData.statement_day) : '',
      })
    }
  }, [initialData])

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError(null)

    try {
      await onSave({ ...formData, balance: parseFloat(formData.balance) || 0, limit_amount: parseFloat(formData.limit_amount) || 0, apr: parseFloat(formData.apr) || 0, due_day: formData.due_day ? parseInt(formData.due_day) : null, minimum_payment: parseFloat(formData.minimum_payment) || 0, statement_day: formData.statement_day ? parseInt(formData.statement_day) : null })
    } catch (err: any) {
      setError(err.message || 'Error saving card')
    }
  }

  const colorEntries = Object.entries(availableColors || {})

  return (
    <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50">
      <div className="bg-[#132c4f] rounded-lg shadow-lg max-w-md w-full mx-4 p-6">
        <h2 className="text-xl font-bold mb-4">
          {initialData ? 'Edit Card' : 'Add Card'}
        </h2>

        {error && (
          <div className="bg-red-100 border border-red-400 text-red-700 px-4 py-3 rounded mb-4">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-slate-200 mb-1">
              Card Name *
            </label>
            <input
              type="text"
              value={formData.name}
              onChange={(e) => setFormData({ ...formData, name: e.target.value })}
              className="w-full px-4 py-2 border border-white/20 rounded-lg focus:ring-2 focus:ring-cyan-300 outline-none"
              placeholder="My Visa"
              required
              disabled={isLoading}
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-200 mb-1">
              Bank *
            </label>
            <input
              type="text"
              value={formData.bank}
              onChange={(e) => setFormData({ ...formData, bank: e.target.value })}
              className="w-full px-4 py-2 border border-white/20 rounded-lg focus:ring-2 focus:ring-cyan-300 outline-none"
              placeholder="Chase"
              required
              disabled={isLoading}
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-200 mb-1">
              Last 4 Digits
            </label>
            <input
              type="text"
              value={formData.last_four}
              onChange={(e) => setFormData({ ...formData, last_four: e.target.value.slice(0, 4) })}
              className="w-full px-4 py-2 border border-white/20 rounded-lg focus:ring-2 focus:ring-cyan-300 outline-none"
              placeholder="1234"
              maxLength={4}
              disabled={isLoading}
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-200 mb-1">
              Card Type
            </label>
            <select
              value={formData.card_type}
              onChange={(e) => setFormData({ ...formData, card_type: e.target.value as 'credit' | 'debit' })}
              className="w-full px-4 py-2 border border-white/20 rounded-lg focus:ring-2 focus:ring-cyan-300 outline-none"
              disabled={isLoading}
            >
              <option value="credit">Credit</option>
              <option value="debit">Debit</option>
            </select>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-slate-200 mb-1">
                Balance *
              </label>
              <input
                type="number"
                value={formData.balance}
                onChange={(e) => setFormData({ ...formData, balance: e.target.value })}
                className="w-full px-4 py-2 border border-white/20 rounded-lg focus:ring-2 focus:ring-cyan-300 outline-none"
                placeholder="0.00"
                step="0.01"
                required
                disabled={isLoading}
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-200 mb-1">
                Limit
              </label>
              <input
                type="number"
                value={formData.limit_amount}
                onChange={(e) => setFormData({ ...formData, limit_amount: e.target.value })}
                className="w-full px-4 py-2 border border-white/20 rounded-lg focus:ring-2 focus:ring-cyan-300 outline-none"
                placeholder="0.00"
                step="0.01"
                disabled={isLoading}
              />
            </div>
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-200 mb-1">
              APR (%)
            </label>
            <input
              type="number"
              value={formData.apr}
              onChange={(e) => setFormData({ ...formData, apr: e.target.value })}
              className="w-full px-4 py-2 border border-white/20 rounded-lg focus:ring-2 focus:ring-cyan-300 outline-none"
              placeholder="0.00"
              step="0.01"
              disabled={isLoading}
            />
          </div>


          {formData.card_type === 'credit' && (
            <div className="grid grid-cols-3 gap-4">
              <div>
                <label className="block text-sm font-medium text-slate-200 mb-1">
                  {es ? 'Día de vencimiento' : 'Due day'}
                </label>
                <input type="number" min="1" max="31" value={formData.due_day}
                  onChange={(e) => setFormData({ ...formData, due_day: e.target.value })}
                  className="w-full px-4 py-2 border border-white/20 rounded-lg focus:ring-2 focus:ring-cyan-300 outline-none"
                  placeholder="1–31" disabled={isLoading} />
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-200 mb-1">
                  {es ? 'Pago mínimo' : 'Minimum payment'}
                </label>
                <input type="number" min="0" step="0.01" value={formData.minimum_payment}
                  onChange={(e) => setFormData({ ...formData, minimum_payment: e.target.value })}
                  className="w-full px-4 py-2 border border-white/20 rounded-lg focus:ring-2 focus:ring-cyan-300 outline-none"
                  placeholder="0.00" disabled={isLoading} />
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-200 mb-1">
                  {es ? 'Día de corte' : 'Statement day'}
                </label>
                <input type="number" min="1" max="31" value={formData.statement_day}
                  onChange={(e) => setFormData({ ...formData, statement_day: e.target.value })}
                  className="w-full px-4 py-2 border border-white/20 rounded-lg focus:ring-2 focus:ring-cyan-300 outline-none"
                  placeholder="1–31" disabled={isLoading} />
              </div>
              <p className="col-span-3 text-xs text-slate-400 -mt-2">
                {es ? 'Opcional. Con el día de vencimiento la tarjeta entra al calendario y recibes aviso 3 días antes. Día de corte: si no lo sabes, déjalo vacío; lo estimamos 21 días antes del vencimiento.' : 'Optional. With a due day the card joins the calendar and you get an alert 3 days before. Statement day: if you don\'t know it, leave it blank; we estimate it 21 days before the due date.'}
              </p>
            </div>
          )}

          <div>
            <label className="block text-sm font-medium text-slate-200 mb-1">
              {es ? 'Color de la tarjeta' : 'Card Color'}
            </label>
            <div className="flex flex-wrap gap-2">
              {!colorEntries.some(([, v]) => v === formData.color) && (
                <span
                  className="w-8 h-8 rounded-lg border-2 border-white ring-2 ring-white/70 scale-110"
                  style={{ backgroundColor: formData.color }}
                  title={es ? 'Color actual' : 'Current color'}
                />
              )}
              {colorEntries.map(([colorName, colorValue]) => (
                <button
                  key={colorName}
                  type="button"
                  onClick={() => setFormData({ ...formData, color: colorValue })}
                  className={`w-8 h-8 rounded-lg border-2 transition ${
                    formData.color === colorValue ? 'border-white ring-2 ring-white/70 scale-110' : 'border-white/20'
                  }`}
                  style={{ backgroundColor: colorValue }}
                  title={colorName}
                  disabled={isLoading}
                />
              ))}
            </div>
          </div>

          <div className="flex gap-4">
            <button
              type="submit"
              disabled={isLoading}
              className="flex-1 bg-blue-600 text-white px-4 py-2 rounded-lg hover:bg-blue-700 disabled:bg-gray-400"
            >
              {isLoading ? 'Saving...' : 'Save'}
            </button>
            <button
              type="button"
              onClick={onClose}
              disabled={isLoading}
              className="flex-1 bg-gray-300 text-white px-4 py-2 rounded-lg hover:bg-gray-400 disabled:opacity-50"
            >
              Cancel
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}
