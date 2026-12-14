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

export default function Admin() {
  const { language } = useLanguage()
  const es = language === 'es'
  const [data, setData] = useState<Overview | null>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState('')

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

  useEffect(load, [])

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
    </div>
  )
}
