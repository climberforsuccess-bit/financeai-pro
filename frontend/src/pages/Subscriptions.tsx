import { useState, useEffect } from 'react'
import { supabase } from '../lib/supabase'
import { useLanguage } from '../context/LanguageContext'
import { useAuthStore } from '../stores/authStore'
import apiClient from '../services/apiClient'

interface Subscription {
  id: string
  profile_id: string
  card_id: string | null
  name: string
  amount: number
  billing_cycle: string
  category: string
  next_billing_date: string
  status: string
  created_at: string
  notify_days_before: number
  last_auto_charged: string | null
  currency: string
  payment_method: string | null
  notes: string | null
  auto_charge: boolean
  auto_charge_retry_count: number
  cancellation_reason: string | null
  billing_day: number | null
  updated_at: string
  shared_with: string | null
  my_share: number | null
}

interface FormData {
  name: string
  amount: string
  billing_cycle: string
  category: string
  next_billing_date: string
  status: string
  currency: string
  notify_days_before: string
  auto_charge: boolean
  payment_method: string
  notes: string
  shared_with: string
  my_share: string
  card_id: string
}

const initialForm: FormData = {
  name: '',
  amount: '',
  billing_cycle: 'monthly',
  category: 'other',
  next_billing_date: '',
  status: 'active',
  currency: 'USD',
  notify_days_before: '3',
  auto_charge: true,
  payment_method: 'credit_card',
  notes: '',
  shared_with: '',
  my_share: '',
  card_id: '',
}

/*
 * Lista curada de alternativas con precios verificados por búsqueda web el
 * 14-dic-2026 (precios US antes de impuestos). Fuentes:
 * - Netflix Standard con anuncios $8.99/mes, Standard $19.99, Premium $26.99
 *   (NerdWallet, actualizado 23-oct-2026; precios leídos en la página de
 *   Netflix el 10-dic-2026 según subscriptionpricesus.com). Netflix no
 *   ofrece plan anual.
 * - Spotify Premium Individual $12.99/mes, Duo $18.99, Family $21.99
 *   (página US de Spotify leída 10-dic-2026, subscriptionpricesus.com).
 * - Apple Music Individual $11.99/mes (apple.com, 17-jul-2026, vía
 *   customsubs.us verificado 6-nov-2026).
 * - Hulu con anuncios $12.49/mes y anual $124.99; Disney+ con anuncios
 *   $12.49/mes (help.hulu.com, sep-2026, vía customsubs.us 6-nov-2026).
 * - Google One 200 GB $2.99/mes o $29.99/año; 2 TB $9.99/mes o $99.99/año;
 *   iCloud+ 200 GB $2.99/mes, 2 TB $9.99/mes, sin plan anual
 *   (páginas oficiales revisadas 14-nov-2026, gigagone.com).
 * Si un precio no está en esta lista, no se sugiere: nada inventado.
 *
 * Gratis con anuncios, verificado 14-dic-2026: Tubi y Pluto TV siguen
 * gratis con anuncios, sin suscripción ni tarjeta (precios revisados
 * 7-dic-2026, goodlisticle.com). Pluto TV: 250+ canales en vivo
 * programados. Deportes en vivo gratis es MUY limitado: canales de
 * deportes y eventos grandes ocasionales de Fox en Tubi (Super Bowl LIX
 * 2025); los partidos semanales de liga casi nunca están
 * (goodlisticle.com, actualizado 11-dic-2026).
 */
interface CuratedAlternative {
  match: RegExp
  /** Solo sugerir si su equivalente mensual (parte propia) supera esto. */
  aboveMonthly: number
  altNameEs: string
  altNameEn: string
  altMonthly: number
}

const CURATED: CuratedAlternative[] = [
  { match: /netflix/i, aboveMonthly: 8.99, altNameEs: 'Netflix Standard con anuncios', altNameEn: 'Netflix Standard with ads', altMonthly: 8.99 },
  { match: /hulu/i, aboveMonthly: 12.49, altNameEs: 'Hulu con anuncios', altNameEn: 'Hulu with ads', altMonthly: 12.49 },
  { match: /disney/i, aboveMonthly: 12.49, altNameEs: 'Disney+ con anuncios', altNameEn: 'Disney+ with ads', altMonthly: 12.49 },
  { match: /spotify/i, aboveMonthly: 11.99, altNameEs: 'Apple Music Individual', altNameEn: 'Apple Music Individual', altMonthly: 11.99 },
]

/** Servicios verificados SIN plan anual: no sugerir anual genérico. */
const NO_ANNUAL = /netflix|spotify|apple music|icloud/i

interface Suggestion {
  subId: string
  subName: string
  kind: 'alternative' | 'annual' | 'share' | 'pause'
  textEs: string
  textEn: string
  yearlySaving: number
  estimate?: boolean
}

const money = (n: number) => `$${n.toFixed(2)}`

/** Equivalente mensual de TU parte (my_share manda sobre el monto total). */
function myMonthly(sub: Subscription): number {
  const base = sub.my_share != null ? Number(sub.my_share) : Number(sub.amount)
  if (sub.billing_cycle === 'weekly') return base * 4.33
  if (sub.billing_cycle === 'quarterly') return base / 3
  if (sub.billing_cycle === 'yearly') return base / 12
  return base
}

function parseLocalDate(value: string): Date {
  const [y, m, d] = value.slice(0, 10).split('-').map(Number)
  return new Date(y, (m || 1) - 1, d || 1)
}

function buildSuggestions(subs: Subscription[]): Suggestion[] {
  const active = subs.filter((s) => s.status === 'active')
  const out: Suggestion[] = []
  const norm = (x: string) => x.toLowerCase().replace(/[^a-z0-9]/g, '')

  // Categorías repetidas (dos streamings, dos nubes…)
  const byCategory = new Map<string, Subscription[]>()
  for (const s of active) {
    const list = byCategory.get(s.category) || []
    list.push(s)
    byCategory.set(s.category, list)
  }

  for (const sub of active) {
    const monthly = myMonthly(sub)
    const mine: Suggestion[] = []
    const isShared = !!sub.shared_with || sub.my_share != null

    // 1) Alternativa más barata verificada (solo si no es compartida:
    //    comparar tu parte contra el precio completo sería engañoso)
    if (!isShared) {
      for (const alt of CURATED) {
        if (alt.match.test(sub.name) && monthly > alt.aboveMonthly + 0.5) {
          const saving = (monthly - alt.altMonthly) * 12
          mine.push({
            subId: sub.id, subName: sub.name, kind: 'alternative', yearlySaving: saving,
            textEs: `Baja a ${alt.altNameEs} (${money(alt.altMonthly)}/mes, precio US verificado dic-2026) y ahorras ~${money(saving)} al año.`,
            textEn: `Switch to ${alt.altNameEn} (${money(alt.altMonthly)}/mo, US price verified Dec 2026) and save ~${money(saving)} a year.`,
          })
        }
      }
      // Spotify Duo: dos personas, mitad cada una
      if (/spotify/i.test(sub.name) && monthly > 9.5) {
        const saving = (monthly - 18.99 / 2) * 12
        mine.push({
          subId: sub.id, subName: sub.name, kind: 'share', yearlySaving: saving,
          textEs: `Spotify Duo cuesta $18.99/mes para dos (verificado dic-2026): compartido pagas ~$9.50 y ahorras ~${money(saving)} al año.`,
          textEn: `Spotify Duo is $18.99/mo for two (verified Dec 2026): shared you pay ~$9.50 and save ~${money(saving)} a year.`,
        })
      }
      // Google One anual verificado
      if (/google one|google drive/i.test(sub.name) && sub.billing_cycle === 'monthly') {
        const annual = monthly >= 9 ? 99.99 : monthly >= 2.5 ? 29.99 : null
        if (annual && monthly * 12 > annual + 1) {
          const saving = monthly * 12 - annual
          mine.push({
            subId: sub.id, subName: sub.name, kind: 'annual', yearlySaving: saving,
            textEs: `Google One anual cuesta ${money(annual)}/año (verificado nov-2026): ahorras ${money(saving)} al año vs mensual.`,
            textEn: `Google One annual is ${money(annual)}/yr (verified Nov 2026): you save ${money(saving)} a year vs monthly.`,
          })
        }
      }
      // Hulu anual verificado
      if (/hulu/i.test(sub.name) && sub.billing_cycle === 'monthly' && monthly >= 12 && monthly < 13) {
        const saving = monthly * 12 - 124.99
        if (saving > 1) {
          mine.push({
            subId: sub.id, subName: sub.name, kind: 'annual', yearlySaving: saving,
            textEs: `Hulu con anuncios anual cuesta $124.99/año (verificado sep-2026): ahorras ${money(saving)} al año vs mensual.`,
            textEn: `Hulu with ads annual is $124.99/yr (verified Sep 2026): you save ${money(saving)} a year vs monthly.`,
          })
        }
      }
    }

    // 2) Plan anual genérico (estimación a verificar, nunca precio confirmado)
    if (sub.billing_cycle === 'monthly' && monthly >= 5 && !NO_ANNUAL.test(sub.name)
        && !mine.some((s) => s.kind === 'annual')) {
      const saving = monthly * 2
      mine.push({
        subId: sub.id, subName: sub.name, kind: 'annual', yearlySaving: saving, estimate: true,
        textEs: `Revisa el plan anual: suele salir como 2 meses gratis; si es así ahorrarías ~${money(saving)} al año (estimación, verifícalo en el servicio).`,
        textEn: `Check the annual plan: it often works out to 2 months free; if so you'd save ~${money(saving)} a year (estimate, verify with the service).`,
      })
    }

    // 3) Compartir (streaming/música/entretenimiento sin compartir)
    if (!isShared && ['streaming', 'entertainment'].includes(sub.category) && monthly >= 8
        && !mine.some((s) => s.kind === 'share')) {
      const saving = monthly * 6
      mine.push({
        subId: sub.id, subName: sub.name, kind: 'share', yearlySaving: saving, estimate: true,
        textEs: `Si la compartes y pagas la mitad, ahorras ~${money(saving)} al año.`,
        textEn: `If you share it and pay half, you save ~${money(saving)} a year.`,
      })
    }

    // 4) Pausar: duplicada o categoría repetida
    const dup = active.some((o) => o.id !== sub.id && (
      norm(o.name) === norm(sub.name)
      || (Math.abs(Number(o.amount) - Number(sub.amount)) < 0.001 && o.category === sub.category)))
    const repeated = (byCategory.get(sub.category) || []).length >= 2
      && ['streaming', 'entertainment', 'cloud', 'software'].includes(sub.category)
    if (dup || repeated) {
      const saving = monthly * 12
      mine.push({
        subId: sub.id, subName: sub.name, kind: 'pause', yearlySaving: saving,
        textEs: dup
          ? `Parece duplicada: pausa o cancela una y ahorras ${money(saving)} al año.`
          : `Tienes más de una de esta categoría: pausa esta un mes y mira si la extrañas; serían ${money(saving)} al año.`,
        textEn: dup
          ? `Looks duplicated: pause or cancel one and save ${money(saving)} a year.`
          : `You have more than one in this category: pause this one for a month and see if you miss it; that's ${money(saving)} a year.`,
      })
    }

    // Máximo 2 por suscripción, las de mayor ahorro
    mine.sort((a, b) => b.yearlySaving - a.yearlySaving)
    out.push(...mine.slice(0, 2))
  }

  return out.sort((a, b) => b.yearlySaving - a.yearlySaving)
}

export default function Subscriptions() {
  const { language } = useLanguage()
  const es = language === 'es'
  const { user } = useAuthStore()
  const [subscriptions, setSubscriptions] = useState<Subscription[]>([])
  const [loading, setLoading] = useState(true)
  const [showForm, setShowForm] = useState(false)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [formData, setFormData] = useState<FormData>(initialForm)
  const [cards, setCards] = useState<any[]>([])
  // Qué ve el cliente en streaming: se PREGUNTA, no se infiere (Orledis).
  const [streamingUse, setStreamingUse] = useState<Record<string, string>>(() => {
    try { return JSON.parse(localStorage.getItem('financeai_streaming_use') || '{}') } catch { return {} }
  })
  const answerUse = (subId: string, use: string) => {
    const next = { ...streamingUse, [subId]: use }
    setStreamingUse(next)
    try { localStorage.setItem('financeai_streaming_use', JSON.stringify(next)) } catch { /* sin persistencia */ }
  }

  useEffect(() => {
    if (user?.id) {
      apiClient.post('/api/subscriptions/process-due', {})
        .catch(() => {})
        .finally(() => fetchSubscriptions())
      supabase.from('cards').select('*').eq('profile_id', user.id)
        .then(({ data }) => setCards((data || []).filter((c: any) => c.card_type !== 'debit')))
    } else {
      setLoading(false)
    }
  }, [user])

  const fetchSubscriptions = async () => {
    if (!user?.id) return
    setLoading(true)
    const { data, error } = await supabase
      .from('subscriptions')
      .select('*')
      .eq('profile_id', user.id)
      .order('next_billing_date', { ascending: true })
    if (!error && data) setSubscriptions(data)
    setLoading(false)
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!user?.id) return
    const payload = {
      profile_id: user.id,
      name: formData.name,
      amount: parseFloat(formData.amount),
      billing_cycle: formData.billing_cycle,
      category: formData.category,
      next_billing_date: formData.next_billing_date,
      status: formData.status,
      currency: formData.currency,
      notify_days_before: parseInt(formData.notify_days_before),
      auto_charge: formData.auto_charge,
      payment_method: formData.payment_method,
      notes: formData.notes || null,
      shared_with: formData.shared_with || null,
      my_share: formData.my_share ? parseFloat(formData.my_share) : null,
      card_id: formData.card_id || null,
    }
    if (editingId) {
      const { error } = await supabase.from('subscriptions').update(payload)
        .eq('id', editingId).eq('profile_id', user.id)
      if (!error) { fetchSubscriptions(); setEditingId(null); setFormData(initialForm); setShowForm(false) }
    } else {
      const { error } = await supabase.from('subscriptions').insert([payload])
      if (!error) { fetchSubscriptions(); setFormData(initialForm); setShowForm(false) }
    }
  }

  const handleEdit = (subscription: Subscription) => {
    setFormData({
      name: subscription.name,
      amount: subscription.amount.toString(),
      billing_cycle: subscription.billing_cycle,
      category: subscription.category,
      next_billing_date: subscription.next_billing_date,
      status: subscription.status,
      currency: subscription.currency,
      notify_days_before: subscription.notify_days_before.toString(),
      auto_charge: subscription.auto_charge,
      payment_method: subscription.payment_method || 'credit_card',
      notes: subscription.notes || '',
      shared_with: subscription.shared_with || '',
      my_share: subscription.my_share != null ? subscription.my_share.toString() : '',
      card_id: subscription.card_id || '',
    })
    setEditingId(subscription.id)
    setShowForm(true)
  }

  const handleDelete = async (id: string) => {
    if (!user?.id) return
    if (confirm(es ? '¿Eliminar suscripción?' : 'Delete subscription?')) {
      await supabase.from('subscriptions').delete().eq('id', id).eq('profile_id', user.id)
      fetchSubscriptions()
    }
  }

  // Pausar/reactivar: status 'paused' no se cobra (el cobro automático y el
  // cron solo procesan 'active'). Al reactivar, si la fecha ya pasó durante
  // la pausa, se avanza al próximo ciclo futuro: nada de cobros atrasados.
  const togglePause = async (sub: Subscription) => {
    if (!user?.id) return
    if (sub.status === 'active') {
      const { error } = await supabase.from('subscriptions')
        .update({ status: 'paused' }).eq('id', sub.id).eq('profile_id', user.id)
      if (!error) fetchSubscriptions()
    } else {
      let next = parseLocalDate(sub.next_billing_date)
      const today = new Date(); today.setHours(0, 0, 0, 0)
      const step = () => {
        if (sub.billing_cycle === 'weekly') next.setDate(next.getDate() + 7)
        else if (sub.billing_cycle === 'quarterly') next.setMonth(next.getMonth() + 3)
        else if (sub.billing_cycle === 'yearly' || sub.billing_cycle === 'annual') next.setFullYear(next.getFullYear() + 1)
        else next.setMonth(next.getMonth() + 1)
      }
      let guard = 0
      while (next < today && guard++ < 60) step()
      const p = (x: number) => String(x).padStart(2, '0')
      const nextStr = `${next.getFullYear()}-${p(next.getMonth() + 1)}-${p(next.getDate())}`
      const { error } = await supabase.from('subscriptions')
        .update({ status: 'active', next_billing_date: nextStr })
        .eq('id', sub.id).eq('profile_id', user.id)
      if (!error) fetchSubscriptions()
    }
  }

  const categoryLabels: Record<string, string> = {
    streaming: 'Streaming',
    software: 'Software',
    entertainment: es ? 'Entretenimiento' : 'Entertainment',
    fitness: 'Fitness',
    education: es ? 'Educación' : 'Education',
    cloud: es ? 'Nube' : 'Cloud',
    insurance: es ? 'Seguros' : 'Insurance',
    utilities: es ? 'Servicios' : 'Utilities',
    other: es ? 'Otro' : 'Other',
  }

  const billingCycleLabels: Record<string, string> = {
    weekly: es ? 'Semanal' : 'Weekly',
    monthly: es ? 'Mensual' : 'Monthly',
    quarterly: es ? 'Trimestral' : 'Quarterly',
    yearly: es ? 'Anual' : 'Yearly',
  }

  const daysUntil = (date: string) => {
    const today = new Date(); today.setHours(0, 0, 0, 0)
    return Math.round((parseLocalDate(date).getTime() - today.getTime()) / 86400000)
  }

  const active = subscriptions.filter((s) => s.status === 'active')
  const monthlyTotal = active.reduce((sum, s) => sum + myMonthly(s), 0)
  const yearlyTotal = monthlyTotal * 12
  const upcoming = active
    .filter((s) => { const d = daysUntil(s.next_billing_date); return d >= 0 && d <= 7 })
    .sort((a, b) => a.next_billing_date.localeCompare(b.next_billing_date))
  const suggestions = buildSuggestions(subscriptions)
  const topSuggestions = suggestions.slice(0, 5)
  // Ahorro potencial sin doble conteo: mejor sugerencia por suscripción
  const seen = new Set<string>()
  let potential = 0
  for (const s of suggestions) {
    if (!seen.has(s.subId)) { seen.add(s.subId); potential += s.yearlySaving }
  }
  const cardName = (id: string | null) => {
    const c = cards.find((x: any) => x.id === id)
    return c ? `${c.name}${c.last_four ? ` •••• ${c.last_four}` : ''}` : null
  }
  const isDup = (sub: Subscription) => {
    const norm = (x: string) => x.toLowerCase().replace(/[^a-z0-9]/g, '')
    return sub.status === 'active' && subscriptions.some((o) =>
      o.id !== sub.id && o.status === 'active' && (
        norm(o.name) === norm(sub.name)
        || (Math.abs(Number(o.amount) - Number(sub.amount)) < 0.001 && o.category === sub.category)))
  }

  if (loading) {
    return <div className="p-8 text-white">{es ? 'Cargando...' : 'Loading...'}</div>
  }

  return (
    <div className="p-4 sm:p-8 max-w-6xl mx-auto">
      <div className="flex flex-wrap justify-between items-center gap-3 mb-6">
        <h1 className="text-3xl sm:text-4xl font-bold text-white">
          {es ? '📅 Suscripciones' : '📅 Subscriptions'}
        </h1>
        <button
          onClick={() => { setShowForm(!showForm); setEditingId(null); setFormData(initialForm) }}
          className="bg-cyan-300 text-[#081426] font-bold px-4 py-2 rounded-lg hover:bg-cyan-200"
        >
          {es ? '+ Nueva Suscripción' : '+ New Subscription'}
        </button>
      </div>

      {/* HÉROE: mensual · anual (tu parte en compartidas) */}
      <div className="rounded-2xl border border-cyan-300/30 bg-gradient-to-br from-[#132c4f] to-[#081426] p-6 mb-6">
        <p className="text-xs uppercase tracking-widest text-slate-400">
          {es ? 'Tus suscripciones te cuestan (tu parte)' : 'Your subscriptions cost you (your share)'}
        </p>
        <p className="mt-2 text-4xl sm:text-5xl font-extrabold text-white">
          {money(monthlyTotal)}<span className="text-xl text-slate-300">{es ? ' al mes' : ' /mo'}</span>
          <span className="text-slate-500"> · </span>
          <span className="text-amber-300">{money(yearlyTotal)}</span>
          <span className="text-xl text-slate-300">{es ? ' al año' : ' /yr'}</span>
        </p>
        <p className="mt-2 text-sm text-slate-300">
          {active.length} {es ? 'activas' : 'active'}
          {potential > 0 && (
            <> · {es ? 'ahorro potencial detectado: ' : 'potential savings found: '}
              <span className="font-bold text-green-300">~{money(potential)}{es ? '/año' : '/yr'}</span></>
          )}
        </p>
      </div>

      {/* PRÓXIMOS COBROS: esta semana */}
      {upcoming.length > 0 && (
        <div className="rounded-2xl border border-white/10 bg-[#132c4f] p-5 mb-6">
          <h2 className="text-lg font-bold text-white mb-3">
            {es ? '⏰ Cobros esta semana' : '⏰ Charges this week'}
          </h2>
          <div className="space-y-2">
            {upcoming.map((sub) => {
              const d = daysUntil(sub.next_billing_date)
              const card = cardName(sub.card_id)
              return (
                <div key={sub.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-[#0d2242] px-4 py-3">
                  <div>
                    <p className="font-semibold text-white">{sub.name}</p>
                    <p className="text-xs text-slate-400">
                      {parseLocalDate(sub.next_billing_date).toLocaleDateString(es ? 'es' : 'en', { weekday: 'short', month: 'short', day: 'numeric' })}
                      {card ? ` · ${card}` : ''}
                      {sub.shared_with ? ` · ${es ? 'compartida con' : 'shared with'} ${sub.shared_with}` : ''}
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="font-bold text-white">
                      {money(sub.my_share != null ? Number(sub.my_share) : Number(sub.amount))}
                      {sub.my_share != null && <span className="text-xs font-normal text-cyan-300"> {es ? '(tu parte)' : '(your share)'}</span>}
                    </p>
                    <p className={`text-xs ${d <= 1 ? 'text-red-400' : d <= 3 ? 'text-amber-300' : 'text-slate-400'}`}>
                      {d === 0 ? (es ? 'hoy' : 'today') : d === 1 ? (es ? 'mañana' : 'tomorrow') : `${es ? 'en' : 'in'} ${d} ${es ? 'días' : 'days'}`}
                    </p>
                  </div>
                </div>
              )
            })}
          </div>
        </div>
      )}

      {/* SUGERENCIAS DE AHORRO */}
      {topSuggestions.length > 0 && (
        <div className="rounded-2xl border border-green-400/30 bg-[#132c4f] p-5 mb-6">
          <h2 className="text-lg font-bold text-white mb-1">
            {es ? '💡 Sugerencias de ahorro' : '💡 Savings suggestions'}
          </h2>
          <p className="text-xs text-slate-400 mb-3">
            {es
              ? 'Precios de alternativas verificados dic-2026 (US, antes de impuestos). Lo marcado como estimación, verifícalo en el servicio.'
              : 'Alternative prices verified Dec 2026 (US, before tax). Items marked as estimates: verify with the service.'}
          </p>
          <div className="space-y-2">
            {topSuggestions.map((s, i) => (
              <div key={`${s.subId}-${s.kind}-${i}`} className="rounded-xl bg-[#0d2242] px-4 py-3">
                <p className="text-sm text-slate-200">
                  <span className="font-semibold text-white">{s.subName}: </span>
                  {es ? s.textEs : s.textEn}
                  {s.estimate && (
                    <span className="ml-2 rounded-full bg-amber-400/15 border border-amber-400/40 px-2 py-0.5 text-xs font-semibold text-amber-300">
                      {es ? 'estimación' : 'estimate'}
                    </span>
                  )}
                </p>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* PREGUNTA DE USO: streaming — no inferir, preguntar */}
      {active.filter((s) => ['streaming', 'entertainment'].includes(s.category)).length > 0 && (
        <div className="rounded-2xl border border-white/10 bg-[#132c4f] p-5 mb-6">
          <h2 className="text-lg font-bold text-white mb-1">
            {es ? '🎬 Antes de sugerirte: ¿qué ves?' : '🎬 Before we suggest: what do you watch?'}
          </h2>
          <p className="text-xs text-slate-400 mb-3">
            {es
              ? 'No adivinamos tu uso. Dinos qué ves en cada servicio y te decimos la opción gratis o más barata, con la verdad de lo limitado.'
              : "We don't guess your usage. Tell us what you watch on each service and we'll name the free or cheaper option, honestly about its limits."}
          </p>
          <div className="space-y-4">
            {active.filter((s) => ['streaming', 'entertainment'].includes(s.category)).map((sub) => {
              const use = streamingUse[sub.id]
              const yearly = myMonthly(sub) * 12
              const options = [
                { key: 'movies', es: 'Películas y series', en: 'Movies & shows' },
                { key: 'live', es: 'Televisión en vivo', en: 'Live TV' },
                { key: 'sports', es: 'Deportes', en: 'Sports' },
                { key: 'everything', es: 'De todo', en: 'A bit of everything' },
              ]
              return (
                <div key={sub.id} className="rounded-xl bg-[#0d2242] px-4 py-3">
                  <p className="text-sm font-semibold text-white mb-2">
                    {sub.name} <span className="font-normal text-slate-400">· {money(myMonthly(sub))}{es ? '/mes' : '/mo'}</span>
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {options.map((o) => (
                      <button key={o.key} type="button" onClick={() => answerUse(sub.id, o.key)}
                        className={`rounded-full px-3 py-1.5 text-sm font-semibold border ${use === o.key ? 'bg-cyan-300 text-[#081426] border-cyan-300' : 'bg-transparent text-cyan-300 border-cyan-300/40 hover:bg-cyan-300/10'}`}>
                        {es ? o.es : o.en}
                      </button>
                    ))}
                  </div>
                  {use === 'movies' && (
                    <p className="mt-3 text-sm text-green-300">
                      {es
                        ? `Prueba Tubi: gratis con anuncios (verificado dic-2026), catálogo grande pero limitado y rotando; no esperes estrenos ni todo lo de ${sub.name}. Si te alcanza y cancelas, ahorras ${money(yearly)} al año.`
                        : `Try Tubi: free with ads (verified Dec 2026), a large but limited, rotating catalog; don't expect new releases or everything on ${sub.name}. If it's enough and you cancel, you save ${money(yearly)} a year.`}
                    </p>
                  )}
                  {use === 'live' && (
                    <p className="mt-3 text-sm text-green-300">
                      {es
                        ? `Prueba Pluto TV: gratis con anuncios (verificado dic-2026), 250+ canales en vivo programados como cable. La verdad: son canales con horario, no eliges cada programa a la carta. Si te alcanza y cancelas, ahorras ${money(yearly)} al año.`
                        : `Try Pluto TV: free with ads (verified Dec 2026), 250+ scheduled live channels like cable. Honestly: they're scheduled channels, you don't pick every show on demand. If it's enough and you cancel, you save ${money(yearly)} a year.`}
                    </p>
                  )}
                  {use === 'sports' && (
                    <p className="mt-3 text-sm text-amber-300">
                      {es
                        ? `La verdad: deportes en vivo gratis es muy limitado. Pluto TV y Tubi tienen canales de deportes y Tubi pasa eventos grandes ocasionales de Fox, pero los partidos semanales de tu liga casi nunca están gratis. No canceles ${sub.name} esperando lo mismo gratis; si es fuera de temporada, pausarla sí ahorra ${money(myMonthly(sub))} por mes pausado.`
                        : `Honestly: free live sports is very limited. Pluto TV and Tubi have sports channels and Tubi carries occasional big Fox events, but your league's weekly games are almost never free. Don't cancel ${sub.name} expecting the same for free; in the off-season, pausing does save ${money(myMonthly(sub))} per paused month.`}
                    </p>
                  )}
                  {use === 'everything' && (
                    <p className="mt-3 text-sm text-green-300">
                      {es
                        ? `Combina Tubi (películas) + Pluto TV (canales en vivo): ambos gratis con anuncios (verificado dic-2026). La verdad: catálogo limitado y rotando, y deportes en vivo muy limitado; no reemplaza todo lo de ${sub.name}. Si con eso te alcanza y cancelas, ahorras ${money(yearly)} al año; si no, revisa el plan con anuncios más barato en las sugerencias de arriba.`
                        : `Combine Tubi (movies) + Pluto TV (live channels): both free with ads (verified Dec 2026). Honestly: a limited, rotating catalog and very limited live sports; it won't replace everything on ${sub.name}. If that's enough and you cancel, you save ${money(yearly)} a year; if not, check the cheaper ad plan in the suggestions above.`}
                    </p>
                  )}
                </div>
              )
            })}
          </div>
        </div>
      )}

      {showForm && (
        <div className="bg-[#132c4f] rounded-lg shadow p-6 mb-8">
          <h2 className="text-2xl font-bold mb-4 text-white">
            {editingId
              ? es ? 'Editar Suscripción' : 'Edit Subscription'
              : es ? 'Nueva Suscripción' : 'New Subscription'}
          </h2>
          <form onSubmit={handleSubmit} className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <input type="text" placeholder={es ? 'Nombre' : 'Name'} value={formData.name}
              onChange={(e) => setFormData({ ...formData, name: e.target.value })}
              className="border rounded px-3 py-2" required />
            <input type="number" step="0.01" placeholder={es ? 'Monto' : 'Amount'} value={formData.amount}
              onChange={(e) => setFormData({ ...formData, amount: e.target.value })}
              className="border rounded px-3 py-2" required />
            <select value={formData.billing_cycle}
              onChange={(e) => setFormData({ ...formData, billing_cycle: e.target.value })}
              className="border rounded px-3 py-2">
              {Object.entries(billingCycleLabels).map(([key, label]) => (
                <option key={key} value={key}>{label}</option>
              ))}
            </select>
            <select value={formData.category}
              onChange={(e) => setFormData({ ...formData, category: e.target.value })}
              className="border rounded px-3 py-2">
              <option value="">{es ? 'Categoría' : 'Category'}</option>
              {Object.entries(categoryLabels).map(([key, label]) => (
                <option key={key} value={key}>{label}</option>
              ))}
            </select>
            <input type="date" value={formData.next_billing_date}
              onChange={(e) => setFormData({ ...formData, next_billing_date: e.target.value })}
              className="border rounded px-3 py-2" required />
            <select value={formData.currency}
              onChange={(e) => setFormData({ ...formData, currency: e.target.value })}
              className="border rounded px-3 py-2">
              <option value="USD">USD</option>
              <option value="MXN">MXN</option>
              <option value="COP">COP</option>
              <option value="ARS">ARS</option>
              <option value="CLP">CLP</option>
            </select>
            <input type="number" placeholder={es ? 'Notificar días antes' : 'Notify days before'}
              value={formData.notify_days_before}
              onChange={(e) => setFormData({ ...formData, notify_days_before: e.target.value })}
              className="border rounded px-3 py-2" />
            <input type="text" placeholder={es ? 'Compartida con (opcional)' : 'Shared with (optional)'}
              value={formData.shared_with}
              onChange={(e) => setFormData({ ...formData, shared_with: e.target.value })}
              className="border rounded px-3 py-2" />
            <input type="number" step="0.01" placeholder={es ? 'Tu parte del pago (opcional)' : 'Your share (optional)'}
              value={formData.my_share}
              onChange={(e) => setFormData({ ...formData, my_share: e.target.value })}
              className="border rounded px-3 py-2" />
            <select value={formData.card_id}
              onChange={(e) => setFormData({ ...formData, card_id: e.target.value })}
              className="border rounded px-3 py-2">
              <option value="">{es ? '¿Con cuál tarjeta se paga?' : 'Which card pays it?'}</option>
              {cards.map((c: any) => (
                <option key={c.id} value={c.id}>
                  {c.name}{c.last_four ? ` •••• ${c.last_four}` : ''}
                </option>
              ))}
            </select>
            <textarea placeholder={es ? 'Notas' : 'Notes'} value={formData.notes}
              onChange={(e) => setFormData({ ...formData, notes: e.target.value })}
              className="border rounded px-3 py-2 md:col-span-2" rows={2} />
            <label className="flex items-center gap-2 col-span-1 md:col-span-2 text-slate-200">
              <input type="checkbox" checked={formData.auto_charge}
                onChange={(e) => setFormData({ ...formData, auto_charge: e.target.checked })} />
              {es ? 'Cobro automático' : 'Auto charge'}
            </label>
            <div className="md:col-span-2 flex gap-4">
              <button type="submit" className="bg-green-600 text-white px-4 py-2 rounded-lg hover:bg-green-700">
                {es ? 'Guardar' : 'Save'}
              </button>
              <button type="button"
                onClick={() => { setShowForm(false); setEditingId(null); setFormData(initialForm) }}
                className="bg-gray-400 text-white px-4 py-2 rounded-lg">
                {es ? 'Cancelar' : 'Cancel'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* LISTA COMPACTA */}
      {subscriptions.length === 0 ? (
        <div className="bg-[#132c4f] rounded-lg shadow p-6 text-center text-slate-400">
          {es ? 'Sin suscripciones todavía' : 'No subscriptions yet'}
        </div>
      ) : (
        <div className="space-y-2">
          {subscriptions.map((sub) => {
            const d = daysUntil(sub.next_billing_date)
            const card = cardName(sub.card_id)
            const subSuggestions = suggestions.filter((s) => s.subId === sub.id)
            return (
              <div key={sub.id} className="rounded-2xl border border-white/10 bg-[#132c4f] px-4 py-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="font-semibold text-white">
                      {sub.name}
                      {isDup(sub) && (
                        <span className="ml-2 rounded-full bg-amber-400/15 border border-amber-400/40 px-2 py-0.5 text-xs font-semibold text-amber-300">
                          {es ? 'Posible duplicada' : 'Possible duplicate'}
                        </span>
                      )}
                      {sub.shared_with && (
                        <span className="ml-2 rounded-full bg-green-400/15 px-2 py-0.5 text-xs font-semibold text-green-300">
                          {es ? 'Compartida con' : 'Shared with'} {sub.shared_with}
                        </span>
                      )}
                      {sub.status !== 'active' && (
                        <span className="ml-2 rounded-full bg-[#12294d] px-2 py-0.5 text-xs font-semibold text-slate-300">
                          {sub.status === 'paused' ? (es ? '⏸️ Pausada' : '⏸️ Paused') : sub.status}
                        </span>
                      )}
                    </p>
                    <p className="text-xs text-slate-400">
                      {categoryLabels[sub.category] || sub.category}
                      {' · '}{billingCycleLabels[sub.billing_cycle] || sub.billing_cycle}
                      {card ? ` · ${card}` : ''}
                      {' · '}{es ? 'próximo cobro' : 'next charge'}{' '}
                      {parseLocalDate(sub.next_billing_date).toLocaleDateString(es ? 'es' : 'en', { month: 'short', day: 'numeric' })}
                      {sub.status === 'active' && (
                        <span className={d <= 0 ? ' text-red-400' : d <= 3 ? ' text-amber-300' : ' text-slate-400'}>
                          {' '}({d <= 0 ? (es ? 'vencido' : 'overdue') : d === 1 ? (es ? 'mañana' : 'tomorrow') : `${es ? 'en' : 'in'} ${d} ${es ? 'días' : 'days'}`})
                        </span>
                      )}
                    </p>
                  </div>
                  <div className="flex items-center gap-3">
                    <div className="text-right">
                      <p className="font-bold text-white">{sub.currency} {Number(sub.amount).toFixed(2)}</p>
                      {sub.my_share != null && (
                        <p className="text-xs text-cyan-300">{es ? 'tu parte' : 'your share'}: {money(Number(sub.my_share))}</p>
                      )}
                      <p className="text-xs text-slate-400">≈ {money(myMonthly(sub))}{es ? '/mes' : '/mo'} · {money(myMonthly(sub) * 12)}{es ? '/año' : '/yr'}</p>
                    </div>
                    <button onClick={() => togglePause(sub)} className="text-amber-300 hover:text-amber-100 font-semibold text-sm whitespace-nowrap">
                      {sub.status === 'active' ? (es ? '⏸️ Pausar' : '⏸️ Pause') : (es ? '▶️ Reactivar' : '▶️ Resume')}
                    </button>
                    <button onClick={() => handleEdit(sub)} className="text-cyan-300 hover:text-cyan-100 font-semibold" aria-label={es ? 'Editar' : 'Edit'}>✏️</button>
                    <button onClick={() => handleDelete(sub.id)} className="text-red-400 hover:text-red-300 font-semibold" aria-label={es ? 'Eliminar' : 'Delete'}>🗑️</button>
                  </div>
                </div>
                {subSuggestions.length > 0 && (
                  <div className="mt-2 space-y-1">
                    {subSuggestions.map((s, i) => (
                      <p key={`${s.kind}-${i}`} className="text-xs text-green-300">
                        💡 {es ? s.textEs : s.textEn}
                        {s.estimate && <span className="text-amber-300"> ({es ? 'estimación' : 'estimate'})</span>}
                      </p>
                    ))}
                  </div>
                )}
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
