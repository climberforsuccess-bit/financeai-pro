import { useEffect, useState } from 'react'
import apiClient from '../services/apiClient'
import { useAuthStore } from '../stores/authStore'
import { useLanguage } from '../context/LanguageContext'
import LanguageToggle from '../components/LanguageToggle'
import { usePlan } from '../lib/plan'
import { supabase } from '../lib/supabase'
import {
  DEFAULT_TIMEZONE, allTimezones, detectTimezone, getEffectiveTimezone,
  isValidTimezone, setLocalTimezone,
} from '../lib/timezone'

export default function Settings() {
  const { user, logout, setTimezone } = useAuthStore()
  const { t, language } = useLanguage()
  const plan = usePlan()
  const es = language === 'es'
  const [promoCode, setPromoCode] = useState('')
  const [promoMsg, setPromoMsg] = useState('')
  const [promoBusy, setPromoBusy] = useState(false)
  // Zona horaria por cliente: propuesta automática del dispositivo,
  // el cliente confirma o cambia. Sin guardar: America/New_York.
  const detectedTz = detectTimezone()
  const savedTz = isValidTimezone(user?.timezone) ? user!.timezone! : null
  const [tzChoice, setTzChoice] = useState(savedTz || detectedTz)
  const [tzMsg, setTzMsg] = useState('')
  const [tzBusy, setTzBusy] = useState(false)
  useEffect(() => { if (savedTz) setTzChoice(savedTz) }, [savedTz])

  const saveTimezone = async () => {
    if (!isValidTimezone(tzChoice)) return
    setTzBusy(true)
    setTzMsg('')
    // Local primero: la app usa la zona ya, aunque la columna aún no
    // exista en la base (migración pendiente).
    setLocalTimezone(tzChoice)
    setTimezone(tzChoice)
    let persisted = false
    if (user?.id) {
      const { error } = await supabase
        .from('profiles')
        .update({ timezone: tzChoice })
        .eq('id', user.id)
      persisted = !error
    }
    setTzMsg(persisted
      ? (es ? `Zona guardada: ${tzChoice}. Tus fechas y vencimientos usan esta zona.`
            : `Timezone saved: ${tzChoice}. Your dates and due dates use this zone.`)
      : (es ? `Zona aplicada en este dispositivo: ${tzChoice}. Se guardará en tu cuenta al activarse en el servidor.`
            : `Timezone applied on this device: ${tzChoice}. It will save to your account once enabled on the server.`))
    setTzBusy(false)
  }

  const redeem = async () => {
    if (!promoCode.trim()) return
    setPromoBusy(true)
    setPromoMsg('')
    try {
      const r = await apiClient.post('/api/promo/redeem', {
        code: promoCode.trim(),
      })
      const until = new Date(r.data.proUntil).toLocaleDateString(
        es ? 'es' : 'en',
      )
      setPromoMsg(
        es
          ? `¡Listo! Tu Pro queda activo hasta el ${until}. Recarga la página para verlo.`
          : `Done! Your Pro is active until ${until}. Reload the page to see it.`,
      )
      setPromoCode('')
    } catch {
      setPromoMsg(es ? 'Código no válido.' : 'Invalid code.')
    } finally {
      setPromoBusy(false)
    }
  }

  // Delimitación Gratis vs Pro (13-dic-2026). Sin precio inventado:
  // el precio de lanzamiento aún no se anuncia.
  const rows: Array<[string, string, string]> = es
    ? [
        ['Registro completo (transacciones, deudas, tarjetas, metas, suscripciones)', '✅', '✅'],
        ['Tracking de tarjeta y cobro automático de suscripciones', '✅', '✅'],
        ['Simulador de deudas (4 estrategias)', '✅', '✅'],
        ['Escáner de recibos', '2/día, máx. 20/mes', '10/día'],
        ['Insights IA (Action Center)', '1/día', '10/día'],
        ['Chat IA sobre tus datos', '—', '✅'],
        ['Pronóstico de flujo a 30 días', 'Resumen', 'Detalle por fecha'],
        ['Reportes', 'En pantalla y CSV', '+ PDF y comparativas'],
        ['Alertas de utilización y cobros', 'Básicas', '+ Aviso antes del cobro'],
        ['Exportar tus datos y borrar tu cuenta', '✅ siempre', '✅ siempre'],
      ]
    : [
        ['Full tracking (transactions, debts, cards, goals, subscriptions)', '✅', '✅'],
        ['Card tracking and automatic subscription charges', '✅', '✅'],
        ['Debt simulator (4 strategies)', '✅', '✅'],
        ['Receipt scanner', '2/day, max 20/month', '10/day'],
        ['AI Insights (Action Center)', '1/day', '10/day'],
        ['AI chat over your data', '—', '✅'],
        ['30-day cash-flow forecast', 'Summary', 'Detail by date'],
        ['Reports', 'On screen and CSV', '+ PDF and comparisons'],
        ['Utilization and charge alerts', 'Basic', '+ Warning before charges'],
        ['Export your data and delete your account', '✅ always', '✅ always'],
      ]

  return (
    <div className="p-8 max-w-6xl mx-auto">
      <h1 className="text-4xl font-bold text-white mb-8">
        {t('settings.title')}
      </h1>

      <div className="bg-[#0e2140] rounded-lg shadow p-6 mb-6">
        <h2 className="text-xl font-bold mb-4 text-white">{t('settings.profile')}</h2>
        {!user ? (
          <p className="text-slate-400">{t('settings.noProfile')}</p>
        ) : (
          <dl className="space-y-3">
            <div className="flex gap-4">
              <dt className="w-32 text-sm font-medium text-slate-200">{t('settings.name')}</dt>
              <dd className="text-white">{user.full_name || '-'}</dd>
            </div>
            <div className="flex gap-4">
              <dt className="w-32 text-sm font-medium text-slate-200">{t('settings.email')}</dt>
              <dd className="text-white">{user.email || '-'}</dd>
            </div>
            <div className="flex gap-4">
              <dt className="w-32 text-sm font-medium text-slate-200">{t('settings.currency')}</dt>
              <dd className="text-white">{user.currency || '-'}</dd>
            </div>
            <div className="flex gap-4">
              <dt className="w-32 text-sm font-medium text-slate-200">{t('settings.country')}</dt>
              <dd className="text-white">{user.country || '-'}</dd>
            </div>
          </dl>
        )}
      </div>

      <div className="bg-[#0e2140] rounded-lg shadow p-6 mb-6">
        <div className="flex items-center gap-3 mb-4">
          <h2 className="text-xl font-bold text-white">{es ? 'Mi plan' : 'My plan'}</h2>
          {plan === 'pro' ? (
            <span className="bg-orange-500 text-white text-xs font-bold px-2 py-0.5 rounded-full">PRO</span>
          ) : (
            <span className="bg-white/10 text-slate-200 text-xs font-bold px-2 py-0.5 rounded-full">
              {es ? 'GRATIS' : 'FREE'}
            </span>
          )}
        </div>
        <p className="text-slate-300 text-sm mb-4">
          {plan === 'pro'
            ? (es
                ? 'Estás en el plan Pro: escáner e insights ampliados, chat IA y reportes PDF.'
                : 'You are on the Pro plan: expanded scanner and insights, AI chat and PDF reports.')
            : (es
                ? 'Estás en el plan Gratis: registro completo con límites suaves en lo que usa IA.'
                : 'You are on the Free plan: full tracking with soft limits on AI features.')}
        </p>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left border-b border-white/10">
                <th className="py-2 pr-3 text-slate-300 font-medium">{es ? 'Función' : 'Feature'}</th>
                <th className={`py-2 px-3 font-bold ${plan === 'free' ? 'text-cyan-300' : 'text-slate-300'}`}>
                  {es ? 'Gratis' : 'Free'}
                </th>
                <th className={`py-2 px-3 font-bold ${plan === 'pro' ? 'text-orange-400' : 'text-slate-300'}`}>Pro</th>
              </tr>
            </thead>
            <tbody>
              {rows.map(([feature, free, pro]) => (
                <tr key={feature} className="border-b border-white/5">
                  <td className="py-2 pr-3 text-slate-200">{feature}</td>
                  <td className="py-2 px-3 text-slate-300">{free}</td>
                  <td className="py-2 px-3 text-slate-100">{pro}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="mt-5 border-t border-white/10 pt-4">
          <label className="text-sm font-medium text-slate-200">
            {es ? '¿Tienes un código?' : 'Have a code?'}
          </label>
          <div className="flex gap-2 mt-2">
            <input
              value={promoCode}
              onChange={(e) => setPromoCode(e.target.value.toUpperCase())}
              placeholder="XXXX-XXXX-XXXX"
              className="flex-1 min-w-0 bg-[#081426] text-white rounded-lg px-3 py-2 font-mono"
            />
            <button
              disabled={promoBusy || !promoCode.trim()}
              onClick={redeem}
              className="bg-cyan-300 text-[#081426] font-bold px-4 py-2 rounded-lg hover:bg-cyan-200 disabled:opacity-50"
            >
              {es ? 'Redimir' : 'Redeem'}
            </button>
          </div>
          {promoMsg && <p className="mt-2 text-sm text-cyan-200">{promoMsg}</p>}
        </div>
        {plan === 'free' && (
          <p className="mt-4 text-sm text-cyan-200">
            {es
              ? 'Pro cuesta $7.99/mes o $59/año; precio de fundador $4.99/mes de por vida para los primeros 100 o hasta el 31 de enero de 2027. El cobro se activa pronto; mientras tanto, el plan Gratis es tuyo sin tarjeta.'
              : 'Pro is $7.99/mo or $59/yr; founder price $4.99/mo for life for the first 100 or until January 31, 2027. Billing activates soon; meanwhile, the Free plan is yours with no card required.'}
          </p>
        )}
      </div>

      <div className="bg-[#0e2140] rounded-lg shadow p-6 mb-6">
        <h2 className="text-xl font-bold mb-2 text-white">{es ? 'Zona horaria' : 'Timezone'}</h2>
        <p className="text-slate-300 text-sm mb-4">
          {es
            ? `Tus fechas, vencimientos y límites diarios usan esta zona. Detectamos ${detectedTz} en tu dispositivo${savedTz ? '' : `; mientras no guardes otra, se usa ${DEFAULT_TIMEZONE}`}.`
            : `Your dates, due dates and daily limits use this zone. We detected ${detectedTz} on your device${savedTz ? '' : `; until you save another, ${DEFAULT_TIMEZONE} is used`}.`}
        </p>
        <div className="flex gap-2 flex-wrap">
          <select
            value={tzChoice}
            onChange={(e) => setTzChoice(e.target.value)}
            className="flex-1 min-w-[220px] bg-[#081426] text-white rounded-lg px-3 py-2"
            aria-label={es ? 'Zona horaria' : 'Timezone'}
          >
            {allTimezones().map((tz) => (
              <option key={tz} value={tz}>{tz.replace(/_/g, ' ')}</option>
            ))}
          </select>
          <button
            disabled={tzBusy || tzChoice === getEffectiveTimezone()}
            onClick={saveTimezone}
            className="bg-cyan-300 text-[#081426] font-bold px-4 py-2 rounded-lg hover:bg-cyan-200 disabled:opacity-50"
          >
            {es ? 'Guardar' : 'Save'}
          </button>
        </div>
        {tzMsg && <p className="mt-2 text-sm text-cyan-200">{tzMsg}</p>}
      </div>

      <div className="bg-[#0e2140] rounded-lg shadow p-6 mb-6">
        <h2 className="text-xl font-bold mb-4 text-white">{t('settings.language')}</h2>
        <LanguageToggle />
      </div>

      <div className="bg-[#0e2140] rounded-lg shadow p-6 mb-6">
        <h2 className="text-xl font-bold mb-4 text-white">{language === 'es' ? 'Legal' : 'Legal'}</h2>
        <div className="flex flex-col gap-2">
          <a href="/terms" className="text-cyan-300 hover:underline">{language === 'es' ? 'Términos de uso' : 'Terms of use'}</a>
          <a href="/privacy" className="text-cyan-300 hover:underline">{language === 'es' ? 'Política de privacidad' : 'Privacy policy'}</a>
        </div>
      </div>

      <div className="bg-[#0e2140] rounded-lg shadow p-6">
        <button
          onClick={() => logout()}
          className="bg-red-600 text-white px-6 py-2 rounded-lg hover:bg-red-700"
        >
          {t('settings.logout')}
        </button>
      </div>
    </div>
  )
}
