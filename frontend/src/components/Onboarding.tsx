import { useState } from 'react'
import { Link } from 'react-router-dom'
import apiClient from '../services/apiClient'
import { useAuthStore } from '../stores/authStore'
import { useLanguage } from '../context/LanguageContext'
import { supabase } from '../lib/supabase'
import { detectTimezone, isValidTimezone, setLocalTimezone } from '../lib/timezone'

// Onboarding guiado (14-dic-2026): primeros 2 minutos del cliente nuevo.
// La app pregunta y sugiere, no asume: todo dato es opcional salvo nombre
// y saldo, saltar siempre es posible y nada bloquea el Dashboard.
export const onboardingKey = (userId?: string) =>
  `financeai-onboarding:${userId || 'anon'}`

export function onboardingDismissed(userId?: string): boolean {
  try { return !!localStorage.getItem(onboardingKey(userId)) } catch { return false }
}

export function markOnboarding(userId: string | undefined, value: 'skipped' | 'done') {
  try { localStorage.setItem(onboardingKey(userId), value) } catch { /* noop */ }
}

const money = (n: number) =>
  `$${n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`

interface CreatedItem {
  name: string
  balance: number
  apr: number | null
  minimum: number | null
  isCard: boolean
}

const emptyForm = {
  kind: 'card' as 'card' | 'debt',
  name: '', balance: '', apr: '', minimum: '', dueDay: '', limit: '',
}

export default function Onboarding({ onDone, onSkip }: {
  onDone: () => void
  onSkip: () => void
}) {
  const { user, setTimezone } = useAuthStore()
  const { language, setLanguage } = useLanguage()
  const es = language === 'es'
  const [step, setStep] = useState(1)
  const [form, setForm] = useState(emptyForm)
  const [items, setItems] = useState<CreatedItem[]>([])
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [reviewFirst, setReviewFirst] = useState(false)

  // Zona horaria e idioma: propuestos detectados, confirmables en un
  // toque, sin bloquear. Nada se guarda sin que la persona toque.
  const detectedTz = detectTimezone()
  const savedTz = isValidTimezone(user?.timezone) ? user!.timezone! : null
  const [tzConfirmed, setTzConfirmed] = useState<string | null>(savedTz)
  const detectedLang = (navigator.language || 'es').toLowerCase().startsWith('es') ? 'es' : 'en'

  const confirmTimezone = async () => {
    setLocalTimezone(detectedTz)
    setTimezone(detectedTz)
    setTzConfirmed(detectedTz)
    if (user?.id) {
      await supabase.from('profiles').update({ timezone: detectedTz }).eq('id', user.id)
    }
  }

  const saveItem = async () => {
    const name = form.name.trim()
    const balance = parseFloat(form.balance)
    if (!name || !(balance > 0)) {
      setError(es
        ? 'Solo necesito el nombre y el saldo para empezar. Lo demás es opcional.'
        : 'I only need the name and balance to start. Everything else is optional.')
      return
    }
    const apr = form.apr.trim() ? parseFloat(form.apr) : null
    const minimum = form.minimum.trim() ? parseFloat(form.minimum) : null
    const limit = form.limit.trim() ? parseFloat(form.limit) : null
    const dueDay = form.dueDay.trim() ? parseInt(form.dueDay) : null
    const invalid =
      (apr !== null && !(apr >= 0 && apr <= 100)) ||
      (minimum !== null && !(minimum > 0)) ||
      (limit !== null && !(limit >= 0)) ||
      (dueDay !== null && !(dueDay >= 1 && dueDay <= 31))
    if (invalid) {
      setError(es
        ? 'Revisa los números opcionales: APR entre 0 y 100, mínimo mayor que cero, límite no negativo y día de vencimiento entre 1 y 31. O déjalos vacíos.'
        : 'Check the optional numbers: APR between 0 and 100, minimum above zero, limit not negative, and due day between 1 and 31. Or leave them blank.')
      return
    }
    setSaving(true)
    setError(null)
    try {
      if (form.kind === 'card') {
        await apiClient.post('/api/cards', {
          name, bank: '', balance,
          limit_amount: form.limit.trim() ? parseFloat(form.limit) : 0,
          apr: apr ?? 0, card_type: 'credit',
          due_day: form.dueDay.trim() ? parseInt(form.dueDay) : null,
          minimum_payment: minimum ?? 0,
        })
      } else {
        await apiClient.post('/api/debts', {
          name, total_amount: balance, current_balance: balance,
          amount_paid: 0, interest_rate: apr ?? 0,
          minimum_payment: minimum ?? 0, debt_type: 'other',
        })
      }
      setItems(prev => [...prev, { name, balance, apr, minimum, isCard: form.kind === 'card' }])
      setForm(emptyForm)
      setReviewFirst(false)
      setStep(step === 1 ? 2 : 3)
    } catch (err: any) {
      setError(err.response?.data?.error || err.message ||
        (es ? 'No se pudo guardar. Inténtalo otra vez.' : 'Could not save. Try again.'))
    } finally { setSaving(false) }
  }

  // Paso 3: fecha libre de deuda con lo registrado, sin reciclar mínimos
  // liberados (la persona aún no decide qué hacer con ese dinero).
  const totalDebt = items.reduce((s, i) => s + i.balance, 0)
  const totalMinimum = items.reduce((s, i) => s + (i.minimum || 0), 0)
  const missingMinimum = items.filter(i => !i.minimum)
  const missingApr = items.filter(i => i.apr === null)
  // Mínimo que no cubre ni el interés del mes: la deuda nunca baja.
  // Decirlo con su cifra, no culpar a un dato que sí dio.
  const neverPays = items.filter(i =>
    i.minimum && i.apr !== null && i.apr > 0 &&
    i.minimum <= i.balance * (i.apr / 100 / 12))
  let payoffMonths: number | null = null
  if (items.length > 0 && missingMinimum.length === 0) {
    const sim = items.map(i => ({ balance: i.balance, apr: i.apr ?? 0, minimum: i.minimum || 0 }))
    let months = 0
    while (sim.some(b => b.balance > 0) && months < 600) {
      months++
      for (const b of sim) if (b.balance > 0) b.balance += b.balance * (b.apr / 100 / 12)
      for (const b of sim) {
        if (b.balance > 0) b.balance = Math.max(0, b.balance - Math.min(b.minimum, b.balance))
      }
    }
    if (months < 600) payoffMonths = months
  }
  const freeDate = payoffMonths !== null
    ? new Date(new Date().getFullYear(), new Date().getMonth() + payoffMonths, 1)
    : null

  const inputCls = 'w-full rounded-lg bg-[#081426] border border-slate-600 px-3 py-2.5 text-white placeholder:text-slate-500 focus:border-cyan-300 outline-none'
  const labelCls = 'block text-sm text-slate-300 mb-1'
  const optional = <span className="text-slate-500">({es ? 'opcional' : 'optional'})</span>

  const formFields = (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-2" role="group" aria-label={es ? 'Tipo' : 'Type'}>
        <button type="button" onClick={() => setForm({ ...form, kind: 'card' })}
          className={`rounded-lg px-3 py-2.5 font-semibold border ${form.kind === 'card' ? 'bg-cyan-400 text-slate-900 border-cyan-300' : 'bg-transparent text-slate-200 border-slate-600'}`}>
          💳 {es ? 'Es una tarjeta' : "It's a card"}
        </button>
        <button type="button" onClick={() => setForm({ ...form, kind: 'debt' })}
          className={`rounded-lg px-3 py-2.5 font-semibold border ${form.kind === 'debt' ? 'bg-cyan-400 text-slate-900 border-cyan-300' : 'bg-transparent text-slate-200 border-slate-600'}`}>
          {es ? 'Es otra deuda' : "It's another debt"}
        </button>
      </div>
      <div>
        <label className={labelCls}>{form.kind === 'card'
          ? (es ? 'Nombre de la tarjeta' : 'Card name')
          : (es ? 'Nombre de la deuda' : 'Debt name')}</label>
        <input className={inputCls} value={form.name} autoComplete="off"
          placeholder={form.kind === 'card' ? 'Amex, Capital One, DCU…' : (es ? 'Préstamo, carro, hipoteca…' : 'Loan, car, mortgage…')}
          onChange={e => setForm({ ...form, name: e.target.value })} />
      </div>
      <div>
        <label className={labelCls}>{es ? 'Saldo que debes hoy ($)' : 'Balance you owe today ($)'}</label>
        <input className={inputCls} type="number" inputMode="decimal" min="0" step="0.01"
          value={form.balance} placeholder="0.00"
          onChange={e => setForm({ ...form, balance: e.target.value })} />
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className={labelCls}>APR % {optional}</label>
          <input className={inputCls} type="number" inputMode="decimal" min="0" step="0.01"
            value={form.apr} placeholder={es ? 'Si lo sabes' : 'If you know it'}
            onChange={e => setForm({ ...form, apr: e.target.value })} />
        </div>
        <div>
          <label className={labelCls}>{es ? 'Pago mínimo ($/mes)' : 'Minimum payment ($/mo)'} {optional}</label>
          <input className={inputCls} type="number" inputMode="decimal" min="0" step="0.01"
            value={form.minimum} placeholder="0.00"
            onChange={e => setForm({ ...form, minimum: e.target.value })} />
        </div>
      </div>
      {form.kind === 'card' && (
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className={labelCls}>{es ? 'Día de vencimiento' : 'Due day'} {optional}</label>
            <input className={inputCls} type="number" inputMode="numeric" min="1" max="31"
              value={form.dueDay} placeholder={es ? '1–31, el día que pagas' : '1–31, the day you pay'}
              onChange={e => setForm({ ...form, dueDay: e.target.value })} />
          </div>
          <div>
            <label className={labelCls}>{es ? 'Límite ($)' : 'Limit ($)'} {optional}</label>
            <input className={inputCls} type="number" inputMode="decimal" min="0" step="0.01"
              value={form.limit} placeholder="0.00"
              onChange={e => setForm({ ...form, limit: e.target.value })} />
          </div>
        </div>
      )}
      {error && <p className="text-red-400 text-sm">{error}</p>}
    </div>
  )

  return (
    <section className="rounded-2xl p-6 sm:p-8 mb-6 bg-gradient-to-br from-[#132c4f] to-[#081426] border border-cyan-300/30"
      aria-label={es ? 'Primeros pasos' : 'Getting started'}>
      {/* Progreso 1-2-3 */}
      <div className="flex items-center gap-2 mb-5" aria-label={`${es ? 'Paso' : 'Step'} ${step} ${es ? 'de' : 'of'} 3`}>
        {[1, 2, 3].map(n => (
          <div key={n} className="flex items-center gap-2">
            <span className={`w-7 h-7 rounded-full flex items-center justify-center text-sm font-bold ${step >= n ? 'bg-cyan-400 text-slate-900' : 'bg-slate-700 text-slate-300'}`}>{n}</span>
            {n < 3 && <span className={`w-8 sm:w-12 h-1 rounded ${step > n ? 'bg-cyan-400' : 'bg-slate-700'}`} />}
          </div>
        ))}
        <span className="text-slate-400 text-sm ml-2">{es ? `Paso ${step} de 3 · 2 minutos` : `Step ${step} of 3 · 2 minutes`}</span>
      </div>

      {step === 1 && !reviewFirst && (
        <>
          <h2 className="text-2xl sm:text-3xl font-bold text-white">
            {es ? 'Bienvenido. Empecemos con tu primera tarjeta o deuda' : 'Welcome. Let’s start with your first card or debt'}
          </h2>
          <p className="text-slate-300 mt-2 mb-5">
            {es ? 'Con una sola ya te calculo tu fecha libre de deuda. Lo que no sepas, déjalo vacío: lo completas cuando quieras.'
                : 'With just one I can calculate your debt-free date. Leave blank whatever you don’t know: complete it whenever you like.'}
          </p>

          {/* Idioma y zona detectados: confirmar en un toque, sin bloquear */}
          <div className="rounded-xl bg-[#0d2242] border border-slate-700 px-4 py-3 mb-5 space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-sm text-slate-300">{es ? 'Idioma:' : 'Language:'}</span>
              {(['es', 'en'] as const).map(l => (
                <button key={l} type="button" onClick={() => setLanguage(l)}
                  className={`rounded-full px-3 py-1 text-sm font-semibold border ${language === l ? 'bg-cyan-400 text-slate-900 border-cyan-300' : 'text-slate-200 border-slate-600'}`}>
                  {l === 'es' ? 'Español' : 'English'}{detectedLang === l ? ' ✓' : ''}
                </button>
              ))}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-sm text-slate-300">
                {es ? 'Tu zona horaria parece' : 'Your timezone looks like'} <b className="text-white">{detectedTz}</b>
              </span>
              {tzConfirmed === detectedTz ? (
                <span className="text-green-400 text-sm font-semibold">✓ {es ? 'Confirmada' : 'Confirmed'}</span>
              ) : (
                <button type="button" onClick={confirmTimezone}
                  className="rounded-full px-3 py-1 text-sm font-semibold bg-amber-400 text-slate-900">
                  {es ? 'Sí, usar esta' : 'Yes, use this one'}
                </button>
              )}
              <Link to="/settings" className="text-cyan-300 text-sm">{es ? 'Cambiarla' : 'Change it'}</Link>
            </div>
          </div>

          {formFields}
          <div className="flex flex-wrap gap-3 mt-6">
            <button type="button" onClick={saveItem} disabled={saving}
              className="bg-amber-400 text-slate-900 font-bold px-5 py-3 rounded-xl disabled:opacity-60">
              {saving ? (es ? 'Guardando…' : 'Saving…') : (es ? 'Guardar y seguir' : 'Save and continue')}
            </button>
            <button type="button" onClick={onSkip} className="text-slate-300 px-4 py-3">
              {es ? 'Saltar por ahora' : 'Skip for now'}
            </button>
          </div>
        </>
      )}

      {step === 1 && reviewFirst && items[0] && (
        <>
          <h2 className="text-2xl font-bold text-white">✅ {items[0].name}</h2>
          <p className="text-slate-300 mt-2">
            {es ? `Saldo ${money(items[0].balance)}${items[0].minimum ? ` · mínimo ${money(items[0].minimum)}/mes` : ''}. Ya quedó registrada; la puedes editar en ${items[0].isCard ? 'Tarjetas' : 'Deudas'}.`
                : `Balance ${money(items[0].balance)}${items[0].minimum ? ` · minimum ${money(items[0].minimum)}/mo` : ''}. It’s saved; you can edit it in ${items[0].isCard ? 'Cards' : 'Debts'}.`}
          </p>
          <div className="flex flex-wrap gap-3 mt-6">
            <button type="button" onClick={() => { setReviewFirst(false); setStep(2) }}
              className="bg-amber-400 text-slate-900 font-bold px-5 py-3 rounded-xl">
              {es ? 'Seguir' : 'Continue'}
            </button>
            <button type="button" onClick={onSkip} className="text-slate-300 px-4 py-3">
              {es ? 'Saltar por ahora' : 'Skip for now'}
            </button>
          </div>
        </>
      )}

      {step === 2 && (
        <>
          <h2 className="text-2xl sm:text-3xl font-bold text-white">
            {es ? '¿Otra tarjeta o deuda?' : 'Another card or debt?'}
          </h2>
          <p className="text-slate-300 mt-2 mb-5">
            {es ? 'Mientras más completa la foto, más exacta tu fecha. Pero con una basta para empezar.'
                : 'The fuller the picture, the more exact your date. But one is enough to start.'}
          </p>
          {formFields}
          <div className="flex flex-wrap gap-3 mt-6">
            <button type="button" onClick={saveItem} disabled={saving}
              className="bg-amber-400 text-slate-900 font-bold px-5 py-3 rounded-xl disabled:opacity-60">
              {saving ? (es ? 'Guardando…' : 'Saving…') : (es ? 'Guardar esta también' : 'Save this one too')}
            </button>
            <button type="button" onClick={() => setStep(3)}
              className="border border-cyan-300/50 text-cyan-300 font-semibold px-5 py-3 rounded-xl">
              {es ? 'Con una basta por ahora' : 'One is enough for now'}
            </button>
            <button type="button" onClick={() => { setStep(1); setReviewFirst(true) }}
              className="text-slate-300 px-4 py-3">
              ← {es ? 'Atrás' : 'Back'}
            </button>
            <button type="button" onClick={onSkip} className="text-slate-400 px-4 py-3">
              {es ? 'Saltar' : 'Skip'}
            </button>
          </div>
        </>
      )}

      {step === 3 && (
        <>
          <p className="text-3xl sm:text-4xl font-bold text-green-400">🎉 {es ? '¡Ya tienes tu plan!' : 'You have your plan!'}</p>
          {freeDate ? (
            <>
              <p className="text-slate-300 mt-4 text-sm">{es ? 'Tu fecha libre de deuda, pagando tus mínimos' : 'Your debt-free date, paying your minimums'}</p>
              <p className="text-4xl sm:text-5xl font-bold text-cyan-300 first-letter:uppercase">
                {freeDate.toLocaleDateString(es ? 'es-US' : 'en-US', { month: 'long', year: 'numeric' })}
              </p>
              <p className="text-slate-300 mt-2">
                {es ? `Faltan ${payoffMonths} meses · Deuda registrada ${money(totalDebt)} · Tu pago mínimo total ${money(totalMinimum)}/mes. Todo lo que pagues por encima de eso adelanta esta fecha.`
                    : `${payoffMonths} months to go · Debt on record ${money(totalDebt)} · Your total minimum payment ${money(totalMinimum)}/mo. Everything you pay above it moves this date closer.`}
              </p>
              {missingApr.length > 0 && (
                <p className="text-amber-300 mt-2 text-sm">
                  {es ? `Sin el APR de ${missingApr.map(i => i.name).join(', ')}, esta fecha no incluye su interés. Añádelo cuando puedas y se afina sola.`
                      : `Without the APR for ${missingApr.map(i => i.name).join(', ')}, this date does not include its interest. Add it when you can and it sharpens itself.`}
                </p>
              )}
            </>
          ) : (
            <>
              <p className="text-slate-300 mt-4">
                {es ? `Deuda registrada: ${money(totalDebt)}.`
                    : `Debt on record: ${money(totalDebt)}.`}
              </p>
              {missingMinimum.length > 0 ? (
                <p className="text-amber-300 mt-2">
                  {es ? `Tu fecha libre de deuda queda incompleta: falta el pago mínimo de ${missingMinimum.map(i => i.name).join(', ')}. Añádelo en Tarjetas o Deudas y la fecha aparece sola, sin inventar nada.`
                      : `Your debt-free date is incomplete: the minimum payment for ${missingMinimum.map(i => i.name).join(', ')} is missing. Add it in Cards or Debts and the date appears on its own, with nothing invented.`}
                </p>
              ) : neverPays.length > 0 ? (
                <p className="text-amber-300 mt-2">
                  {neverPays.map(i => es
                    ? `Ojo con ${i.name}: tu mínimo de ${money(i.minimum!)}/mes no cubre ni el interés del mes (${money(i.balance * ((i.apr || 0) / 100 / 12))}), así que con ese pago la deuda no baja. Revisa si el mínimo está bien escrito; si lo está, cualquier pago por encima del interés empieza a bajarla y tu fecha aparece.`
                    : `Watch ${i.name}: your ${money(i.minimum!)}/mo minimum does not even cover the month's interest (${money(i.balance * ((i.apr || 0) / 100 / 12))}), so at that payment the debt never goes down. Check whether the minimum is written correctly; if it is, any payment above the interest starts bringing it down and your date appears.`).join(' ')}
                </p>
              ) : (
                <p className="text-amber-300 mt-2">
                  {es ? 'Con solo esos mínimos tardarías más de 50 años, así que no te muestro una fecha falsa. En el Dashboard puedes probar pagar por encima del mínimo y ver cómo se acerca.'
                      : 'Paying only those minimums would take over 50 years, so I will not show you a false date. On the Dashboard you can try paying above the minimum and watch it move closer.'}
                </p>
              )}
            </>
          )}
          <div className="flex flex-wrap gap-3 mt-6">
            <button type="button" onClick={onDone}
              className="bg-amber-400 text-slate-900 font-bold px-5 py-3 rounded-xl">
              {es ? 'Ir a mi Dashboard' : 'Go to my Dashboard'}
            </button>
            <Link to="/cards" onClick={onDone}
              className="border border-cyan-300/50 text-cyan-300 font-semibold px-5 py-3 rounded-xl">
              {es ? 'Ver mis tarjetas' : 'See my cards'}
            </Link>
            <button type="button" onClick={() => setStep(2)} className="text-slate-300 px-4 py-3">
              ← {es ? 'Añadir otra' : 'Add another'}
            </button>
          </div>
        </>
      )}
    </section>
  )
}
