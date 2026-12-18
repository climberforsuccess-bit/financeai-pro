import { useEffect, useState } from 'react'
import apiClient from '../services/apiClient'
import { useLanguage } from '../context/LanguageContext'
import {
  planRelaunchEmail,
  registerEmailOptOut,
  sendRelaunchEmail,
  type RelaunchPlan,
  type RelaunchResult,
} from '../lib/admin'

interface RecentUser {
  email: string
  created_at: string
  last_sign_in_at: string | null
  plan: 'free' | 'pro'
}

interface Overview {
  totalUsers: number
  usersLast7Days: number
  usersLast30Days: number
  plans: { pro: number; free: number }
  aiUsage: {
    today: Record<string, number>
    month: Record<string, number>
  }
  records: Record<string, number>
  recentUsers: RecentUser[]
  retention?: {
    realUsers: number
    returned: { count: number; of: number; pct: number | null }
    firstWeek: { count: number; of: number; pct: number | null }
  }
}

interface PromoCode {
  id: string
  code: string
  months: number
  max_uses: number
  uses: number
  expires_at: string | null
  active: boolean
  created_at: string
}

export default function Admin() {
  const { language } = useLanguage()
  const es = language === 'es'
  const [data, setData] = useState<Overview | null>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState('')
  const [codes, setCodes] = useState<PromoCode[]>([])
  const [months, setMonths] = useState(1)
  const [maxUses, setMaxUses] = useState(1)
  const [prefix, setPrefix] = useState('')
  const [expiresAt, setExpiresAt] = useState('')
  const [copied, setCopied] = useState('')
  const [relaunchPlan, setRelaunchPlan] = useState<RelaunchPlan | null>(null)
  const [relaunchResult, setRelaunchResult] =
    useState<RelaunchResult | null>(null)
  const [relaunchConfirm, setRelaunchConfirm] = useState(false)
  const [relaunchError, setRelaunchError] = useState('')
  const [optOutEmail, setOptOutEmail] = useState('')
  const [optOutMsg, setOptOutMsg] = useState('')

  const loadCodes = () => {
    apiClient
      .get('/api/admin/promo-codes')
      .then((r) => setCodes(r.data.codes || []))
      .catch(() => setCodes([]))
  }

  const createCode = async () => {
    setBusy('create-code')
    try {
      await apiClient.post('/api/admin/promo-codes', {
        months,
        maxUses,
        prefix: prefix || undefined,
        expiresAt: expiresAt || undefined,
      })
      setPrefix('')
      setExpiresAt('')
      loadCodes()
    } catch {
      setError(es ? 'No se pudo crear el código.' : 'Could not create the code.')
    } finally {
      setBusy('')
    }
  }

  const deactivate = async (id: string) => {
    setBusy(id)
    try {
      await apiClient.post(`/api/admin/promo-codes/${id}/deactivate`)
      loadCodes()
    } catch {
      setError(es ? 'No se pudo desactivar.' : 'Could not deactivate.')
    } finally {
      setBusy('')
    }
  }

  const copy = async (code: string) => {
    try {
      await navigator.clipboard.writeText(code)
      setCopied(code)
      setTimeout(() => setCopied(''), 2000)
    } catch {
      /* portapapeles no disponible */
    }
  }

  const reviewRelaunch = async () => {
    setBusy('relaunch-plan')
    setRelaunchError('')
    setRelaunchConfirm(false)
    setRelaunchResult(null)
    try {
      setRelaunchPlan(await planRelaunchEmail())
    } catch {
      setRelaunchError(
        es ? 'No se pudo revisar la lista.' : 'Could not review the list.',
      )
    } finally {
      setBusy('')
    }
  }

  const sendRelaunch = async () => {
    setBusy('relaunch-send')
    setRelaunchError('')
    try {
      setRelaunchResult(await sendRelaunchEmail())
      setRelaunchConfirm(false)
      setRelaunchPlan(await planRelaunchEmail())
    } catch {
      setRelaunchError(
        es
          ? 'El envío no se completó. Revisa la lista otra vez antes de reintentar: nadie recibe el correo dos veces.'
          : 'Sending did not complete. Review the list again before retrying: nobody gets the email twice.',
      )
    } finally {
      setBusy('')
    }
  }

  const load = () => {
    apiClient
      .get('/api/admin/overview')
      .then((r) => setData(r.data))
      .catch((e) =>
        setError(
          e?.response?.status === 403
            ? es
              ? 'Tu correo no está en la lista de administradores del servidor.'
              : 'Your email is not on the server admin list.'
            : es
              ? 'No se pudo cargar el panel.'
              : 'Could not load the panel.',
        ),
      )
  }

  useEffect(() => {
    load()
    loadCodes()
  }, [])

  const setPlan = async (email: string, plan: 'pro' | 'free') => {
    setBusy(email)
    try {
      await apiClient.post('/api/admin/set-plan', { email, plan })
      load()
    } catch {
      setError(es ? 'No se pudo cambiar el plan.' : 'Could not change the plan.')
    } finally {
      setBusy('')
    }
  }

  if (error) return <p className="text-red-300">{error}</p>
  if (!data)
    return <p className="text-slate-300">{es ? 'Cargando…' : 'Loading…'}</p>

  const cards = [
    { label: es ? 'Usuarios totales' : 'Total users', value: data.totalUsers },
    { label: es ? 'Nuevos 7 días' : 'New 7 days', value: data.usersLast7Days },
    { label: es ? 'Nuevos 30 días' : 'New 30 days', value: data.usersLast30Days },
    { label: 'Pro', value: data.plans.pro },
    { label: es ? 'Gratis' : 'Free', value: data.plans.free },
    {
      label: es ? 'Escaneos IA hoy / mes' : 'AI scans today / month',
      value: `${data.aiUsage.today.scan || 0} / ${data.aiUsage.month.scan || 0}`,
    },
    {
      label: es ? 'Insights IA hoy / mes' : 'AI insights today / month',
      value: `${data.aiUsage.today.insights || 0} / ${data.aiUsage.month.insights || 0}`,
    },
    {
      label: es ? 'Transacciones' : 'Transactions',
      value: data.records.transactions,
    },
    { label: es ? 'Deudas' : 'Debts', value: data.records.debts },
    { label: es ? 'Tarjetas' : 'Cards', value: data.records.cards },
    {
      label: es ? 'Suscripciones' : 'Subscriptions',
      value: data.records.subscriptions,
    },
    { label: es ? 'Activos' : 'Assets', value: data.records.assets },
  ]

  const fmt = (iso: string | null) =>
    iso ? new Date(iso).toLocaleDateString(es ? 'es' : 'en') : '—'

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold text-white">Admin</h1>
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        {cards.map((c) => (
          <div key={c.label} className="bg-[#132c4f] rounded-xl p-4">
            <p className="text-xs uppercase tracking-wide text-slate-400">
              {c.label}
            </p>
            <p className="text-2xl font-bold text-cyan-300 mt-1">{c.value}</p>
          </div>
        ))}
      </div>

      {data.retention && (
        <div className="bg-[#132c4f] rounded-xl p-4">
          <h2 className="text-lg font-semibold text-white mb-1">
            {es ? 'Retención (usuarios reales)' : 'Retention (real users)'}
          </h2>
          <p className="text-xs text-slate-400 mb-3">
            {es
              ? `${data.retention.realUsers} usuarios reales (sin admins, demo ni pruebas). Aproximado con el último acceso que guarda Auth; sin historial de sesiones.`
              : `${data.retention.realUsers} real users (no admins, demo or tests). Approximated from the last sign-in Auth stores; no session history.`}
          </p>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <p className="text-xs uppercase tracking-wide text-slate-400">
                {es ? 'Volvió (≥24 h después)' : 'Returned (≥24 h later)'}
              </p>
              <p className="text-2xl font-bold text-cyan-300 mt-1">
                {data.retention.returned.pct === null
                  ? '—'
                  : `${data.retention.returned.pct}%`}
                <span className="text-sm text-slate-400 font-normal">
                  {' '}
                  ({data.retention.returned.count} de{' '}
                  {data.retention.returned.of})
                </span>
              </p>
            </div>
            <div>
              <p className="text-xs uppercase tracking-wide text-slate-400">
                {es
                  ? 'Volvió en la primera semana'
                  : 'Returned in the first week'}
              </p>
              <p className="text-2xl font-bold text-cyan-300 mt-1">
                {data.retention.firstWeek.pct === null
                  ? '—'
                  : `${data.retention.firstWeek.pct}%`}
                <span className="text-sm text-slate-400 font-normal">
                  {' '}
                  ({data.retention.firstWeek.count} de{' '}
                  {data.retention.firstWeek.of})
                </span>
              </p>
            </div>
          </div>
        </div>
      )}

      <div className="bg-[#132c4f] rounded-xl p-4 overflow-x-auto">
        <h2 className="text-lg font-semibold text-white mb-3">
          {es ? 'Usuarios recientes' : 'Recent users'}
        </h2>
        <table className="w-full text-sm">
          <thead>
            <tr className="text-left">
              <th className="py-2 pr-4">{es ? 'Correo' : 'Email'}</th>
              <th className="py-2 pr-4">{es ? 'Creado' : 'Created'}</th>
              <th className="py-2 pr-4">
                {es ? 'Último acceso' : 'Last sign-in'}
              </th>
              <th className="py-2 pr-4">{es ? 'Plan' : 'Plan'}</th>
              <th className="py-2"></th>
            </tr>
          </thead>
          <tbody>
            {data.recentUsers.map((u) => (
              <tr key={u.email} className="border-t border-white/10">
                <td className="py-2 pr-4">{u.email}</td>
                <td className="py-2 pr-4">{fmt(u.created_at)}</td>
                <td className="py-2 pr-4">{fmt(u.last_sign_in_at)}</td>
                <td className="py-2 pr-4">
                  {u.plan === 'pro' ? (
                    <span className="bg-orange-500 text-white text-[10px] font-bold px-1.5 py-0.5 rounded-full">
                      PRO
                    </span>
                  ) : (
                    <span className="text-slate-400">
                      {es ? 'Gratis' : 'Free'}
                    </span>
                  )}
                </td>
                <td className="py-2">
                  <button
                    disabled={busy === u.email}
                    onClick={() =>
                      setPlan(u.email, u.plan === 'pro' ? 'free' : 'pro')
                    }
                    className="bg-cyan-300/15 text-cyan-200 px-3 py-1 rounded-lg hover:bg-cyan-300/25 disabled:opacity-50"
                  >
                    {u.plan === 'pro'
                      ? es
                        ? 'Quitar Pro'
                        : 'Remove Pro'
                      : es
                        ? 'Dar Pro'
                        : 'Give Pro'}
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="bg-[#132c4f] rounded-xl p-4">
        <h2 className="text-lg font-semibold text-white mb-1">
          {es ? 'Códigos promocionales' : 'Promo codes'}
        </h2>
        <p className="text-xs text-slate-400 mb-4">
          {es
            ? 'El código se genera al azar (XXXX-XXXX-XXXX); no se puede adivinar. El prefijo es opcional.'
            : 'Codes are generated at random (XXXX-XXXX-XXXX); they cannot be guessed. Prefix is optional.'}
        </p>
        <div className="flex flex-wrap gap-3 items-end mb-4">
          <label className="text-xs text-slate-300">
            {es ? 'Meses de Pro' : 'Pro months'}
            <select
              value={months}
              onChange={(e) => setMonths(Number(e.target.value))}
              className="block mt-1 bg-[#081426] text-white rounded-lg px-3 py-2"
            >
              <option value={1}>1</option>
              <option value={3}>3</option>
              <option value={6}>6</option>
            </select>
          </label>
          <label className="text-xs text-slate-300">
            {es ? 'Usos' : 'Uses'}
            <input
              type="number"
              min={1}
              value={maxUses}
              onChange={(e) => setMaxUses(Number(e.target.value))}
              className="block mt-1 w-24 bg-[#081426] text-white rounded-lg px-3 py-2"
            />
          </label>
          <label className="text-xs text-slate-300">
            {es ? 'Prefijo (opcional)' : 'Prefix (optional)'}
            <input
              value={prefix}
              onChange={(e) => setPrefix(e.target.value.toUpperCase())}
              placeholder="PRO"
              maxLength={6}
              className="block mt-1 w-28 bg-[#081426] text-white rounded-lg px-3 py-2"
            />
          </label>
          <label className="text-xs text-slate-300">
            {es ? 'Vence (opcional)' : 'Expires (optional)'}
            <input
              type="date"
              value={expiresAt}
              onChange={(e) => setExpiresAt(e.target.value)}
              className="block mt-1 bg-[#081426] text-white rounded-lg px-3 py-2"
            />
          </label>
          <button
            disabled={busy === 'create-code'}
            onClick={createCode}
            className="bg-cyan-300 text-[#081426] font-bold px-4 py-2 rounded-lg hover:bg-cyan-200 disabled:opacity-50"
          >
            {es ? 'Generar código' : 'Generate code'}
          </button>
        </div>
        {codes.length === 0 ? (
          <p className="text-sm text-slate-400">
            {es ? 'Todavía no hay códigos.' : 'No codes yet.'}
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left">
                  <th className="py-2 pr-4">{es ? 'Código' : 'Code'}</th>
                  <th className="py-2 pr-4">{es ? 'Meses' : 'Months'}</th>
                  <th className="py-2 pr-4">{es ? 'Usos' : 'Uses'}</th>
                  <th className="py-2 pr-4">{es ? 'Vence' : 'Expires'}</th>
                  <th className="py-2 pr-4">{es ? 'Estado' : 'Status'}</th>
                  <th className="py-2"></th>
                </tr>
              </thead>
              <tbody>
                {codes.map((c) => (
                  <tr key={c.id} className="border-t border-white/10">
                    <td className="py-2 pr-4 font-mono text-cyan-200">{c.code}</td>
                    <td className="py-2 pr-4">{c.months}</td>
                    <td className="py-2 pr-4">
                      {c.uses}/{c.max_uses}
                    </td>
                    <td className="py-2 pr-4">{fmt(c.expires_at)}</td>
                    <td className="py-2 pr-4">
                      {c.active ? (
                        <span className="text-emerald-300">
                          {es ? 'Activo' : 'Active'}
                        </span>
                      ) : (
                        <span className="text-slate-400">
                          {es ? 'Desactivado' : 'Inactive'}
                        </span>
                      )}
                    </td>
                    <td className="py-2 whitespace-nowrap">
                      <button
                        onClick={() => copy(c.code)}
                        className="bg-cyan-300/15 text-cyan-200 px-3 py-1 rounded-lg hover:bg-cyan-300/25 mr-2"
                      >
                        {copied === c.code
                          ? es
                            ? 'Copiado'
                            : 'Copied'
                          : es
                            ? 'Copiar'
                            : 'Copy'}
                      </button>
                      {c.active && (
                        <button
                          disabled={busy === c.id}
                          onClick={() => deactivate(c.id)}
                          className="bg-red-500/15 text-red-200 px-3 py-1 rounded-lg hover:bg-red-500/25 disabled:opacity-50"
                        >
                          {es ? 'Desactivar' : 'Deactivate'}
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <div className="bg-[#132c4f] rounded-xl p-4">
        <h2 className="text-lg font-semibold text-white mb-1">
          {es ? 'Correo de relanzamiento' : 'Relaunch email'}
        </h2>
        <p className="text-xs text-slate-400 mb-4">
          {es
            ? 'Un solo correo por persona, con código Pro de 1 mes que vence en 7 días. Primero revisa la lista; el envío pide confirmación.'
            : 'One email per person, with a 1-month Pro code that expires in 7 days. Review the list first; sending asks for confirmation.'}
        </p>
        <div className="flex flex-wrap gap-3">
          <button
            disabled={busy === 'relaunch-plan' || busy === 'relaunch-send'}
            onClick={reviewRelaunch}
            className="bg-cyan-300/15 text-cyan-200 font-bold px-4 py-2 rounded-lg hover:bg-cyan-300/25 disabled:opacity-50"
          >
            {busy === 'relaunch-plan'
              ? es
                ? 'Revisando…'
                : 'Reviewing…'
              : es
                ? 'Revisar lista'
                : 'Review list'}
          </button>
          {relaunchPlan && !relaunchConfirm && relaunchPlan.eligible > 0 && (
            <button
              disabled={busy === 'relaunch-send'}
              onClick={() => setRelaunchConfirm(true)}
              className="bg-orange-500 text-white font-bold px-4 py-2 rounded-lg hover:bg-orange-400 disabled:opacity-50"
            >
              {es ? 'Enviar a los elegibles' : 'Send to eligible users'}
            </button>
          )}
        </div>
        {relaunchPlan && (
          <div className="mt-4 text-sm text-slate-200 space-y-1">
            <p>
              <strong className="text-cyan-300">{relaunchPlan.eligible}</strong>{' '}
              {es ? 'elegibles' : 'eligible'} · {relaunchPlan.excluded}{' '}
              {es ? 'excluidos' : 'excluded'} · {relaunchPlan.alreadySent}{' '}
              {es ? 'ya enviados' : 'already sent'} · {relaunchPlan.total}{' '}
              {es ? 'cuentas en total' : 'accounts total'}
            </p>
            {!relaunchPlan.configured && (
              <p className="text-amber-300">
                {es
                  ? 'El correo no está configurado en el servidor; no se puede enviar todavía.'
                  : 'Email is not configured on the server; cannot send yet.'}
              </p>
            )}
          </div>
        )}
        {relaunchConfirm && relaunchPlan && (
          <div className="mt-4 bg-[#081426] rounded-lg p-4">
            <p className="text-sm text-slate-100 mb-3">
              {es
                ? `¿Enviar el correo de relanzamiento a ${relaunchPlan.eligible} personas? Cada una recibe su código Pro de 1 mes. Esto no se puede deshacer.`
                : `Send the relaunch email to ${relaunchPlan.eligible} people? Each gets their 1-month Pro code. This cannot be undone.`}
            </p>
            <div className="flex gap-3">
              <button
                disabled={busy === 'relaunch-send'}
                onClick={sendRelaunch}
                className="bg-orange-500 text-white font-bold px-4 py-2 rounded-lg hover:bg-orange-400 disabled:opacity-50"
              >
                {busy === 'relaunch-send'
                  ? es
                    ? 'Enviando…'
                    : 'Sending…'
                  : es
                    ? `Sí, enviar a ${relaunchPlan.eligible}`
                    : `Yes, send to ${relaunchPlan.eligible}`}
              </button>
              <button
                disabled={busy === 'relaunch-send'}
                onClick={() => setRelaunchConfirm(false)}
                className="bg-white/10 text-slate-200 px-4 py-2 rounded-lg hover:bg-white/20 disabled:opacity-50"
              >
                {es ? 'Cancelar' : 'Cancel'}
              </button>
            </div>
          </div>
        )}
        {relaunchResult && (
          <p className="mt-4 text-sm text-emerald-300">
            {es
              ? `✅ Enviados: ${relaunchResult.sent} · Fallidos: ${relaunchResult.failed}`
              : `✅ Sent: ${relaunchResult.sent} · Failed: ${relaunchResult.failed}`}
          </p>
        )}
        {relaunchError && (
          <p className="mt-4 text-sm text-red-300">{relaunchError}</p>
        )}
      </div>

      <div className="bg-[#132c4f] rounded-xl p-4">
        <h2 className="text-lg font-semibold text-white mb-1">
          {es ? 'Baja de correos' : 'Email opt-out'}
        </h2>
        <p className="text-xs text-slate-400 mb-4">
          {es
            ? 'Si alguien responde «salir» a un correo, registra su correo aquí y ningún correo de retención, lead magnet, relanzamiento o semanal le vuelve a escribir.'
            : 'If someone replies "unsubscribe", register their email here and no retention, lead magnet, relaunch or weekly email will write to them again.'}
        </p>
        <div className="flex flex-wrap gap-3">
          <input
            type="email"
            value={optOutEmail}
            onChange={(e) => setOptOutEmail(e.target.value)}
            placeholder="correo@ejemplo.com"
            className="bg-[#0e2140] text-white rounded-lg px-3 py-2 text-sm flex-1 min-w-[220px]"
          />
          <button
            disabled={busy === 'opt-out' || !optOutEmail.includes('@')}
            onClick={async () => {
              setBusy('opt-out')
              setOptOutMsg('')
              try {
                await registerEmailOptOut(optOutEmail.trim())
                setOptOutMsg(
                  es
                    ? `✅ Baja registrada: ${optOutEmail.trim()}`
                    : `✅ Opt-out registered: ${optOutEmail.trim()}`,
                )
                setOptOutEmail('')
              } catch {
                setOptOutMsg(
                  es
                    ? 'No se pudo registrar la baja. Inténtalo otra vez.'
                    : 'Could not register the opt-out. Try again.',
                )
              } finally {
                setBusy('')
              }
            }}
            className="bg-cyan-400 text-[#081426] font-semibold px-4 py-2 rounded-lg disabled:opacity-50"
          >
            {es ? 'Registrar baja' : 'Register opt-out'}
          </button>
        </div>
        {optOutMsg && <p className="mt-4 text-sm text-slate-200">{optOutMsg}</p>}
      </div>
    </div>
  )
}
