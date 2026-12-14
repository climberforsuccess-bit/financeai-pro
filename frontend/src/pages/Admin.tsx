import { useEffect, useState } from 'react'
import apiClient from '../services/apiClient'
import { useLanguage } from '../context/LanguageContext'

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
          <div key={c.label} className="bg-[#0e2140] rounded-xl p-4">
            <p className="text-xs uppercase tracking-wide text-slate-400">
              {c.label}
            </p>
            <p className="text-2xl font-bold text-cyan-300 mt-1">{c.value}</p>
          </div>
        ))}
      </div>

      <div className="bg-[#0e2140] rounded-xl p-4 overflow-x-auto">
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

      <div className="bg-[#0e2140] rounded-xl p-4">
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
    </div>
  )
}
