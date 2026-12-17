import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useLanguage } from '../context/LanguageContext'
import { useFoundersLeft, FOUNDER_LIMIT } from '../lib/pricing'

// Landing rediseñada 14-dic-2026: español primero, lo real que la app hace hoy,
// maqueta con datos de ejemplo marcados, sin cifras de usuarios inventadas,
// sin testimonios falsos. Precios decididos 14-dic-2026: Pro $7.99/mes o
// $59/año; Fundadores $4.99/mes de por vida, primeros 100 o hasta el
// 31-ene-2027. Contador real o «primeros 100» sin inventar (lib/pricing).

const copy = {
  es: {
    founderBand: (left: number | null) => left === null
      ? '🔥 Precio de fundador $4.99/mes de por vida — primeros 100 · hasta el 31 de enero'
      : `🔥 Precio de fundador $4.99/mes de por vida — quedan ${left} de ${FOUNDER_LIMIT} · hasta el 31 de enero`,
    login: 'Iniciar sesión',
    start: 'Empezar gratis',
    badge: 'Beta cerrada — buscamos 10 probadores',
    heroTitleA: 'Sal de deudas con un plan, ',
    heroTitleB: 'en tu idioma',
    heroSub:
      'Registra tus tarjetas y deudas, y la app te dice qué pagar primero, cuándo vences y en qué fecha quedas libre de deudas. Sin conectar tu banco. La IA explica con tus números; nunca inventa una cifra.',
    heroCta: 'Quiero ser probador',
    heroNote: 'Gratis durante la beta. Sin tarjeta para registrarte.',
    aboutTitle: 'Qué es FinanceAI Pro',
    aboutBody:
      'FinanceAI Pro es una aplicación web de finanzas personales en español e inglés que ayuda a organizar deudas, tarjetas de crédito, suscripciones, presupuestos y metas, con escáner de recibos y un asistente de IA que explica los números del propio usuario.',
    aboutGoogle:
      'El inicio de sesión con Google se usa únicamente para autenticar la cuenta del usuario (entrar sin crear otra contraseña); la app no accede a su Gmail, Drive, contactos ni a ningún otro dato de Google.',
    aboutMoney:
      'La app no conecta cuentas bancarias, no guarda ni mueve dinero del usuario: solo lleva los registros y cálculos que cada persona introduce.',
    example: 'Datos de ejemplo',
    mockFree: 'Libre de deudas el',
    mockDate: 'marzo 2028',
    mockMonths: 'faltan 27 meses pagando tus mínimos',
    mockCard: 'Tarjeta Ejemplo',
    mockDue: 'Vence en 6 días · mínimo $52',
    mockAttack: '🎯 Ataca esta primero',
    mockAsk: 'Preguntar IA',
    deviceTitle: 'Mírala en tu dispositivo',
    deviceSub: 'La misma app, en tu teléfono, tu tablet o tu computadora. Tú eliges dónde.',
    deviceComputer: 'Computadora',
    deviceTablet: 'Tablet',
    devicePhone: 'Teléfono',
    nav: ['Inicio', 'Tarjetas', 'Deudas', 'Movimientos', 'Más'],
    side: ['Inicio', 'Tarjetas', 'Deudas', 'Movimientos', 'Suscripciones', 'Metas', 'Reportes'],
    valueTitleA: 'Lo que la app ',
    valueTitleB: 'sí hace hoy',
    services: [
      {
        icon: '📸',
        title: 'Escáner de recibos',
        text: 'Foto al recibo y el gasto queda registrado en unos 10 segundos. Si el monto no se lee, te lo pregunta: no lo inventa.',
      },
      {
        icon: '🤖',
        title: 'IA en cada sección',
        text: 'En Tarjetas pregúntale cuál tiene menor interés o cuál te conviene para una compra. Responde con tus datos reales.',
      },
      {
        icon: '⏰',
        title: 'Vencimientos que avisan',
        text: 'Calendario de vencimientos y corte estimado de cada tarjeta, con aviso antes de la fecha para que no pagues cargos por pago tarde.',
      },
      {
        icon: '🎯',
        title: 'Orden de ataque',
        text: 'Tus deudas numeradas por avalancha, tu pago mínimo mensual total y un deslizador: ¿y si pago extra? Tú decides qué hacer con cada mínimo liberado.',
      },
      {
        icon: '💡',
        title: 'Suscripciones que sugieren ahorrar',
        text: 'Total mensual y anual, próximos cobros y sugerencias honestas: plan anual, compartir, pausar o una alternativa gratis según lo que ves.',
      },
      {
        icon: '🛟',
        title: 'Metas y fondo de emergencia',
        text: 'Fondo sugerido de 1, 3, 6 o 12 meses calculado con tu piso mensual real. Nada se crea sin tu sí.',
      },
    ],
    howTitle: 'Cómo funciona',
    steps: [
      { n: '1', title: 'Registra lo tuyo', text: 'Tus tarjetas con su vencimiento y tus deudas. Sin conectar el banco y sin dar tu Seguro Social.' },
      { n: '2', title: 'Ve tu plan', text: 'Orden de ataque, pago mínimo total y tu fecha libre de deudas, calculados con tus cifras.' },
      { n: '3', title: 'Avanza cada quincena', text: 'Escanea recibos, registra pagos y mira la fecha acercarse. La app te avisa antes de cada vencimiento.' },
    ],
    plansTitle: 'Planes honestos',
    freeName: 'Gratis',
    freePrice: '$0',
    freeItems: ['Registro completo: tarjetas, deudas, metas y suscripciones', 'Escáner de recibos: 2 al día, 20 al mes', '1 insight de IA al día', 'Exportar tus datos, siempre'],
    proName: 'Pro',
    proPrice: '$7.99/mes · $59/año',
    founderName: 'Fundador',
    founderPrice: '$4.99/mes de por vida',
    founderItems: ['Todo lo de Pro, para siempre a este precio', 'Para los primeros 100 o hasta el 31 de enero de 2027', 'Lo que llegue primero cierra la oferta'],
    proItems: ['Escáner 10 al día, sin tope mensual', 'Chat IA en cada sección, 10 al día', 'Avisos anticipados de vencimiento', 'Reportes PDF y comparaciones'],
    betaNote: 'Durante la beta cerrada, los 10 probadores usan todo gratis y nos dicen qué funciona y qué no.',
    faqTitle: 'Preguntas directas',
    faqs: [
      { q: '¿Conecta mi banco?', a: 'No. Tú registras tus tarjetas y deudas; la app nunca entra a tu banco ni pide tus claves bancarias.' },
      { q: '¿Guarda o mueve mi dinero?', a: 'Nunca. FinanceAI Pro solo lleva tus registros y tus cálculos. Tu dinero se queda donde está.' },
      { q: '¿En qué idioma está?', a: 'En español e inglés, con selector en la app y zona horaria según tu ciudad.' },
      { q: '¿La IA puede inventar números?', a: 'Las cuentas las hace un motor determinista con tus datos y una validación rechaza cifras que no salgan de ahí. La IA solo explica.' },
    ],
    leadTitle: 'Tu orden de pago por avalancha en 10 minutos',
    leadSub: 'Qué tarjeta pagar primero para dejar de regalarle interés al banco — sin hojas de cálculo.',
    leadIntro: '¿Tienes varias tarjetas y pagas "un poco a cada una"? Ese es el orden más caro que existe.',
    leadItems: [
      'Listar tus tarjetas en una tabla simple.',
      'Ordenarlas de la tasa (APR) más alta a la más baja.',
      'Saber exactamente a cuál va tu próximo dólar extra.',
    ],
    leadNote: 'Déjanos tu correo y te la enviamos. Sin spam, sin venderte humo: si luego quieres que la app lleve la cuenta por ti, existe; si no, la hoja es tuya igual. Y registrarte en la app sigue siendo gratis, con o sin hoja.',
    leadPlaceholder: 'Tu correo',
    leadButton: 'Enviarme la hoja',
    leadSending: 'Enviando…',
    leadDone: '✅ Revisa tu correo: tu hoja va en camino. Si no la ves, mira en Promociones o Spam.',
    leadError: 'No se pudo enviar. Revisa el correo e inténtalo de nuevo.',
    finalCta: 'Empieza gratis en la beta',
    footer: 'FinanceAI Pro by Climberforsuccess — Hecho para la comunidad latina en EE.UU.',
    privacy: 'Política de Privacidad',
    terms: 'Términos de Servicio',
  },
  en: {
    founderBand: (left: number | null) => left === null
      ? '🔥 Founder price $4.99/mo for life — first 100 · until January 31'
      : `🔥 Founder price $4.99/mo for life — ${left} of ${FOUNDER_LIMIT} left · until January 31`,
    login: 'Log in',
    start: 'Start free',
    badge: 'Closed beta — looking for 10 testers',
    heroTitleA: 'Get out of debt with a plan, ',
    heroTitleB: 'in your language',
    heroSub:
      'Log your cards and debts, and the app tells you what to pay first, when each payment is due, and the date you become debt-free. No bank connection. AI explains using your numbers; it never invents a figure.',
    heroCta: 'I want to be a tester',
    heroNote: 'Free during the beta. No card required to sign up.',
    aboutTitle: 'What FinanceAI Pro is',
    aboutBody:
      'FinanceAI Pro is a personal finance web application in Spanish and English that helps users organize debts, credit cards, subscriptions, budgets and goals, with a receipt scanner and an AI assistant that explains each user\'s own numbers.',
    aboutGoogle:
      'Google sign-in is used only to authenticate the user\'s account (signing in without creating another password); the app does not access their Gmail, Drive, contacts, or any other Google data.',
    aboutMoney:
      'The app does not connect bank accounts and does not hold or move the user\'s money: it only keeps the records and calculations each person enters.',
    example: 'Sample data',
    mockFree: 'Debt-free on',
    mockDate: 'March 2028',
    mockMonths: '27 months to go paying your minimums',
    mockCard: 'Sample Card',
    mockDue: 'Due in 6 days · minimum $52',
    mockAttack: '🎯 Attack this one first',
    mockAsk: 'Ask AI',
    deviceTitle: 'See it on your device',
    deviceSub: 'The same app, on your phone, your tablet or your computer. You choose where.',
    deviceComputer: 'Computer',
    deviceTablet: 'Tablet',
    devicePhone: 'Phone',
    nav: ['Home', 'Cards', 'Debts', 'Activity', 'More'],
    side: ['Home', 'Cards', 'Debts', 'Activity', 'Subscriptions', 'Goals', 'Reports'],
    valueTitleA: 'What the app ',
    valueTitleB: 'actually does today',
    services: [
      {
        icon: '📸',
        title: 'Receipt scanner',
        text: 'Snap a photo of the receipt and the expense is logged in about 10 seconds. If the amount is unreadable, it asks you: it never invents it.',
      },
      {
        icon: '🤖',
        title: 'AI in every section',
        text: 'In Cards, ask which one has the lowest interest or which to use for a purchase. It answers with your real data.',
      },
      {
        icon: '⏰',
        title: 'Due dates that warn you',
        text: 'A due-date calendar and estimated statement closing day for each card, with a heads-up before the date so you avoid late fees.',
      },
      {
        icon: '🎯',
        title: 'Attack order',
        text: 'Your debts numbered by avalanche, your total monthly minimum, and a slider: what if I pay extra? You decide what to do with each freed minimum.',
      },
      {
        icon: '💡',
        title: 'Subscriptions that suggest savings',
        text: 'Monthly and yearly totals, upcoming charges, and honest suggestions: annual plan, sharing, pausing, or a free alternative based on what you watch.',
      },
      {
        icon: '🛟',
        title: 'Goals and emergency fund',
        text: 'A suggested fund of 1, 3, 6 or 12 months calculated from your real monthly floor. Nothing is created without your yes.',
      },
    ],
    howTitle: 'How it works',
    steps: [
      { n: '1', title: 'Log what you have', text: 'Your cards with their due dates and your debts. No bank connection and no Social Security number.' },
      { n: '2', title: 'See your plan', text: 'Attack order, total monthly minimum, and your debt-free date, calculated from your figures.' },
      { n: '3', title: 'Move forward each payday', text: 'Scan receipts, log payments, and watch the date get closer. The app warns you before each due date.' },
    ],
    plansTitle: 'Honest plans',
    freeName: 'Free',
    freePrice: '$0',
    freeItems: ['Full tracking: cards, debts, goals and subscriptions', 'Receipt scanner: 2/day, 20/month', '1 AI insight per day', 'Export your data, always'],
    proName: 'Pro',
    proPrice: '$7.99/mo · $59/yr',
    founderName: 'Founder',
    founderPrice: '$4.99/mo for life',
    founderItems: ['Everything in Pro, at this price forever', 'For the first 100 or until January 31, 2027', 'Whichever comes first ends the offer'],
    proItems: ['Scanner 10/day, no monthly cap', 'AI chat in every section, 10/day', 'Advance due-date warnings', 'PDF reports and comparisons'],
    betaNote: 'During the closed beta, the 10 testers use everything free and tell us what works and what does not.',
    faqTitle: 'Straight answers',
    faqs: [
      { q: 'Does it connect to my bank?', a: 'No. You log your cards and debts; the app never enters your bank or asks for bank passwords.' },
      { q: 'Does it hold or move my money?', a: 'Never. FinanceAI Pro only keeps your records and calculations. Your money stays where it is.' },
      { q: 'What language is it in?', a: 'Spanish and English, with an in-app selector and time zone based on your city.' },
      { q: 'Can the AI invent numbers?', a: 'The math is done by a deterministic engine using your data, and validation rejects figures that do not come from there. AI only explains.' },
    ],
    leadTitle: 'Your avalanche payment order in 10 minutes',
    leadSub: 'Which card to pay first so you stop giving interest away to the bank — no spreadsheets.',
    leadIntro: 'Do you have several cards and pay "a little on each one"? That\'s the most expensive order there is.',
    leadItems: [
      'List your cards in a simple table.',
      'Sort them from the highest rate (APR) to the lowest.',
      'Know exactly where your next extra dollar goes.',
    ],
    leadNote: 'Leave us your email and we\'ll send it to you. No spam, no hype: if you later want the app to keep track for you, it exists; if not, the sheet is yours anyway. And signing up for the app stays free, with or without the sheet.',
    leadPlaceholder: 'Your email',
    leadButton: 'Send me the sheet',
    leadSending: 'Sending…',
    leadDone: '✅ Check your email: your sheet is on its way. If you don\'t see it, look in Promotions or Spam.',
    leadError: 'Could not send. Check the email and try again.',
    finalCta: 'Start free in the beta',
    footer: 'FinanceAI Pro by Climberforsuccess — Made for the Latino community in the U.S.',
    privacy: 'Privacy Policy',
    terms: 'Terms of Service',
  },
}


type Copy = typeof copy.es
type Device = 'computer' | 'tablet' | 'phone'

function ExampleHero({ c, compact = false }: { c: Copy; compact?: boolean }) {
  return (
    <div className="rounded-2xl border border-white/10 bg-[#0d2242] p-4">
      <p className="text-xs text-slate-400">{c.mockFree}</p>
      <p className={`${compact ? 'text-2xl' : 'text-3xl'} mt-1 font-extrabold text-cyan-300`}>{c.mockDate}</p>
      <p className="mt-1 text-xs text-slate-300">{c.mockMonths}</p>
      <div className="mt-3 h-2 overflow-hidden rounded-full bg-white/10">
        <div className="h-full w-1/3 rounded-full bg-gradient-to-r from-cyan-400 to-emerald-400" />
      </div>
    </div>
  )
}

function ExampleCard({ c, compact = false }: { c: Copy; compact?: boolean }) {
  return (
    <div className="rounded-2xl bg-gradient-to-br from-indigo-700 via-blue-800 to-[#132c4f] p-4 shadow-lg">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="truncate text-[10px] uppercase tracking-widest text-blue-200">Banco Ejemplo</p>
          <p className="truncate text-sm font-semibold">{c.mockCard} ···· 1234</p>
        </div>
        <span className="shrink-0 rounded-full bg-red-500/90 px-2 py-0.5 text-[11px] font-bold">88%</span>
      </div>
      <p className={`${compact ? 'text-2xl' : 'text-3xl'} mt-3 font-extrabold`}>$4,320</p>
      <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-white/15">
        <div className="h-full w-[88%] rounded-full bg-red-400" />
      </div>
      <p className="mt-2 text-xs text-blue-100">{c.mockDue}</p>
      <p className="mt-2 inline-block rounded-full bg-amber-400 px-2.5 py-1 text-[11px] font-bold text-[#081426]">{c.mockAttack}</p>
    </div>
  )
}

function DevicePreview({ c }: { c: Copy }) {
  const [device, setDevice] = useState<Device>('phone')
  const buttons: { id: Device; label: string; icon: string }[] = [
    { id: 'computer', label: c.deviceComputer, icon: '🖥️' },
    { id: 'tablet', label: c.deviceTablet, icon: '▭' },
    { id: 'phone', label: c.devicePhone, icon: '📱' },
  ]
  const maxWidth = device === 'phone' ? 320 : device === 'tablet' ? 580 : 820

  return (
    <section className="mx-auto max-w-6xl overflow-hidden px-5 pb-20">
      <style>{`@keyframes deviceIn { from { opacity: 0; transform: translateY(10px) scale(.985); } to { opacity: 1; transform: none; } }`}</style>
      <h2 className="text-center text-3xl font-bold sm:text-4xl">{c.deviceTitle}</h2>
      <p className="mx-auto mt-3 max-w-xl text-center text-slate-300">{c.deviceSub}</p>
      <div className="mt-8 flex flex-wrap justify-center gap-2" role="group" aria-label={c.deviceTitle}>
        {buttons.map((b) => (
          <button
            key={b.id}
            type="button"
            aria-pressed={device === b.id}
            onClick={() => setDevice(b.id)}
            className={`rounded-full px-5 py-2.5 text-sm font-bold transition ${device === b.id ? 'bg-cyan-300 text-[#081426] shadow-[0_0_24px_rgba(103,232,249,0.35)]' : 'border border-white/20 text-slate-200 hover:border-cyan-300/60 hover:text-white'}`}
          >
            <span aria-hidden="true">{b.icon} </span>{b.label}
          </button>
        ))}
      </div>

      <div className="relative mx-auto mt-10 w-full transition-all duration-500 ease-out" style={{ maxWidth }}>
        <span className="absolute -top-3 right-3 z-20 rounded-full bg-amber-400 px-3 py-1 text-[11px] font-bold uppercase tracking-wide text-[#081426] shadow">
          {c.example}
        </span>
        <div key={device} style={{ animation: 'deviceIn .45s ease both' }} aria-hidden="true">
          {device === 'phone' && (
            <div className="overflow-hidden rounded-[2.6rem] border-[10px] border-slate-700 bg-[#081426] shadow-[0_24px_60px_rgba(0,0,0,0.5)]">
              <div className="flex justify-center pt-2"><span className="h-5 w-24 rounded-full bg-slate-800" /></div>
              <div className="relative space-y-3 p-4 pb-3">
                <ExampleHero c={c} compact />
                <ExampleCard c={c} compact />
                <div className="flex flex-col items-end gap-2 pr-1">
                  <span className="rounded-full bg-amber-400 px-3 py-1.5 text-xs font-bold text-[#081426] shadow-lg">✨ {c.mockAsk}</span>
                  <span className="flex h-11 w-11 items-center justify-center rounded-full bg-cyan-300 text-lg shadow-lg">📸</span>
                </div>
              </div>
              <nav className="grid grid-cols-5 border-t border-white/10 bg-[#0d2242] px-1 py-2 text-center text-[10px] text-slate-300">
                {c.nav.map((n, i) => (
                  <span key={n} className={i === 0 ? 'font-bold text-cyan-300' : ''}>
                    <span className="block text-sm leading-none">{['⌂', '▭', '↘', '⇄', '•••'][i]}</span>
                    <span className="mt-1 block truncate">{n}</span>
                  </span>
                ))}
              </nav>
            </div>
          )}

          {device === 'tablet' && (
            <div className="overflow-hidden rounded-[1.8rem] border-[12px] border-slate-700 bg-[#081426] shadow-[0_24px_60px_rgba(0,0,0,0.5)]">
              <div className="flex justify-center py-1.5"><span className="h-1.5 w-1.5 rounded-full bg-slate-500" /></div>
              <div className="relative grid gap-3 p-4 sm:grid-cols-2">
                <ExampleHero c={c} />
                <ExampleCard c={c} />
                <div className="flex items-center justify-between gap-2 rounded-2xl border border-white/10 bg-[#0d2242] p-4 sm:col-span-2">
                  <p className="text-sm text-slate-200">{c.mockDue}</p>
                  <span className="shrink-0 rounded-full bg-amber-400 px-3 py-1.5 text-xs font-bold text-[#081426]">✨ {c.mockAsk}</span>
                </div>
              </div>
              <nav className="grid grid-cols-5 border-t border-white/10 bg-[#0d2242] px-2 py-2.5 text-center text-[11px] text-slate-300">
                {c.nav.map((n, i) => <span key={n} className={i === 0 ? 'font-bold text-cyan-300' : ''}>{n}</span>)}
              </nav>
            </div>
          )}

          {device === 'computer' && (
            <div className="overflow-hidden rounded-2xl border border-white/15 bg-[#081426] shadow-[0_24px_60px_rgba(0,0,0,0.5)]">
              <div className="flex items-center gap-3 border-b border-white/10 bg-[#0d2242] px-4 py-2.5">
                <span className="flex shrink-0 gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-full bg-red-400" />
                  <span className="h-2.5 w-2.5 rounded-full bg-amber-400" />
                  <span className="h-2.5 w-2.5 rounded-full bg-emerald-400" />
                </span>
                <span className="min-w-0 flex-1 truncate rounded-md bg-white/5 px-3 py-1 text-center text-xs text-slate-300">🔒 climberforsuccess.online</span>
              </div>
              <div className="flex">
                <aside className="w-24 shrink-0 border-r border-white/10 bg-[#0a1a33] p-3 sm:w-40 sm:p-4">
                  <p className="truncate text-xs font-bold sm:text-sm">FinanceAI Pro</p>
                  <p className="mt-0.5 hidden text-[9px] uppercase tracking-[0.18em] text-cyan-300 sm:block">By Climberforsuccess</p>
                  <ul className="mt-4 space-y-1 text-[11px] text-slate-300 sm:text-sm">
                    {c.side.map((n, i) => (
                      <li key={n} className={`truncate rounded-lg px-2 py-1.5 ${i === 0 ? 'bg-cyan-300/15 font-bold text-cyan-200' : ''}`}>{n}</li>
                    ))}
                  </ul>
                </aside>
                <div className="grid min-w-0 flex-1 gap-3 p-3 sm:grid-cols-2 sm:p-5">
                  <ExampleHero c={c} />
                  <ExampleCard c={c} />
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-white/10 bg-[#0d2242] p-4 sm:col-span-2">
                    <p className="text-sm text-slate-200">{c.mockDue}</p>
                    <span className="rounded-full bg-amber-400 px-3 py-1.5 text-xs font-bold text-[#081426]">✨ {c.mockAsk}</span>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </section>
  )
}

// Lead magnet de deuda (16-dic-2026): captura opcional. Dos puertas, no un
// peaje: el registro de la app sigue libre, la hoja es opcional.
const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:3001'

function LeadMagnetSection({ c, language }: { c: Copy; language: 'es' | 'en' }) {
  const [email, setEmail] = useState('')
  const [state, setState] = useState<'idle' | 'sending' | 'done' | 'error'>('idle')

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    if (state === 'sending') return
    setState('sending')
    try {
      const res = await fetch(`${API_URL}/api/lead-magnet`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: email.trim(), lang: language }),
      })
      if (!res.ok) throw new Error('bad')
      setState('done')
    } catch {
      setState('error')
    }
  }

  return (
    <section className="mx-auto max-w-4xl px-5 pb-20">
      <div className="rounded-3xl border border-cyan-300/30 bg-[#132c4f] p-8 sm:p-10">
        <p className="text-3xl" aria-hidden="true">🧾</p>
        <h2 className="mt-3 text-3xl font-bold sm:text-4xl">{c.leadTitle}</h2>
        <p className="mt-2 text-lg text-cyan-200">{c.leadSub}</p>
        <p className="mt-5 text-slate-200">{c.leadIntro}</p>
        <p className="mt-4 text-slate-300">{language === 'es' ? 'Con esta hoja gratuita en español vas a:' : 'With this free sheet you will:'}</p>
        <ol className="mt-3 list-decimal space-y-2 pl-6 text-slate-200">
          {c.leadItems.map((i) => <li key={i}>{i}</li>)}
        </ol>
        <p className="mt-5 text-slate-300">{c.leadNote}</p>
        {state === 'done' ? (
          <p className="mt-6 rounded-xl border border-emerald-400/40 bg-emerald-400/10 px-5 py-4 font-semibold text-emerald-200" role="status">
            {c.leadDone}
          </p>
        ) : (
          <form onSubmit={submit} className="mt-6 flex flex-col gap-3 sm:flex-row">
            <label className="sr-only" htmlFor="lead-email">{c.leadPlaceholder}</label>
            <input
              id="lead-email"
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder={c.leadPlaceholder}
              className="min-w-0 flex-1 rounded-xl border border-white/20 bg-[#0d2242] px-5 py-3.5 text-white placeholder:text-slate-400 focus:border-cyan-300 focus:outline-none"
            />
            <button
              type="submit"
              disabled={state === 'sending'}
              className="rounded-xl bg-cyan-300 px-7 py-3.5 font-bold text-[#081426] transition hover:bg-cyan-200 disabled:opacity-60"
            >
              {state === 'sending' ? c.leadSending : c.leadButton}
            </button>
          </form>
        )}
        {state === 'error' && (
          <p className="mt-3 text-sm font-medium text-red-300" role="alert">{c.leadError}</p>
        )}
      </div>
    </section>
  )
}

export default function Landing() {
  const { language, setLanguage } = useLanguage()
  const c = copy[language]
  const foundersLeft = useFoundersLeft()

  return (
    <div className="min-h-screen bg-[#081426] text-white">
      {/* Banda de fundador: naranja de contraste sobre navy */}
      <div className="bg-orange-500 px-4 py-2.5 text-center text-sm font-bold text-white sm:text-base">
        {c.founderBand(foundersLeft)}
      </div>
      <header className="border-b border-white/10">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-5 py-5">
          <div>
            <p className="text-xl font-bold leading-none">FinanceAI Pro</p>
            <p className="mt-1 text-[11px] uppercase tracking-[0.2em] text-cyan-300">By Climberforsuccess</p>
          </div>
          <div className="flex items-center gap-3">
            <div className="flex overflow-hidden rounded-lg border border-white/20 text-xs font-semibold">
              <button onClick={() => setLanguage('es')} className={`px-2.5 py-1.5 ${language === 'es' ? 'bg-cyan-300 text-[#081426]' : 'text-slate-300'}`}>ES</button>
              <button onClick={() => setLanguage('en')} className={`px-2.5 py-1.5 ${language === 'en' ? 'bg-cyan-300 text-[#081426]' : 'text-slate-300'}`}>EN</button>
            </div>
            <Link to="/login" className="hidden text-sm font-medium text-slate-200 hover:text-white sm:block">{c.login}</Link>
            <Link to="/login" className="rounded-lg border border-cyan-300 px-4 py-2 text-sm font-semibold text-cyan-200 transition hover:bg-cyan-300 hover:text-[#081426]">
              {c.start}
            </Link>
          </div>
        </div>
      </header>

      {/* Hero + maqueta */}
      <section className="mx-auto grid max-w-6xl items-center gap-12 px-5 pb-16 pt-14 lg:grid-cols-2 lg:pt-20">
        <div className="text-center lg:text-left">
          <p className="mb-5 inline-block rounded-full border border-orange-400/50 bg-orange-500/10 px-4 py-1 text-sm font-medium text-orange-300">
            {c.badge}
          </p>
          <h1 className="text-4xl font-extrabold leading-tight sm:text-5xl">
            {c.heroTitleA}<span className="text-cyan-300">{c.heroTitleB}</span>
          </h1>
          <p className="mx-auto mt-6 max-w-xl text-lg text-slate-300 lg:mx-0">{c.heroSub}</p>
          <Link
            to="/login"
            className="mt-9 inline-block rounded-xl bg-cyan-300 px-8 py-4 text-lg font-bold text-[#081426] shadow-[0_0_40px_rgba(103,232,249,0.35)] transition hover:bg-cyan-200"
          >
            {c.heroCta}
          </Link>
          <p className="mt-4 text-sm text-slate-400">{c.heroNote}</p>
        </div>

        {/* Maqueta CSS con datos de ejemplo */}
        <div className="relative mx-auto w-full max-w-md" aria-hidden="true">
          <span className="absolute -top-3 right-3 z-10 rounded-full bg-amber-400 px-3 py-1 text-[11px] font-bold uppercase tracking-wide text-[#081426]">
            {c.example}
          </span>
          <div className="rounded-3xl border border-white/10 bg-[#132c4f] p-6 shadow-[0_24px_60px_rgba(0,0,0,0.45)]">
            <p className="text-sm text-slate-400">{c.mockFree}</p>
            <p className="mt-1 text-4xl font-extrabold text-cyan-300">{c.mockDate}</p>
            <p className="mt-1 text-sm text-slate-300">{c.mockMonths}</p>
            <div className="mt-4 h-2.5 overflow-hidden rounded-full bg-white/10">
              <div className="h-full w-1/3 rounded-full bg-gradient-to-r from-cyan-400 to-emerald-400" />
            </div>
            <div className="mt-6 rounded-2xl bg-gradient-to-br from-indigo-700 via-blue-800 to-[#132c4f] p-5 shadow-lg">
              <div className="flex items-start justify-between">
                <div>
                  <p className="text-xs uppercase tracking-widest text-blue-200">Banco Ejemplo</p>
                  <p className="font-semibold">{c.mockCard} ···· 1234</p>
                </div>
                <span className="rounded-full bg-red-500/90 px-2.5 py-1 text-xs font-bold">88%</span>
              </div>
              <p className="mt-5 text-3xl font-extrabold">$4,320</p>
              <p className="mt-2 text-sm text-blue-100">{c.mockDue}</p>
              <p className="mt-3 inline-block rounded-full bg-amber-400 px-3 py-1 text-xs font-bold text-[#081426]">{c.mockAttack}</p>
            </div>
            <div className="mt-5 flex justify-end">
              <span className="rounded-full bg-amber-400 px-4 py-2 text-sm font-bold text-[#081426] shadow-lg">✨ {c.mockAsk}</span>
            </div>
          </div>
        </div>
      </section>

      {/* Qué es FinanceAI Pro: propósito claro de la app (cumplimiento Google) */}
      <section className="mx-auto max-w-4xl px-5 pb-20">
        <div className="rounded-3xl border border-cyan-300/30 bg-[#132c4f] p-8">
          <h2 className="text-center text-3xl font-bold sm:text-4xl">{c.aboutTitle}</h2>
          <p className="mt-6 text-lg leading-relaxed text-slate-200">{c.aboutBody}</p>
          <p className="mt-4 leading-relaxed text-slate-300">{c.aboutGoogle}</p>
          <p className="mt-4 leading-relaxed text-slate-300">{c.aboutMoney}</p>
          <div className="mt-6 flex flex-wrap justify-center gap-6">
            <Link to="/privacy" className="font-semibold text-cyan-300 underline decoration-cyan-300/50 underline-offset-4 hover:text-cyan-200">{c.privacy}</Link>
            <Link to="/terms" className="font-semibold text-cyan-300 underline decoration-cyan-300/50 underline-offset-4 hover:text-cyan-200">{c.terms}</Link>
          </div>
        </div>
      </section>

      <DevicePreview c={c} />

      <LeadMagnetSection c={c} language={language} />

      {/* Valor real de hoy */}
      <section className="mx-auto max-w-6xl px-5 pb-20">
        <h2 className="text-center text-3xl font-bold sm:text-4xl">
          {c.valueTitleA}<span className="text-cyan-300">{c.valueTitleB}</span>
        </h2>
        <div className="mt-12 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {c.services.map((s) => (
            <article key={s.title} className="rounded-2xl border border-white/10 bg-[#132c4f] p-6 transition hover:border-cyan-300/40">
              <p className="text-3xl" aria-hidden="true">{s.icon}</p>
              <h3 className="mt-3 text-lg font-semibold text-cyan-200">{s.title}</h3>
              <p className="mt-2 text-slate-300">{s.text}</p>
            </article>
          ))}
        </div>
      </section>

      {/* Cómo funciona */}
      <section className="mx-auto max-w-6xl px-5 pb-20">
        <h2 className="text-center text-3xl font-bold sm:text-4xl">{c.howTitle}</h2>
        <div className="mt-12 grid gap-6 md:grid-cols-3">
          {c.steps.map((s) => (
            <div key={s.n} className="rounded-2xl border border-white/10 bg-[#132c4f] p-6 text-center">
              <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-cyan-300 text-xl font-extrabold text-[#081426]">{s.n}</span>
              <h3 className="mt-4 text-lg font-semibold">{s.title}</h3>
              <p className="mt-2 text-slate-300">{s.text}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Planes */}
      <section className="mx-auto max-w-6xl px-5 pb-20">
        <h2 className="text-center text-3xl font-bold sm:text-4xl">{c.plansTitle}</h2>
        <div className="mx-auto mt-12 grid max-w-5xl gap-6 md:grid-cols-3">
          <article className="rounded-3xl border border-white/10 bg-[#132c4f] p-8">
            <h3 className="text-xl font-bold">{c.freeName}</h3>
            <p className="mt-3 text-4xl font-extrabold">{c.freePrice}</p>
            <ul className="mt-6 space-y-3 text-slate-300">
              {c.freeItems.map((i) => <li key={i}>✅ {i}</li>)}
            </ul>
          </article>
          <article className="rounded-3xl border border-amber-400/50 bg-[#132c4f] p-8">
            <h3 className="text-xl font-bold text-amber-300">{c.proName}</h3>
            <p className="mt-3 text-2xl font-extrabold">{c.proPrice}</p>
            <ul className="mt-6 space-y-3 text-slate-300">
              {c.proItems.map((i) => <li key={i}>✅ {i}</li>)}
            </ul>
          </article>
          <article className="rounded-3xl border-2 border-orange-500 bg-orange-500/10 p-8">
            <h3 className="text-xl font-bold text-orange-400">🔥 {c.founderName}</h3>
            <p className="mt-3 text-2xl font-extrabold">{c.founderPrice}</p>
            <ul className="mt-6 space-y-3 text-slate-200">
              {c.founderItems.map((i) => <li key={i}>✅ {i}</li>)}
            </ul>
          </article>
        </div>
        <p className="mx-auto mt-8 max-w-2xl text-center text-slate-300">{c.betaNote}</p>
        <div className="mt-8 text-center">
          <Link to="/login" className="inline-block rounded-xl bg-cyan-300 px-8 py-4 text-lg font-bold text-[#081426] transition hover:bg-cyan-200">
            {c.finalCta}
          </Link>
        </div>
      </section>

      {/* FAQ */}
      <section className="mx-auto max-w-4xl px-5 pb-24">
        <h2 className="text-center text-3xl font-bold sm:text-4xl">{c.faqTitle}</h2>
        <div className="mt-10 space-y-4">
          {c.faqs.map((f) => (
            <article key={f.q} className="rounded-2xl border border-white/10 bg-[#132c4f] p-6">
              <h3 className="font-semibold text-cyan-200">{f.q}</h3>
              <p className="mt-2 text-slate-300">{f.a}</p>
            </article>
          ))}
        </div>
      </section>

      <footer className="border-t border-white/10 py-8 text-center text-sm text-slate-400">
        {c.footer}
        <div className="mt-3 flex justify-center gap-6">
          <Link to="/privacy" className="hover:text-cyan-300">{c.privacy}</Link>
          <Link to="/terms" className="hover:text-cyan-300">{c.terms}</Link>
        </div>
      </footer>
    </div>
  )
}
