import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Camera, X } from 'lucide-react'
import apiClient from '../services/apiClient'
import { useLanguage } from '../context/LanguageContext'
import { dateKeyInTimezone } from '../lib/timezone'

// Engine 5: escáner de recibos. Foto -> extracción IA -> confirmación
// editable -> transacción. Ningún campo se guarda sin que el usuario lo vea.
const CATEGORIES = ['food', 'transport', 'utilities', 'entertainment', 'health', 'shopping', 'education', 'subscriptions', 'other']

export default function ReceiptScanner() {
  const { language, t } = useLanguage()
  const navigate = useNavigate()
  const es = language === 'es'
  const [open, setOpen] = useState(false)
  const [preview, setPreview] = useState<string | null>(null)
  const [imageData, setImageData] = useState<{ base64: string; mime: string } | null>(null)
  const [analyzing, setAnalyzing] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [limitReached, setLimitReached] = useState(false)
  const [done, setDone] = useState(false)
  const [cards, setCards] = useState<any[]>([])
  const [form, setForm] = useState({
    merchant: '',
    description: '',
    amount: '',
    date: dateKeyInTimezone(),
    category: 'other',
    payment_method: 'credit_card',
    card_id: '',
  })
  const [scanned, setScanned] = useState(false)

  const reset = () => {
    setPreview(null); setImageData(null); setError(null); setLimitReached(false); setDone(false); setScanned(false)
    setForm({ merchant: '', description: '', amount: '', date: dateKeyInTimezone(), category: 'other', payment_method: 'credit_card', card_id: '' })
  }

  const openModal = () => {
    reset(); setOpen(true)
    apiClient.get('/api/cards')
      .then((r) => setCards((r.data.data || []).filter((c: any) => c.card_type !== 'debit')))
      .catch(() => setCards([]))
  }

  const onFile = (file: File | undefined) => {
    if (!file) return
    setError(null)
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      setError(es ? 'Formato no soportado. Usa JPEG, PNG o WebP.' : 'Unsupported format. Use JPEG, PNG or WebP.')
      return
    }
    const reader = new FileReader()
    reader.onload = () => {
      const dataUrl = String(reader.result)
      setPreview(dataUrl)
      setImageData({ base64: dataUrl.split(',')[1] || '', mime: file.type })
    }
    reader.readAsDataURL(file)
  }

  const analyze = async () => {
    if (!imageData) return
    setAnalyzing(true); setError(null)
    try {
      const r = await apiClient.post(`/api/ai/scan-receipt?lang=${language}`, {
        image_base64: imageData.base64,
        mime_type: imageData.mime,
      })
      const d = r.data.data
      setForm((f) => ({
        ...f,
        merchant: d.merchant || '',
        description: d.description || d.merchant || '',
        amount: d.amount != null ? String(d.amount) : '',
        date: d.date || f.date,
        category: CATEGORIES.includes(d.category) ? d.category : 'other',
      }))
      setScanned(true)
      if (d.amount == null) {
        setError(es
          ? 'No se pudo leer el monto con claridad. Complétalo tú antes de guardar.'
          : 'The amount could not be read clearly. Fill it in before saving.')
      }
    } catch (err: any) {
      setError(err.response?.data?.error || (es ? 'No se pudo analizar el recibo.' : 'Could not analyze the receipt.'))
      // Tope del plan alcanzado: el mensaje viene del servidor; aquí solo
      // se ofrece el camino a la pantalla de planes.
      const code = err.response?.data?.code
      setLimitReached(code === 'daily-scan-limit' || code === 'monthly-scan-limit')
    } finally {
      setAnalyzing(false)
    }
  }

  const save = async () => {
    const amount = parseFloat(form.amount)
    if (!amount || amount <= 0) {
      setError(es ? 'Escribe el monto del recibo.' : 'Enter the receipt amount.')
      return
    }
    if (form.payment_method === 'credit_card' && cards.length > 0 && !form.card_id) {
      setError(es ? 'Selecciona cuál tarjeta usaste.' : 'Select which card you used.')
      return
    }
    setSaving(true); setError(null)
    try {
      await apiClient.post('/api/transactions', {
        description: form.description || form.merchant || (es ? 'Recibo escaneado' : 'Scanned receipt'),
        merchant: form.merchant || null,
        amount,
        type: 'expense',
        category: form.category,
        date: form.date,
        payment_method: form.payment_method,
        card_id: form.payment_method === 'credit_card' ? (form.card_id || null) : null,
        notes: es ? 'Registrado con escáner de recibos' : 'Recorded with receipt scanner',
      })
      setDone(true)
    } catch (err: any) {
      setError(err.response?.data?.error || (es ? 'No se pudo guardar la transacción.' : 'Could not save the transaction.'))
    } finally {
      setSaving(false)
    }
  }

  const inputCls = 'w-full border border-white/20 rounded-lg px-3 py-2 bg-[#081426] text-white'

  return (
    <>
      <button
        onClick={openModal}
        aria-label={es ? 'Escanear recibo' : 'Scan receipt'}
        className="fixed bottom-24 right-4 lg:bottom-6 lg:right-6 z-40 w-14 h-14 rounded-full bg-cyan-300 hover:bg-cyan-200 text-[#081426] shadow-lg flex items-center justify-center transition"
      >
        <Camera size={26} />
      </button>

      {open && (
        <div className="fixed inset-0 bg-black/70 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="bg-[#0e2140] w-full sm:max-w-md max-h-[92vh] overflow-y-auto rounded-t-2xl sm:rounded-2xl p-6">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-xl font-bold text-white">{es ? 'Escanear recibo' : 'Scan receipt'}</h2>
              <button onClick={() => setOpen(false)} className="p-2 hover:bg-[#081426] rounded text-white" aria-label={es ? 'Cerrar' : 'Close'}>
                <X size={20} />
              </button>
            </div>

            {error && (
              <div className="mb-4 rounded-lg bg-red-500/15 border border-red-400/40 text-red-200 px-4 py-3 text-sm">
                {error}
                {limitReached && (
                  <button
                    onClick={() => { setOpen(false); navigate('/settings') }}
                    className="block mt-2 font-bold text-cyan-300 hover:underline"
                  >
                    {es ? 'Ver planes' : 'See plans'}
                  </button>
                )}
              </div>
            )}

            {done ? (
              <div className="text-center py-6">
                <p className="text-green-300 font-semibold mb-4">
                  {es ? 'Transacción registrada. Si pagaste con tarjeta, su saldo ya subió.' : 'Transaction recorded. If you paid by card, its balance already went up.'}
                </p>
                <button onClick={() => setOpen(false)} className="bg-cyan-300 hover:bg-cyan-200 text-[#081426] font-bold px-6 py-2 rounded-lg">
                  {es ? 'Listo' : 'Done'}
                </button>
              </div>
            ) : !scanned ? (
              <div className="space-y-4">
                {preview && <img src={preview} alt="" className="w-full max-h-64 object-contain rounded-lg border border-white/10" />}
                <label className="block w-full text-center bg-[#081426] border border-dashed border-cyan-300/50 text-cyan-200 rounded-lg px-4 py-4 cursor-pointer hover:bg-[#0a1a33]">
                  {preview
                    ? (es ? 'Tomar otra foto' : 'Take another photo')
                    : (es ? 'Tomar foto del recibo' : 'Take a photo of the receipt')}
                  <input
                    type="file"
                    accept="image/*"
                    capture="environment"
                    className="hidden"
                    onChange={(e) => onFile(e.target.files?.[0])}
                  />
                </label>
                <button
                  onClick={analyze}
                  disabled={!imageData || analyzing}
                  className="w-full bg-cyan-300 hover:bg-cyan-200 disabled:opacity-40 text-[#081426] font-bold py-3 rounded-lg transition"
                >
                  {analyzing ? (es ? 'Analizando…' : 'Analyzing…') : (es ? 'Analizar recibo' : 'Analyze receipt')}
                </button>
                <p className="text-xs text-slate-400 text-center">
                  {es ? 'La foto no se guarda: solo se leen los datos y tú confirmas antes de registrar.' : 'The photo is not stored: only the data is read and you confirm before saving.'}
                </p>
              </div>
            ) : (
              <div className="space-y-3">
                <p className="text-sm text-slate-300">
                  {es ? 'Revisa y corrige lo que haga falta. Nada se guarda sin tu confirmación.' : 'Review and fix anything needed. Nothing is saved without your confirmation.'}
                </p>
                <div>
                  <label className="block text-sm font-medium text-slate-200 mb-1">{es ? 'Comercio' : 'Merchant'}</label>
                  <input value={form.merchant} onChange={(e) => setForm({ ...form, merchant: e.target.value })} className={inputCls} />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-sm font-medium text-slate-200 mb-1">{es ? 'Monto ($)' : 'Amount ($)'}</label>
                    <input type="number" step="0.01" min="0" value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} className={inputCls} placeholder="0.00" />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-slate-200 mb-1">{es ? 'Fecha' : 'Date'}</label>
                    <input type="date" value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} className={inputCls} />
                  </div>
                </div>
                <div>
                  <label className="block text-sm font-medium text-slate-200 mb-1">{es ? 'Descripción' : 'Description'}</label>
                  <input value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} className={inputCls} />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-sm font-medium text-slate-200 mb-1">{es ? 'Categoría' : 'Category'}</label>
                    <select value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} className={inputCls}>
                      {CATEGORIES.map((c) => (
                        <option key={c} value={c}>{t(`category.${c}`) === `category.${c}` ? c : t(`category.${c}`)}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-slate-200 mb-1">{es ? 'Método de pago' : 'Payment method'}</label>
                    <select value={form.payment_method} onChange={(e) => setForm({ ...form, payment_method: e.target.value })} className={inputCls}>
                      <option value="credit_card">{t('paymentMethod.creditCard')}</option>
                      <option value="debit_card">{t('paymentMethod.debitCard')}</option>
                      <option value="cash">{t('paymentMethod.cash')}</option>
                      <option value="transfer">{t('paymentMethod.transfer')}</option>
                      <option value="other">{t('paymentMethod.other')}</option>
                    </select>
                  </div>
                </div>
                {form.payment_method === 'credit_card' && cards.length > 0 && (
                  <div>
                    <label className="block text-sm font-medium text-slate-200 mb-1">{es ? '¿Cuál tarjeta usaste?' : 'Which card did you use?'}</label>
                    <select value={form.card_id} onChange={(e) => setForm({ ...form, card_id: e.target.value })} className={inputCls}>
                      <option value="">{es ? 'Selecciona tu tarjeta' : 'Select your card'}</option>
                      {cards.map((c: any) => (
                        <option key={c.id} value={c.id}>
                          {c.name}{c.last_four ? ` •••• ${c.last_four}` : ''} — ${Number(c.balance || 0).toFixed(2)}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
                <button
                  onClick={save}
                  disabled={saving}
                  className="w-full bg-green-600 hover:bg-green-500 disabled:opacity-40 text-white font-bold py-3 rounded-lg transition"
                >
                  {saving ? (es ? 'Guardando…' : 'Saving…') : (es ? 'Guardar transacción' : 'Save transaction')}
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </>
  )
}
