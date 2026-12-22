import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Camera, X } from 'lucide-react'
import apiClient from '../services/apiClient'
import { useLanguage } from '../context/LanguageContext'
import { dateKeyInTimezone } from '../lib/timezone'
import { categoryLabel, paymentMethodLabel } from '../lib/labels'

// Engine 5: escáner de recibos. Foto -> extracción IA -> confirmación
// editable -> transacción. Ningún campo se guarda sin que el usuario lo vea.
const CATEGORIES = ['food', 'transport', 'utilities', 'entertainment', 'health', 'shopping', 'education', 'subscriptions', 'other']

// El iPhone entrega HEIC o fotos enormes y el backend solo acepta
// jpeg/png/webp de tamaño moderado: siempre se decodifica, se reduce a
// máx 2200px en el lado mayor y se exporta JPEG antes de enviar.
async function fileToJpegDataUrl(file: File): Promise<string> {
  let source: ImageBitmap | HTMLImageElement
  let width: number
  let height: number
  try {
    source = await createImageBitmap(file, { imageOrientation: 'from-image' } as ImageBitmapOptions)
    width = source.width
    height = source.height
  } catch {
    try {
      source = await createImageBitmap(file)
      width = source.width
      height = source.height
    } catch {
      const url = URL.createObjectURL(file)
      try {
        source = await new Promise<HTMLImageElement>((resolve, reject) => {
          const img = new Image()
          img.onload = () => resolve(img)
          img.onerror = () => reject(new Error('decode'))
          img.src = url
        })
        width = source.naturalWidth
        height = source.naturalHeight
      } finally {
        URL.revokeObjectURL(url)
      }
    }
  }
  if (!width || !height) throw new Error('decode')
  const scale = Math.min(1, 2200 / Math.max(width, height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(width * scale))
  canvas.height = Math.max(1, Math.round(height * scale))
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('canvas')
  ctx.drawImage(source, 0, 0, canvas.width, canvas.height)
  if ('close' in source) source.close()
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.9))
  if (!blob) throw new Error('encode')
  return await new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result))
    reader.onerror = () => reject(new Error('read'))
    reader.readAsDataURL(blob)
  })
}

export default function ReceiptScanner({ inDock = false }: { inDock?: boolean }) {
  const { language } = useLanguage()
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
  const [dupWarning, setDupWarning] = useState<{ name: string; amount: number; date: string } | null>(null)

  const reset = () => {
    setPreview(null); setImageData(null); setError(null); setLimitReached(false); setDone(false); setScanned(false); setDupWarning(null)
    setForm({ merchant: '', description: '', amount: '', date: dateKeyInTimezone(), category: 'other', payment_method: 'credit_card', card_id: '' })
  }

  const openModal = () => {
    reset(); setOpen(true)
    apiClient.get('/api/cards')
      .then((r) => setCards((r.data.data || []).filter((c: any) => c.card_type !== 'debit')))
      .catch(() => setCards([]))
  }

  const [preparing, setPreparing] = useState(false)

  const onFile = async (file: File | undefined) => {
    if (!file) return
    setError(null)
    setPreparing(true)
    try {
      const dataUrl = await fileToJpegDataUrl(file)
      setPreview(dataUrl)
      setImageData({ base64: dataUrl.split(',')[1] || '', mime: 'image/jpeg' })
    } catch {
      setPreview(null)
      setImageData(null)
      setError(es
        ? 'No se pudo leer esa foto. Toma otra foto del recibo e inténtalo de nuevo.'
        : 'That photo could not be read. Take another photo of the receipt and try again.')
    } finally {
      setPreparing(false)
    }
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

  // Posible duplicada: mismo monto exacto y (mismo comercio normalizado o
  // misma descripción) con fecha dentro de ±3 días. Solo avisa, no bloquea:
  // puede ser una compra repetida real. Si la consulta falla, se guarda sin
  // aviso; un error de red no debe impedir registrar el gasto.
  const findDuplicate = async (amount: number) => {
    const norm = (x: string) => String(x || '')
      .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
      .toLowerCase().replace(/[^a-z0-9]/g, '')
    const merchant = norm(form.merchant)
    const description = norm(form.description)
    if (!merchant && !description) return null
    const dayMs = (d: string) => new Date(`${String(d || '').slice(0, 10)}T00:00:00`).getTime()
    const formDay = dayMs(form.date)
    const r = await apiClient.get('/api/transactions')
    const txs: any[] = r.data.data || r.data || []
    return txs.find((tx) => {
      if (Math.abs(Number(tx.amount) - amount) > 0.001) return false
      const txMerchant = norm(tx.merchant)
      const txDescription = norm(tx.description)
      const nameMatch = (!!merchant && (txMerchant === merchant || txDescription === merchant))
        || (!!description && (txDescription === description || txMerchant === description))
      if (!nameMatch) return false
      return Math.abs(dayMs(tx.date) - formDay) / 86400000 <= 3
    }) || null
  }

  const save = async (force = false) => {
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
      if (!force) {
        const dup = await findDuplicate(amount).catch(() => null)
        if (dup) {
          setDupWarning({
            name: dup.merchant || dup.description || form.merchant,
            amount: Number(dup.amount),
            date: String(dup.date || '').slice(0, 10),
          })
          return
        }
      }
      setDupWarning(null)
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
        data-floating-dock-button
        onClick={openModal}
        aria-label={es ? 'Escanear recibo' : 'Scan receipt'}
        className={`${inDock ? '' : 'fixed bottom-24 right-4 lg:bottom-6 lg:right-6 z-40 '}w-14 h-14 rounded-full touch-none select-none bg-cyan-300 hover:bg-cyan-200 text-[#081426] shadow-lg flex items-center justify-center transition`}
      >
        <Camera size={26} />
      </button>

      {open && (
        <div className="fixed inset-0 bg-black/70 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="bg-[#132c4f] w-full sm:max-w-md max-h-[92vh] overflow-y-auto rounded-t-2xl sm:rounded-2xl p-6">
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
                <p className="text-xs text-slate-300 text-center leading-relaxed">
                  {es
                    ? '💡 Recibo completo visible, buena iluminación y teléfono estable. Lee recibos en inglés y español.'
                    : '💡 Whole receipt visible, good lighting, steady phone. Reads receipts in English and Spanish.'}
                </p>
                {preview && <img src={preview} alt="" className="w-full max-h-64 object-contain rounded-lg border border-white/10" />}
                <label className="block w-full text-center bg-[#081426] border border-dashed border-cyan-300/50 text-cyan-200 rounded-lg px-4 py-4 cursor-pointer hover:bg-[#0d2242]">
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
                  disabled={!imageData || analyzing || preparing}
                  className="w-full bg-cyan-300 hover:bg-cyan-200 disabled:opacity-40 text-[#081426] font-bold py-3 rounded-lg transition"
                >
                  {preparing ? (es ? 'Preparando foto…' : 'Preparing photo…') : analyzing ? (es ? 'Analizando…' : 'Analyzing…') : (es ? 'Analizar recibo' : 'Analyze receipt')}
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
                        <option key={c} value={c}>{categoryLabel(c, es)}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-slate-200 mb-1">{es ? 'Método de pago' : 'Payment method'}</label>
                    <select value={form.payment_method} onChange={(e) => setForm({ ...form, payment_method: e.target.value })} className={inputCls}>
                      {['credit_card', 'debit_card', 'cash', 'transfer', 'other'].map((m) => (
                        <option key={m} value={m}>{paymentMethodLabel(m, es)}</option>
                      ))}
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
                {dupWarning && (
                  <div className="rounded-lg bg-amber-500/15 border border-amber-400/40 text-amber-200 px-4 py-3 text-sm">
                    <p>
                      {es
                        ? `Parece que ya registraste este recibo: ${dupWarning.name} $${dupWarning.amount.toFixed(2)} el ${new Date(`${dupWarning.date}T00:00:00`).toLocaleDateString('es-ES', { day: 'numeric', month: 'long' })}. ¿Guardarlo otra vez?`
                        : `It looks like you already recorded this receipt: ${dupWarning.name} $${dupWarning.amount.toFixed(2)} on ${new Date(`${dupWarning.date}T00:00:00`).toLocaleDateString('en-US', { month: 'long', day: 'numeric' })}. Save it again?`}
                    </p>
                    <div className="flex gap-2 mt-3">
                      <button
                        onClick={() => save(true)}
                        disabled={saving}
                        className="flex-1 bg-amber-400 hover:bg-amber-300 disabled:opacity-40 text-[#081426] font-bold py-2 rounded-lg transition"
                      >
                        {es ? 'Guardar de todas formas' : 'Save anyway'}
                      </button>
                      <button
                        onClick={() => setDupWarning(null)}
                        disabled={saving}
                        className="flex-1 bg-[#081426] border border-white/20 hover:bg-[#0d2242] disabled:opacity-40 text-white font-bold py-2 rounded-lg transition"
                      >
                        {es ? 'Cancelar' : 'Cancel'}
                      </button>
                    </div>
                  </div>
                )}
                {!dupWarning && (
                  <button
                    onClick={() => save()}
                    disabled={saving}
                    className="w-full bg-green-600 hover:bg-green-500 disabled:opacity-40 text-white font-bold py-3 rounded-lg transition"
                  >
                    {saving ? (es ? 'Guardando…' : 'Saving…') : (es ? 'Guardar transacción' : 'Save transaction')}
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </>
  )
}
