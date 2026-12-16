import { useState, useEffect, useMemo } from 'react'
import { supabase } from '../lib/supabase'
import { useLanguage } from '../context/LanguageContext'
import { useAuthStore } from '../stores/authStore'
import apiClient from '../services/apiClient'
import FreedMinimumSelector from '../components/FreedMinimumSelector'
import { useFreedMinimumChoice } from '../lib/freedMinimum'
import { dismissSuggestion, markContributed, setReminder, useDismissedSuggestions, useGoalReminders } from '../lib/goalReminders'

interface Goal {
  id: string
  profile_id: string
  name: string
  target_amount: number
  current_amount: number
  deadline: string
  category: string
  status: string
  currency: string
  is_recurring: boolean
  recurrence_frequency: string | null
  created_at: string
  updated_at: string
}

interface FormData {
  name: string
  target_amount: string
  current_amount: string
  deadline: string
  category: string
  status: string
  currency: string
  is_recurring: boolean
  recurrence_frequency: string
}

const initialForm: FormData = {
  name: '', target_amount: '', current_amount: '', deadline: '', category: '',
  status: 'active', currency: 'USD', is_recurring: false, recurrence_frequency: '',
}

interface AttackDebt { name: string; balance: number; apr: number; minimum: number }

export default function Goals() {
  const { language } = useLanguage()
  const es = language === 'es'
  const { user } = useAuthStore()
  const [goals, setGoals] = useState<Goal[]>([])
  const [attack, setAttack] = useState<AttackDebt | null>(null)
  const [loading, setLoading] = useState(true)
  const [showForm, setShowForm] = useState(false)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [formData, setFormData] = useState<FormData>(initialForm)
  const [contrib, setContrib] = useState<Record<string, string>>({})
  // La app no asume que el mínimo liberado va a la meta: decide la persona.
  const [freedChoice, setFreedChoice] = useFreedMinimumChoice()
  const [floor, setFloor] = useState<{ total: number; missing: string[]; hasItems: boolean; monthIncome: number } | null>(null)
  const dismissed = useDismissedSuggestions()
  const reminders = useGoalReminders()
  const [reminderForm, setReminderForm] = useState<Record<string, { amount: string; day: string }>>({})

  useEffect(() => {
    if (user?.id) { fetchGoals(); fetchAttack() } else setLoading(false)
  }, [user])

  const fetchGoals = async () => {
    if (!user?.id) return
    setLoading(true)
    const { data, error } = await supabase.from('goals').select('*')
      .eq('profile_id', user.id).order('created_at', { ascending: false })
    if (!error && data) setGoals(data)
    setLoading(false)
  }

  // Deuda #1 del orden de ataque (avalancha) con mínimo real, para conectar frentes.
  const fetchAttack = async () => {
    try {
      const [debtsRes, cardsRes, txRes] = await Promise.all([
        apiClient.get('/api/debts'), apiClient.get('/api/cards'),
        apiClient.get('/api/transactions').catch(() => ({ data: { data: [] } })),
      ])
      const manual = (debtsRes.data.data || [])
        .filter((d: any) => !d.card_id && Number(d.current_balance) > 0)
        .map((d: any) => ({ name: d.name, balance: Number(d.current_balance), apr: Number(d.interest_rate) || 0, minimum: Number(d.minimum_payment) || 0 }))
      const cards = (cardsRes.data.data || [])
        .filter((c: any) => c.card_type === 'credit' && Number(c.balance) > 0)
        .map((c: any) => ({ name: c.name || c.bank, balance: Number(c.balance), apr: Number(c.apr) || 0, minimum: Number(c.minimum_payment) || 0 }))
      const ordered = [...manual, ...cards]
        .filter(d => d.minimum > 0)
        .sort((a, b) => b.apr - a.apr || b.balance * b.apr - a.balance * a.apr)
      setAttack(ordered[0] || null)
      const all = [...manual, ...cards]
      const now = new Date()
      const monthKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`
      const monthIncome = (txRes.data.data || [])
        .filter((tx: any) => tx.type === 'income' && tx.date && String(tx.date).slice(0, 7) === monthKey)
        .reduce((sum: number, tx: any) => sum + (Number(tx.amount) || 0), 0)
      setFloor({
        total: all.reduce((sum, d) => sum + d.minimum, 0),
        missing: all.filter(d => d.minimum <= 0).map(d => d.name),
        hasItems: all.length > 0,
        monthIncome,
      })
    } catch { setAttack(null); setFloor(null) }
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!user?.id) return
    const payload = {
      profile_id: user.id, name: formData.name,
      target_amount: parseFloat(formData.target_amount),
      current_amount: parseFloat(formData.current_amount) || 0,
      deadline: formData.deadline || null, category: formData.category,
      status: formData.status, currency: formData.currency,
      is_recurring: formData.is_recurring,
      recurrence_frequency: formData.is_recurring ? formData.recurrence_frequency : null,
    }
    const { error } = editingId
      ? await supabase.from('goals').update(payload).eq('id', editingId).eq('profile_id', user.id)
      : await supabase.from('goals').insert([payload])
    if (!error) { fetchGoals(); setEditingId(null); setFormData(initialForm); setShowForm(false) }
  }

  const handleEdit = (goal: Goal) => {
    setFormData({
      name: goal.name, target_amount: goal.target_amount.toString(),
      current_amount: goal.current_amount.toString(), deadline: goal.deadline?.slice(0, 10) || '',
      category: goal.category, status: goal.status, currency: goal.currency,
      is_recurring: goal.is_recurring, recurrence_frequency: goal.recurrence_frequency || '',
    })
    setEditingId(goal.id); setShowForm(true)
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  const handleDelete = async (id: string) => {
    if (!user?.id) return
    if (confirm(es ? '¿Eliminar meta?' : 'Delete goal?')) {
      await supabase.from('goals').delete().eq('id', id).eq('profile_id', user.id)
      fetchGoals()
    }
  }

  const handleContribute = async (goal: Goal) => {
    const amount = parseFloat(contrib[goal.id] || '')
    if (!user?.id || !(amount > 0)) return
    const next = Number(goal.current_amount) + amount
    await supabase.from('goals')
      .update({ current_amount: next, status: next >= Number(goal.target_amount) ? 'completed' : goal.status })
      .eq('id', goal.id).eq('profile_id', user.id)
    setContrib({ ...contrib, [goal.id]: '' })
    markContributed(goal.id)
    fetchGoals()
  }

  const money = (n: number, cur = 'USD') =>
    `${cur === 'USD' ? '$' : cur + ' '}${n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
  const monthLabel = (d: Date) =>
    d.toLocaleDateString(es ? 'es-US' : 'en-US', { month: 'long', year: 'numeric' })
  const parseDate = (s: string) => {
    const [y, m, d] = (s || '').slice(0, 10).split('-').map(Number)
    return y ? new Date(y, m - 1, d) : new Date(s)
  }

  // Motor de ritmo: necesario vs actual, sin inventar historial.
  const pace = (goal: Goal) => {
    const target = Number(goal.target_amount), current = Number(goal.current_amount)
    const remaining = Math.max(target - current, 0)
    const deadline = goal.deadline ? parseDate(goal.deadline) : null
    const daysLeft = deadline ? Math.ceil((deadline.getTime() - Date.now()) / 86400000) : null
    const monthsLeft = daysLeft !== null && daysLeft > 0 ? daysLeft / 30.44 : null
    const neededMonthly = monthsLeft ? remaining / monthsLeft : null
    const created = goal.created_at ? new Date(goal.created_at) : null
    const weeksElapsed = created ? (Date.now() - created.getTime()) / (7 * 86400000) : 0
    const currentMonthly = current > 0 && weeksElapsed >= 1 ? (current / weeksElapsed) * (52 / 12) : null
    const projected = currentMonthly && currentMonthly > 0 && remaining > 0
      ? new Date(Date.now() + (remaining / currentMonthly) * 30.44 * 86400000) : null
    const extraNeeded = neededMonthly !== null && currentMonthly !== null
      ? Math.max(neededMonthly - currentMonthly, 0) : null
    const onTrack = projected && deadline ? projected <= deadline : null
    return { remaining, deadline, daysLeft, neededMonthly, currentMonthly, projected, extraNeeded, onTrack }
  }

  const active = goals.filter(g => Number(g.current_amount) < Number(g.target_amount) && g.status !== 'completed')
  const completed = goals.filter(g => Number(g.current_amount) >= Number(g.target_amount) || g.status === 'completed')
  const hero = useMemo(() => {
    if (!active.length) return null
    return [...active].sort((a, b) =>
      (Number(b.current_amount) / Number(b.target_amount)) - (Number(a.current_amount) / Number(a.target_amount)))[0]
  }, [goals])

  // Conexión con deuda: si el mínimo de la deuda #1 fuera a la meta héroe.
  const debtBoost = useMemo(() => {
    if (!hero || !attack) return null
    const p = pace(hero)
    if (p.remaining <= 0) return null
    const baseMonthly = p.currentMonthly || 0
    const withBoost = baseMonthly + attack.minimum
    const monthsWith = p.remaining / withBoost
    const dateWith = new Date(Date.now() + monthsWith * 30.44 * 86400000)
    const monthsBase = baseMonthly > 0 ? p.remaining / baseMonthly : null
    return { dateWith, monthsSaved: monthsBase !== null ? monthsBase - monthsWith : null }
  }, [hero, attack, goals])

  const categoryLabels: Record<string, string> = {
    emergency_fund: es ? 'Fondo de Emergencia' : 'Emergency Fund',
    vacation: es ? 'Vacaciones' : 'Vacation', education: es ? 'Educación' : 'Education',
    home: es ? 'Casa' : 'Home', car: es ? 'Auto' : 'Car',
    investment: es ? 'Inversión' : 'Investment', other: es ? 'Otro' : 'Other',
  }

  const paceLine = (goal: Goal) => {
    const p = pace(goal)
    if (p.remaining <= 0) return null
    if (p.projected && p.currentMonthly !== null) {
      return (
        <p className={p.onTrack === false ? 'text-amber-300' : 'text-green-300'}>
          {es ? 'A este paso llegas en' : 'At this pace you reach it in'}{' '}
          <b className="inline-block first-letter:uppercase">{monthLabel(p.projected)}</b>
          {p.deadline && <> ({es ? 'tu fecha' : 'your date'}: {p.deadline.toLocaleDateString(es ? 'es-US' : 'en-US')})</>}
          {p.extraNeeded !== null && p.extraNeeded > 0.5 && (
            <>. {es ? 'Para llegar en tu fecha necesitas' : 'To hit your date you need'}{' '}
              <b>{money(p.extraNeeded, goal.currency)}/{es ? 'mes' : 'mo'}</b> {es ? 'más' : 'more'}.</>
          )}
          {p.onTrack && <> {es ? 'Vas en camino ✅' : 'On track ✅'}</>}
        </p>
      )
    }
    if (p.neededMonthly !== null) {
      return (
        <p className="text-cyan-200">
          {es ? 'Ritmo necesario para tu fecha' : 'Pace needed for your date'}:{' '}
          <b>{money(p.neededMonthly, goal.currency)}/{es ? 'mes' : 'mo'}</b>
          {' · '}{es ? 'te faltan' : 'remaining'} {money(p.remaining, goal.currency)}
        </p>
      )
    }
    return <p className="text-slate-300">{es ? 'Te faltan' : 'Remaining'} {money(p.remaining, goal.currency)}</p>
  }

  const goalCard = (goal: Goal, big = false) => {
    const pct = Math.min((Number(goal.current_amount) / Number(goal.target_amount)) * 100, 100)
    return (
      <div key={goal.id} className={`bg-[#132c4f] rounded-2xl shadow p-5 ${big ? 'border border-cyan-300/40' : ''}`}>
        <div className="flex justify-between items-start gap-2">
          <div>
            <h3 className={`${big ? 'text-2xl' : 'text-lg'} font-bold text-white`}>{goal.name}</h3>
            <p className="text-sm text-slate-400">{categoryLabels[goal.category] || goal.category}</p>
          </div>
          <div className="flex gap-2 shrink-0">
            <button onClick={() => handleEdit(goal)} aria-label={es ? 'Editar' : 'Edit'} className="text-cyan-300">✏️</button>
            <button onClick={() => handleDelete(goal.id)} aria-label={es ? 'Eliminar' : 'Delete'} className="text-red-400">🗑️</button>
          </div>
        </div>
        <div className="mt-4 flex justify-between text-sm">
          <span className="text-slate-200">{money(Number(goal.current_amount), goal.currency)} / {money(Number(goal.target_amount), goal.currency)}</span>
          <span className="font-bold text-white">{pct.toFixed(0)}%</span>
        </div>
        <div className="w-full bg-[#1a3560] rounded-full h-3 mt-1">
          <div className="bg-cyan-400 h-3 rounded-full transition-all" style={{ width: `${pct}%` }} />
        </div>
        <div className="mt-3 text-sm space-y-1">{paceLine(goal)}</div>
        <div className="mt-4 flex gap-2">
          <input type="number" step="0.01" min="0" inputMode="decimal"
            placeholder={es ? 'Aportar $' : 'Add $'}
            value={contrib[goal.id] || ''}
            onChange={(e) => setContrib({ ...contrib, [goal.id]: e.target.value })}
            className="w-28 bg-[#0d2242] border border-slate-600 rounded px-3 py-2 text-white" />
          <button onClick={() => handleContribute(goal)}
            className="bg-green-600 text-white px-4 py-2 rounded-lg hover:bg-green-700">
            {es ? 'Aportar' : 'Add'}
          </button>
        </div>
        {(() => {
          const r = reminders[goal.id]
          const f = reminderForm[goal.id]
          if (r && !f) return (
            <p className="mt-3 text-xs text-slate-400">
              🔔 {es ? `Recordatorio: aportar ${money(r.amount, goal.currency)} el día ${r.day} de cada mes (guardado en este dispositivo).`
                     : `Reminder: add ${money(r.amount, goal.currency)} on day ${r.day} each month (saved on this device).`}{' '}
              <button className="text-cyan-300" onClick={() => setReminderForm({ ...reminderForm, [goal.id]: { amount: String(r.amount), day: String(r.day) } })}>
                {es ? 'Cambiar' : 'Change'}
              </button>{' '}
              <button className="text-red-400" onClick={() => setReminder(goal.id, null)}>
                {es ? 'Quitar' : 'Remove'}
              </button>
            </p>
          )
          if (!f) return (
            <button className="mt-3 text-xs text-cyan-300"
              onClick={() => setReminderForm({ ...reminderForm, [goal.id]: { amount: '', day: '' } })}>
              🔔 {es ? 'Recordarme aportar' : 'Remind me to add'}
            </button>
          )
          return (
            <div className="mt-3 flex flex-wrap items-center gap-2 text-xs">
              <span className="text-slate-300">{es ? 'Recordarme aportar' : 'Remind me to add'}</span>
              <input type="number" min="0" step="0.01" inputMode="decimal" placeholder="$"
                value={f.amount} aria-label={es ? 'Monto del recordatorio' : 'Reminder amount'}
                onChange={(e) => setReminderForm({ ...reminderForm, [goal.id]: { ...f, amount: e.target.value } })}
                className="w-24 bg-[#0d2242] border border-slate-600 rounded px-2 py-1.5 text-white" />
              <span className="text-slate-300">{es ? 'el día' : 'on day'}</span>
              <input type="number" min="1" max="31" inputMode="numeric" placeholder="1-31"
                value={f.day} aria-label={es ? 'Día del mes' : 'Day of month'}
                onChange={(e) => setReminderForm({ ...reminderForm, [goal.id]: { ...f, day: e.target.value } })}
                className="w-20 bg-[#0d2242] border border-slate-600 rounded px-2 py-1.5 text-white" />
              <button className="bg-cyan-700 text-white px-3 py-1.5 rounded-lg"
                onClick={() => {
                  const amount = parseFloat(f.amount), day = parseInt(f.day, 10)
                  if (!(amount > 0) || !(day >= 1 && day <= 31)) return
                  setReminder(goal.id, { amount, day, lastContribMonth: r?.lastContribMonth ?? null })
                  const next = { ...reminderForm }; delete next[goal.id]; setReminderForm(next)
                }}>
                {es ? 'Guardar' : 'Save'}
              </button>
              <button className="text-slate-400"
                onClick={() => { const next = { ...reminderForm }; delete next[goal.id]; setReminderForm(next) }}>
                {es ? 'Cancelar' : 'Cancel'}
              </button>
              <span className="w-full text-slate-500">
                {es ? 'Tú fijas monto y día; la app no asume ninguno. Se guarda en este dispositivo.'
                    : 'You set the amount and day; the app assumes neither. Saved on this device.'}
              </span>
            </div>
          )
        })()}
      </div>
    )
  }

  if (loading) return <div className="p-8 text-slate-300">{es ? 'Cargando...' : 'Loading...'}</div>

  return (
    <div className="p-4 sm:p-8 max-w-6xl mx-auto">
      <div className="flex justify-between items-center mb-6 gap-3">
        <h1 className="text-3xl sm:text-4xl font-bold text-white">🎯 {es ? 'Metas' : 'Goals'}</h1>
        <button onClick={() => { setShowForm(!showForm); setEditingId(null); setFormData(initialForm) }}
          className="bg-blue-600 text-white px-4 py-2 rounded-lg hover:bg-blue-700 shrink-0">
          {es ? '+ Nueva Meta' : '+ New Goal'}
        </button>
      </div>

      {showForm && (
        <div className="bg-[#132c4f] rounded-2xl shadow p-6 mb-8">
          <h2 className="text-2xl font-bold mb-4 text-white">
            {editingId ? (es ? 'Editar Meta' : 'Edit Goal') : (es ? 'Nueva Meta' : 'New Goal')}
          </h2>
          <form onSubmit={handleSubmit} className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <input type="text" placeholder={es ? 'Nombre' : 'Name'} value={formData.name}
              onChange={(e) => setFormData({ ...formData, name: e.target.value })}
              className="border rounded px-3 py-2 bg-[#0d2242] text-white" required />
            <input type="number" step="0.01" placeholder={es ? 'Monto Meta' : 'Target Amount'} value={formData.target_amount}
              onChange={(e) => setFormData({ ...formData, target_amount: e.target.value })}
              className="border rounded px-3 py-2 bg-[#0d2242] text-white" required />
            <input type="number" step="0.01" placeholder={es ? 'Monto Actual' : 'Current Amount'} value={formData.current_amount}
              onChange={(e) => setFormData({ ...formData, current_amount: e.target.value })}
              className="border rounded px-3 py-2 bg-[#0d2242] text-white" />
            <input type="date" value={formData.deadline}
              onChange={(e) => setFormData({ ...formData, deadline: e.target.value })}
              className="border rounded px-3 py-2 bg-[#0d2242] text-white" />
            <select value={formData.category} onChange={(e) => setFormData({ ...formData, category: e.target.value })}
              className="border rounded px-3 py-2 bg-[#0d2242] text-white" required>
              <option value="">{es ? 'Categoría' : 'Category'}</option>
              {Object.entries(categoryLabels).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
            </select>
            <select value={formData.currency} onChange={(e) => setFormData({ ...formData, currency: e.target.value })}
              className="border rounded px-3 py-2 bg-[#0d2242] text-white">
              {['USD', 'MXN', 'COP', 'ARS', 'CLP'].map(c => <option key={c} value={c}>{c}</option>)}
            </select>
            <label className="flex items-center gap-2 md:col-span-2 text-slate-200">
              <input type="checkbox" checked={formData.is_recurring}
                onChange={(e) => setFormData({ ...formData, is_recurring: e.target.checked })} />
              {es ? 'Recurrente' : 'Recurring'}
            </label>
            {formData.is_recurring && (
              <select value={formData.recurrence_frequency}
                onChange={(e) => setFormData({ ...formData, recurrence_frequency: e.target.value })}
                className="border rounded px-3 py-2 bg-[#0d2242] text-white">
                <option value="">{es ? 'Frecuencia' : 'Frequency'}</option>
                <option value="weekly">{es ? 'Semanal' : 'Weekly'}</option>
                <option value="monthly">{es ? 'Mensual' : 'Monthly'}</option>
                <option value="yearly">{es ? 'Anual' : 'Yearly'}</option>
              </select>
            )}
            <div className="md:col-span-2 flex gap-4">
              <button type="submit" className="bg-green-600 text-white px-4 py-2 rounded-lg hover:bg-green-700">
                {es ? 'Guardar' : 'Save'}
              </button>
              <button type="button" onClick={() => { setShowForm(false); setEditingId(null); setFormData(initialForm) }}
                className="bg-slate-600 text-white px-4 py-2 rounded-lg">
                {es ? 'Cancelar' : 'Cancel'}
              </button>
            </div>
          </form>
        </div>
      )}


      {(() => {
        if (!floor || (!floor.hasItems && floor.monthIncome <= 0)) return null
        const hasEmergency = active.some(g => /emergencia|emergency/i.test(g.name) || g.category === 'emergency_fund')
        if (hasEmergency) return null
        const months = [1, 3, 6, 12]
        const visible = months.filter(m => !dismissed.includes(`emergency-${m}`))
        if (floor.missing.length === 0 && floor.total > 0 && visible.length === 0) return null
        return (
          <section className="bg-[#0d2242] border border-cyan-300/30 rounded-2xl p-5 mb-6">
            <h2 className="text-lg font-bold text-cyan-200 mb-1">💡 {es ? 'Metas sugeridas para ti' : 'Suggested goals for you'}</h2>
            {floor.total > 0 && floor.missing.length === 0 ? (
              <>
                <p className="text-slate-200 text-sm mb-4">
                  {es
                    ? <>Tu piso mensual —tus pagos mínimos— es <b>{money(floor.total)}/mes</b>. Un fondo de emergencia se mide en meses de ese piso. La app sugiere; tú decides si creas alguna y por cuánto.</>
                    : <>Your monthly floor —your minimum payments— is <b>{money(floor.total)}/mo</b>. An emergency fund is measured in months of that floor. The app suggests; you decide whether to create one and for how much.</>}
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                  {visible.map(m => {
                    const amount = Math.round(floor.total * m)
                    const label = m === 12
                      ? (es ? 'Fondo de emergencia · 1 año' : 'Emergency fund · 1 year')
                      : (es ? `Fondo de emergencia · ${m} ${m === 1 ? 'mes' : 'meses'}` : `Emergency fund · ${m} ${m === 1 ? 'month' : 'months'}`)
                    return (
                      <div key={m} className="bg-[#132c4f] rounded-xl p-4">
                        <p className="text-white font-semibold text-sm">{label}</p>
                        <p className="text-cyan-300 text-2xl font-bold mt-1">{money(amount)}</p>
                        <p className="text-xs text-slate-400 mt-1">
                          {m === 1
                            ? (es ? 'Un mes de respiro si algo se tuerce.' : 'One month of breathing room if something goes wrong.')
                            : m === 3
                              ? (es ? 'El colchón clásico de tres meses.' : 'The classic three-month cushion.')
                              : m === 6
                                ? (es ? 'Medio año cubierto, sin tocar tarjetas.' : 'Half a year covered, without touching cards.')
                                : (es ? 'Un año entero de piso cubierto. La meta grande.' : 'A full year of floor covered. The big goal.')}
                        </p>
                        <div className="flex flex-wrap gap-2 mt-3">
                          <button className="bg-green-600 text-white text-sm px-3 py-1.5 rounded-lg hover:bg-green-700"
                            onClick={() => {
                              setEditingId(null)
                              setFormData({ ...initialForm, name: label, target_amount: String(amount), category: 'emergency_fund' })
                              setShowForm(true)
                              window.scrollTo({ top: 0, behavior: 'smooth' })
                            }}>
                            {es ? 'Crear esta meta' : 'Create this goal'}
                          </button>
                          <button className="text-slate-400 text-sm px-2 py-1.5"
                            onClick={() => dismissSuggestion(`emergency-${m}`)}>
                            {es ? 'No me interesa' : 'Not interested'}
                          </button>
                        </div>
                        <p className="text-xs text-slate-500 mt-2">
                          {es ? 'Se abre el formulario editable: ajusta monto o fecha antes de guardar. Nada se crea sin tu sí.'
                              : 'Opens the editable form: adjust amount or date before saving. Nothing is created without your yes.'}
                        </p>
                      </div>
                    )
                  })}
                </div>
              </>
            ) : (
              <p className="text-slate-200 text-sm">
                {floor.missing.length > 0
                  ? (es
                    ? <>Para sugerirte un fondo de emergencia con tu cifra real falta el pago mínimo de <b>{floor.missing.join(', ')}</b>. Complétalo en Tarjetas o Deudas y te calculo 1, 3, 6 y 12 meses de tu piso, sin inventar montos.</>
                    : <>To suggest an emergency fund with your real number, the minimum payment is missing for <b>{floor.missing.join(', ')}</b>. Add it in Cards or Debts and I will calculate 1, 3, 6 and 12 months of your floor, without inventing amounts.</>)
                  : (es
                    ? 'Registra tus tarjetas o deudas con su pago mínimo y te sugiero un fondo de emergencia medido en meses de tu piso mensual, sin inventar montos.'
                    : 'Log your cards or debts with their minimum payment and I will suggest an emergency fund measured in months of your monthly floor, without inventing amounts.')}
              </p>
            )}
          </section>
        )
      })()}

      {goals.length === 0 ? (
        <div className="bg-[#132c4f] rounded-2xl p-8 text-center text-slate-300">
          <p className="text-lg mb-2">{es ? 'Sin metas todavía.' : 'No goals yet.'}</p>
          <p className="text-sm text-slate-400">
            {es ? 'La primera que vale oro: tu fondo de emergencia.' : 'The first one worth gold: your emergency fund.'}
          </p>
        </div>
      ) : (
        <>
          {hero && (
            <section className="mb-6">
              <p className="text-xs uppercase tracking-wide text-cyan-300 mb-2">
                {es ? 'Tu meta más cercana' : 'Your closest goal'}
              </p>
              {goalCard(hero, true)}
            </section>
          )}

          {hero && attack && (
            <section className="bg-[#0d2242] border border-amber-300/30 rounded-2xl p-5 mb-6">
              <h2 className="text-lg font-bold text-amber-200 mb-1">🔗 {es ? 'Tus dos frentes, conectados' : 'Your two fronts, connected'}</h2>
              {freedChoice === 'goal' && debtBoost ? (
                <>
                  <p className="text-slate-200 text-sm">
                    {es
                      ? <>Según tu decisión: cuando muera tu deuda #1, <b>{attack.name}</b>, su mínimo de <b>{money(attack.minimum)}/{es ? 'mes' : 'mo'}</b> va a <b>{hero.name}</b> y la adelanta a <b className="inline-block first-letter:uppercase">{monthLabel(debtBoost.dateWith)}</b>
                        {debtBoost.monthsSaved !== null && debtBoost.monthsSaved > 0.5
                          ? <> — {debtBoost.monthsSaved.toFixed(1)} meses antes que a tu ritmo actual</> : null}.</>
                      : <>Per your decision: when your #1 debt, <b>{attack.name}</b>, dies, its <b>{money(attack.minimum)}/mo</b> minimum goes to <b>{hero.name}</b> and moves it up to <b className="inline-block first-letter:uppercase">{monthLabel(debtBoost.dateWith)}</b>
                        {debtBoost.monthsSaved !== null && debtBoost.monthsSaved > 0.5
                          ? <> — {debtBoost.monthsSaved.toFixed(1)} months sooner than your current pace</> : null}.</>}
                  </p>
                  <div className="mt-4">
                    <FreedMinimumSelector es={es} choice={freedChoice} onChange={setFreedChoice} />
                  </div>
                </>
              ) : (
                <>
                  <p className="text-slate-200 text-sm mb-4">
                    {freedChoice === 'next-debt'
                      ? (es
                        ? <>Según tu decisión, cuando muera tu deuda #1, <b>{attack.name}</b>, su mínimo de <b>{money(attack.minimum)}/mes</b> ataca la siguiente deuda, no esta meta. Si cambias de idea, escógelo aquí:</>
                        : <>Per your decision, when your #1 debt, <b>{attack.name}</b>, dies, its <b>{money(attack.minimum)}/mo</b> minimum attacks the next debt, not this goal. If you change your mind, choose here:</>)
                      : (es
                        ? <>Cuando muera tu deuda #1, <b>{attack.name}</b>, quedarán libres <b>{money(attack.minimum)}/mes</b>. La app no asume qué harás con ese dinero: decides tú.</>
                        : <>When your #1 debt, <b>{attack.name}</b>, dies, <b>{money(attack.minimum)}/mo</b> will be freed up. The app does not assume what you will do with that money: you decide.</>)}
                  </p>
                  <FreedMinimumSelector es={es} choice={freedChoice} onChange={setFreedChoice} />
                </>
              )}
            </section>
          )}

          {active.filter(g => g.id !== hero?.id).length > 0 && (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 mb-6">
              {active.filter(g => g.id !== hero?.id).map(g => goalCard(g))}
            </div>
          )}

          {completed.length > 0 && (
            <section className="mb-6">
              <h2 className="text-xl font-bold text-green-300 mb-3">🎉 {es ? 'Metas completadas' : 'Completed goals'}</h2>
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                {completed.map(g => (
                  <div key={g.id} className="bg-[#132c4f] border border-green-400/40 rounded-2xl p-5">
                    <h3 className="text-lg font-bold text-white">✅ {g.name}</h3>
                    <p className="text-green-300 font-semibold mt-1">{money(Number(g.target_amount), g.currency)} {es ? 'alcanzados' : 'reached'}</p>
                    <p className="text-sm text-slate-400">
                      {es ? 'Fecha objetivo' : 'Target date'}: {g.deadline ? parseDate(g.deadline).toLocaleDateString(es ? 'es-US' : 'en-US') : '—'}
                    </p>
                    <div className="flex gap-3 mt-3">
                      <button onClick={() => handleEdit(g)} className="text-cyan-300 text-sm">{es ? 'Editar' : 'Edit'}</button>
                      <button onClick={() => handleDelete(g.id)} className="text-red-400 text-sm">{es ? 'Eliminar' : 'Delete'}</button>
                    </div>
                  </div>
                ))}
              </div>
              <button onClick={() => { setShowForm(true); setEditingId(null); setFormData(initialForm); window.scrollTo({ top: 0, behavior: 'smooth' }) }}
                className="mt-4 bg-green-600 text-white px-4 py-2 rounded-lg hover:bg-green-700">
                {es ? '+ Crear la próxima meta' : '+ Create the next goal'}
              </button>
            </section>
          )}
        </>
      )}
    </div>
  )
}
