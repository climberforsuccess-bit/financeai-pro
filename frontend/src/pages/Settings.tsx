import { useEffect, useState, type ReactNode } from 'react'
import apiClient from '../services/apiClient'
import { useAuthStore } from '../stores/authStore'
import { useLanguage } from '../context/LanguageContext'
import LanguageToggle from '../components/LanguageToggle'
import PasswordInput from '../components/PasswordInput'
import { usePlan } from '../lib/plan'
import { supabase } from '../lib/supabase'
import {
  DEFAULT_TIMEZONE, allTimezones, detectTimezone, getEffectiveTimezone,
  isValidTimezone, setLocalTimezone,
} from '../lib/timezone'

// Configuración en bloques (14-dic-2026): cada bloque dice qué hace en
// una línea. Nada de interruptores falsos: los avisos por correo aún no
// tienen preferencias en el backend, así que se explica honesto.
function Block({ title, desc, children, danger }: {
  title: string; desc: string; children: ReactNode; danger?: boolean
}) {
  return (
    <section className={`bg-[#132c4f] rounded-lg shadow p-5 sm:p-6 mb-5 ${danger ? 'border border-red-500/30' : ''}`}>
      <h2 className="text-lg sm:text-xl font-bold text-white">{title}</h2>
      <p className="text-slate-400 text-sm mt-1 mb-4">{desc}</p>
      {children}
    </section>
  )
}

export default function Settings() {
  const { user, logout, setTimezone } = useAuthStore()
  const { t, language } = useLanguage()
  const plan = usePlan()
  const es = language === 'es'
  const [promoCode, setPromoCode] = useState('')
  const [promoMsg, setPromoMsg] = useState('')
  const [promoBusy, setPromoBusy] = useState(false)
  const detectedTz = detectTimezone()
  const savedTz = isValidTimezone(user?.timezone) ? user!.timezone! : null
  const [tzChoice, setTzChoice] = useState(savedTz || detectedTz)
  const [tzMsg, setTzMsg] = useState('')
  const [tzBusy, setTzBusy] = useState(false)
  useEffect(() => { if (savedTz) setTzChoice(savedTz) }, [savedTz])
  const [exportBusy, setExportBusy] = useState(false)
  const [dataMsg, setDataMsg] = useState('')
  const [deleteText, setDeleteText] = useState('')
  const [deleteBusy, setDeleteBusy] = useState(false)
  const [newPassword, setNewPassword] = useState('')
  const [passwordMsg, setPasswordMsg] = useState('')
  const [passwordBusy, setPasswordBusy] = useState(false)
  const deleteWord = es ? 'BORRAR' : 'DELETE'

  const saveTimezone = async () => {
    if (!isValidTimezone(tzChoice)) return
    setTzBusy(true); setTzMsg('')
    setLocalTimezone(tzChoice); setTimezone(tzChoice)
    let persisted = false
    if (user?.id) {
      const { error } = await supabase.from('profiles')
        .update({ timezone: tzChoice }).eq('id', user.id)
      persisted = !error
    }
    setTzMsg(persisted
      ? (es ? `Zona guardada: ${tzChoice}. Tus fechas y vencimientos usan esta zona.`
            : `Timezone saved: ${tzChoice}. Your dates and due dates use this zone.`)
      : (es ? `Zona aplicada en este dispositivo: ${tzChoice}. Se guardará en tu cuenta al activarse en el servidor.`
            : `Timezone applied on this device: ${tzChoice}. It will save to your account once enabled on the server.`))
    setTzBusy(false)
  }

  const [billingBusy, setBillingBusy] = useState('')
  const [billingMsg, setBillingMsg] = useState('')
  // Stripe checkout: si el backend aún no tiene claves responde 503 y
  // se dice honesto «el cobro se activa pronto», sin botón falso.
  const startCheckout = async (billingPlan: string) => {
    setBillingBusy(billingPlan); setBillingMsg('')
    try {
      const r = await apiClient.post('/api/billing/checkout', { plan: billingPlan })
      if (r.data?.url) { window.location.href = r.data.url; return }
      throw new Error('no-url')
    } catch (e: any) {
      const status = e?.response?.status
      setBillingMsg(status === 503
        ? (es ? 'El cobro se activa pronto. Mientras tanto, Gratis es tuyo sin tarjeta.'
              : 'Billing activates soon. Meanwhile, Free is yours with no card required.')
        : (e?.response?.data?.error || (es ? 'No se pudo iniciar el pago. Inténtalo de nuevo.'
              : 'Could not start checkout. Try again.')))
      setBillingBusy('')
    }
  }
  const openPortal = async () => {
    setBillingBusy('portal'); setBillingMsg('')
    try {
      const r = await apiClient.post('/api/billing/portal', {})
      if (r.data?.url) { window.location.href = r.data.url; return }
      throw new Error('no-url')
    } catch (e: any) {
      setBillingMsg(e?.response?.status === 503
        ? (es ? 'El cobro se activa pronto.' : 'Billing activates soon.')
        : (e?.response?.data?.error || (es ? 'No se pudo abrir el portal.' : 'Could not open the portal.')))
      setBillingBusy('')
    }
  }

  const redeem = async () => {
    if (!promoCode.trim()) return
    setPromoBusy(true); setPromoMsg('')
    try {
      const r = await apiClient.post('/api/promo/redeem', { code: promoCode.trim() })
      const until = new Date(r.data.proUntil).toLocaleDateString(es ? 'es' : 'en')
      setPromoMsg(es
        ? `¡Listo! Tu Pro queda activo hasta el ${until}. Recarga la página para verlo.`
        : `Done! Your Pro is active until ${until}. Reload the page to see it.`)
      setPromoCode('')
    } catch {
      setPromoMsg(es ? 'Código no válido.' : 'Invalid code.')
    } finally { setPromoBusy(false) }
  }

  const exportData = async () => {
    setExportBusy(true); setDataMsg('')
    try {
      const r = await apiClient.get('/api/account/export')
      const blob = new Blob([JSON.stringify(r.data, null, 2)], { type: 'application/json' })
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = `financeai-pro-datos-${new Date().toISOString().slice(0, 10)}.json`
      a.click()
      URL.revokeObjectURL(url)
      setDataMsg(es ? 'Descargado: todos tus datos en un archivo.' : 'Downloaded: all your data in one file.')
    } catch {
      setDataMsg(es ? 'No se pudo exportar. Inténtalo de nuevo.' : 'Export failed. Try again.')
    } finally { setExportBusy(false) }
  }

  const deleteAccount = async () => {
    if (deleteText !== deleteWord) return
    setDeleteBusy(true); setDataMsg('')
    try {
      await apiClient.delete('/api/account', { data: { confirm: deleteText } })
      await logout()
    } catch {
      setDataMsg(es
        ? 'No se pudo borrar la cuenta. Escríbenos a climberforsuccess@gmail.com y lo hacemos contigo.'
        : 'Account deletion failed. Email climberforsuccess@gmail.com and we will do it with you.')
      setDeleteBusy(false)
    }
  }

  const changePassword = async () => {
    if (newPassword.length < 8) {
      setPasswordMsg(es ? 'La contraseña necesita al menos 8 caracteres.' : 'Password needs at least 8 characters.')
      return
    }
    setPasswordBusy(true); setPasswordMsg('')
    const { error } = await supabase.auth.updateUser({ password: newPassword })
    setPasswordMsg(error
      ? (es ? 'No se pudo cambiar. Cierra sesión, entra de nuevo e inténtalo.' : 'Could not change it. Sign out, sign back in and try again.')
      : (es ? 'Contraseña cambiada.' : 'Password changed.'))
    if (!error) setNewPassword('')
    setPasswordBusy(false)
  }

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

  const inputCls = 'flex-1 min-w-0 bg-[#081426] text-white rounded-lg px-3 py-2'
  const btnCls = 'bg-cyan-300 text-[#081426] font-bold px-4 py-2 rounded-lg hover:bg-cyan-200 disabled:opacity-50'

  return (
    <div className="p-4 sm:p-8 max-w-4xl mx-auto pb-24 lg:pb-8">
      <h1 className="text-3xl sm:text-4xl font-bold text-white mb-6">{t('settings.title')}</h1>

      <Block
        title={es ? 'Tu plan' : 'Your plan'}
        desc={es ? 'Qué incluye tu plan, el precio de fundador y dónde redimir un código.' : 'What your plan includes, the founder price and where to redeem a code.'}
      >
        <div className="flex items-center gap-3 mb-3">
          {plan === 'pro' ? (
            <span className="bg-orange-500 text-white text-xs font-bold px-2 py-0.5 rounded-full">PRO</span>
          ) : (
            <span className="bg-white/10 text-slate-200 text-xs font-bold px-2 py-0.5 rounded-full">{es ? 'GRATIS' : 'FREE'}</span>
          )}
          <p className="text-slate-300 text-sm">
            {plan === 'pro'
              ? (es ? 'Estás en Pro: escáner e insights ampliados, chat IA y reportes PDF.'
                    : 'You are on Pro: expanded scanner and insights, AI chat and PDF reports.')
              : (es ? 'Estás en Gratis: registro completo con límites suaves en lo que usa IA.'
                    : 'You are on Free: full tracking with soft limits on AI features.')}
          </p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left border-b border-white/10">
                <th className="py-2 pr-3 text-slate-300 font-medium">{es ? 'Función' : 'Feature'}</th>
                <th className={`py-2 px-3 font-bold ${plan === 'free' ? 'text-cyan-300' : 'text-slate-300'}`}>{es ? 'Gratis' : 'Free'}</th>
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
        <p className="mt-4 text-sm text-orange-300">
          {es
            ? 'Pro cuesta $7.99/mes o $59/año. Precio de fundador: $4.99/mes de por vida para los primeros 100 o hasta el 31 de enero de 2027, lo que llegue primero. El cobro se activa pronto; mientras tanto, Gratis es tuyo sin tarjeta.'
            : 'Pro is $7.99/mo or $59/yr. Founder price: $4.99/mo for life for the first 100 or until January 31, 2027, whichever comes first. Billing activates soon; meanwhile, Free is yours with no card required.'}
        </p>
        <div className="mt-4 flex flex-wrap gap-2">
          <button disabled={!!billingBusy} onClick={() => startCheckout('founder')}
            className="rounded-lg bg-orange-500 px-4 py-2 text-sm font-bold text-white transition hover:bg-orange-400 disabled:opacity-50">
            {es ? 'Fundador $4.99/mes' : 'Founder $4.99/mo'}
          </button>
          <button disabled={!!billingBusy} onClick={() => startCheckout('pro-monthly')}
            className="rounded-lg bg-cyan-300 px-4 py-2 text-sm font-bold text-[#081426] transition hover:bg-cyan-200 disabled:opacity-50">
            {es ? 'Pro $7.99/mes' : 'Pro $7.99/mo'}
          </button>
          <button disabled={!!billingBusy} onClick={() => startCheckout('pro-yearly')}
            className="rounded-lg border border-cyan-300 px-4 py-2 text-sm font-bold text-cyan-200 transition hover:bg-cyan-300 hover:text-[#081426] disabled:opacity-50">
            {es ? 'Pro $59/año' : 'Pro $59/yr'}
          </button>
          {plan === 'pro' && (
            <button disabled={!!billingBusy} onClick={openPortal}
              className="rounded-lg border border-white/20 px-4 py-2 text-sm font-semibold text-slate-200 transition hover:bg-white/10 disabled:opacity-50">
              {es ? 'Gestionar suscripción' : 'Manage subscription'}
            </button>
          )}
        </div>
        <p className="mt-3 text-xs text-slate-400">
          {es
            ? 'Sin reembolsos por periodos parciales ya disfrutados. Si ves un cargo duplicado o un error nuestro, escríbenos a climberforsuccess@gmail.com dentro de 14 días y lo devolvemos. '
            : 'No refunds for partial periods already used. If you see a duplicate charge or an error on our part, email climberforsuccess@gmail.com within 14 days and we will refund it. '}
          <a href="/terms" target="_blank" rel="noopener noreferrer" className="text-cyan-300 underline">
            {es ? 'Ver términos' : 'See terms'}
          </a>
        </p>
        {billingMsg && <p className="mt-2 text-sm text-orange-300">{billingMsg}</p>}
        <div className="mt-5 border-t border-white/10 pt-4">
          <label className="text-sm font-medium text-slate-200">{es ? '¿Tienes un código?' : 'Have a code?'}</label>
          <div className="flex gap-2 mt-2">
            <input value={promoCode} onChange={(e) => setPromoCode(e.target.value.toUpperCase())}
              placeholder="XXXX-XXXX-XXXX" className={`${inputCls} font-mono`} />
            <button disabled={promoBusy || !promoCode.trim()} onClick={redeem} className={btnCls}>
              {es ? 'Redimir' : 'Redeem'}
            </button>
          </div>
          {promoMsg && <p className="mt-2 text-sm text-cyan-200">{promoMsg}</p>}
        </div>
      </Block>

      <Block
        title={es ? 'Idioma y zona horaria' : 'Language and timezone'}
        desc={es ? 'El idioma de la app y la zona con la que se calculan tus fechas, vencimientos y límites diarios.' : 'The app language and the zone used for your dates, due dates and daily limits.'}
      >
        <div className="mb-5"><LanguageToggle /></div>
        <p className="text-slate-300 text-sm mb-3">
          {es
            ? `Detectamos ${detectedTz} en tu dispositivo${savedTz ? '' : `; mientras no guardes otra, se usa ${DEFAULT_TIMEZONE}`}.`
            : `We detected ${detectedTz} on your device${savedTz ? '' : `; until you save another, ${DEFAULT_TIMEZONE} is used`}.`}
        </p>
        <div className="flex gap-2 flex-wrap">
          <select value={tzChoice} onChange={(e) => setTzChoice(e.target.value)}
            className="flex-1 min-w-[220px] bg-[#081426] text-white rounded-lg px-3 py-2"
            aria-label={es ? 'Zona horaria' : 'Timezone'}>
            {allTimezones().map((tz) => (
              <option key={tz} value={tz}>{tz.replace(/_/g, ' ')}</option>
            ))}
          </select>
          <button disabled={tzBusy || tzChoice === getEffectiveTimezone()} onClick={saveTimezone} className={btnCls}>
            {es ? 'Guardar' : 'Save'}
          </button>
        </div>
        {tzMsg && <p className="mt-2 text-sm text-cyan-200">{tzMsg}</p>}
      </Block>

      <Block
        title={es ? 'Avisos por correo' : 'Email notices'}
        desc={es ? 'Qué correos te manda la app y cuándo. Sin spam: cada correo existe por algo concreto.' : 'What emails the app sends you and when. No spam: every email exists for a concrete reason.'}
      >
        <ul className="space-y-2 text-sm text-slate-300">
          <li>✉️ {es ? 'Bienvenida con tus 3 primeros pasos, una sola vez.' : 'Welcome with your first 3 steps, once.'}</li>
          <li>✉️ {es ? 'Día 3 si no volviste y día 7 si aún no registras una deuda. Si los ignoras, paramos.' : 'Day 3 if you did not return and day 7 if you have not logged a debt yet. If you ignore them, we stop.'}</li>
          <li>✉️ {es ? 'Aviso 3 días antes de que venza una tarjeta, con su mínimo.' : 'A warning 3 days before a card is due, with its minimum.'}</li>
        </ul>
        <p className="mt-3 text-sm text-slate-400">
          {es
            ? 'Todavía no hay interruptores para apagarlos uno a uno; cuando existan, vivirán aquí. Para salir de todos, responde «salir» a cualquier correo nuestro.'
            : 'There are no switches to turn them off one by one yet; when they exist, they will live here. To leave them all, reply “unsubscribe” to any of our emails.'}
        </p>
      </Block>

      <Block
        title={es ? 'Tus datos' : 'Your data'}
        desc={es ? 'Tus datos son tuyos: llévatelos cuando quieras, en cualquier plan.' : 'Your data is yours: take it whenever you want, on any plan.'}
      >
        <button disabled={exportBusy} onClick={exportData} className={btnCls}>
          {exportBusy ? (es ? 'Preparando…' : 'Preparing…') : (es ? 'Exportar todos mis datos' : 'Export all my data')}
        </button>
        <p className="mt-2 text-sm text-slate-400">
          {es ? 'Un archivo con tu perfil, transacciones, deudas, tarjetas, metas, suscripciones y activos.' : 'One file with your profile, transactions, debts, cards, goals, subscriptions and assets.'}
        </p>
        {dataMsg && <p className="mt-2 text-sm text-cyan-200">{dataMsg}</p>}
      </Block>

      <Block
        title={es ? 'Legal' : 'Legal'}
        desc={es ? 'Las reglas del servicio y cómo tratamos tus datos, en lenguaje claro.' : 'The service rules and how we treat your data, in plain language.'}
      >
        <div className="flex flex-col gap-2">
          <a href="/terms" className="text-cyan-300 hover:underline">{es ? 'Términos de uso' : 'Terms of use'}</a>
          <a href="/privacy" className="text-cyan-300 hover:underline">{es ? 'Política de privacidad' : 'Privacy policy'}</a>
        </div>
      </Block>

      <Block
        title={es ? 'Cuenta' : 'Account'}
        desc={es ? 'Tu correo, tu contraseña y tu sesión.' : 'Your email, your password and your session.'}
      >
        {!user ? (
          <p className="text-slate-400">{t('settings.noProfile')}</p>
        ) : (
          <dl className="space-y-2 mb-5">
            <div className="flex gap-4">
              <dt className="w-24 text-sm font-medium text-slate-200">{t('settings.name')}</dt>
              <dd className="text-white">{user.full_name || '-'}</dd>
            </div>
            <div className="flex gap-4">
              <dt className="w-24 text-sm font-medium text-slate-200">{t('settings.email')}</dt>
              <dd className="text-white break-all">{user.email || '-'}</dd>
            </div>
          </dl>
        )}
        <label className="text-sm font-medium text-slate-200">
          {es ? 'Cambiar contraseña' : 'Change password'}
        </label>
        <div className="flex gap-2 mt-2 flex-wrap">
          <PasswordInput value={newPassword} onChange={(e) => setNewPassword(e.target.value)}
            placeholder={es ? 'Nueva contraseña (mín. 8)' : 'New password (min. 8)'}
            className={inputCls} autoComplete="new-password" />
          <button disabled={passwordBusy || !newPassword} onClick={changePassword} className={btnCls}>
            {es ? 'Cambiar' : 'Change'}
          </button>
        </div>
        {passwordMsg && <p className="mt-2 text-sm text-cyan-200">{passwordMsg}</p>}
        <button onClick={() => logout()}
          className="mt-6 bg-white/10 text-white px-6 py-2 rounded-lg hover:bg-white/20">
          {t('settings.logout')}
        </button>
      </Block>

      <Block
        danger
        title={es ? 'Borrar mi cuenta' : 'Delete my account'}
        desc={es ? 'Borra tu cuenta y todos tus datos para siempre. No hay vuelta atrás: exporta antes si quieres guardarlos.' : 'Deletes your account and all your data forever. There is no undo: export first if you want to keep them.'}
      >
        <label className="text-sm text-slate-300">
          {es ? `Escribe ${deleteWord} para confirmar:` : `Type ${deleteWord} to confirm:`}
        </label>
        <div className="flex gap-2 mt-2 flex-wrap">
          <input value={deleteText} onChange={(e) => setDeleteText(e.target.value.toUpperCase())}
            placeholder={deleteWord} className={`${inputCls} font-mono`} />
          <button disabled={deleteBusy || deleteText !== deleteWord} onClick={deleteAccount}
            className="bg-red-600 text-white font-bold px-4 py-2 rounded-lg hover:bg-red-700 disabled:opacity-50">
            {deleteBusy ? (es ? 'Borrando…' : 'Deleting…') : (es ? 'Borrar mi cuenta' : 'Delete my account')}
          </button>
        </div>
      </Block>
    </div>
  )
}
