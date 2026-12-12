import { Link } from 'react-router-dom'

// Landing reescrita 12-dic-2026 a partir de la antigua:
// misma paleta (marino / cian / naranja), servicios reales de la app actual,
// sin cifras inventadas ni urgencia falsa.
const services = [
  {
    title: 'Plan de salida de deuda',
    text: 'Avalancha o bola de nieve con tus cifras reales: cuánto interés pagas al mes y qué deuda atacar primero.',
  },
  {
    title: 'Action Center por impacto',
    text: 'Acciones ordenadas por dólares al mes, no por corazonadas. La primera acción es la que más dinero te ahorra.',
  },
  {
    title: 'IA que no inventa cifras',
    text: 'Las cuentas las hace un motor determinista; la IA solo explica. Cada número que ves salió de tus datos.',
  },
  {
    title: 'Tarjetas bajo control',
    text: 'Utilización, límites y APR de cada tarjeta en un solo lugar, con alerta cuando una te está costando caro.',
  },
  {
    title: 'Suscripciones visibles',
    text: 'Todo lo que se cobra solo, normalizado a costo mensual real, para decidir qué se queda y qué se va.',
  },
  {
    title: 'Metas y flujo de 30 días',
    text: 'Ingresos, gastos y flujo neto del último mes, junto al avance de tus metas de ahorro.',
  },
]

export default function Landing() {
  return (
    <div className="min-h-screen bg-[#081426] text-white">
      {/* Barra superior */}
      <header className="border-b border-white/10">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-6 py-5">
          <div>
            <p className="text-xl font-bold leading-none">FinanceAI Pro</p>
            <p className="mt-1 text-[11px] uppercase tracking-[0.2em] text-cyan-300">
              By Climberforsuccess
            </p>
          </div>
          <div className="flex items-center gap-3">
            <Link to="/login" className="text-sm font-medium text-slate-200 hover:text-white">
              Iniciar sesión
            </Link>
            <Link
              to="/login"
              className="rounded-lg border border-cyan-300 px-4 py-2 text-sm font-semibold text-cyan-200 transition hover:bg-cyan-300 hover:text-[#081426]"
            >
              Empezar Gratis
            </Link>
          </div>
        </div>
      </header>

      {/* Hero */}
      <section className="mx-auto max-w-6xl px-6 pb-16 pt-20 text-center">
        <p className="mb-5 inline-block rounded-full border border-orange-400/50 bg-orange-500/10 px-4 py-1 text-sm font-medium text-orange-300">
          Beta cerrada — buscamos 10 probadores
        </p>
        <h1 className="mx-auto max-w-4xl text-4xl font-extrabold leading-tight sm:text-6xl">
          Toma el control de tus <span className="text-cyan-300">finanzas con IA</span>
        </h1>
        <p className="mx-auto mt-6 max-w-2xl text-lg text-slate-300">
          Gestiona tus deudas, tarjetas y suscripciones en español, con un plan de salida
          calculado con tus cifras reales. La IA explica; nunca inventa un número.
        </p>
        <Link
          to="/login"
          className="mt-10 inline-block rounded-xl bg-cyan-300 px-8 py-4 text-lg font-bold text-[#081426] shadow-[0_0_40px_rgba(103,232,249,0.35)] transition hover:bg-cyan-200"
        >
          Empezar Gratis Ahora
        </Link>
        <p className="mt-4 text-sm text-slate-400">
          Sin tarjeta para registrarte. Tus datos son tuyos: nadie más puede verlos.
        </p>
      </section>

      {/* Servicios */}
      <section className="mx-auto max-w-6xl px-6 pb-20">
        <h2 className="text-center text-3xl font-bold sm:text-4xl">
          Lo que la app <span className="text-cyan-300">sí hace hoy</span>
        </h2>
        <div className="mt-12 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {services.map((s) => (
            <article
              key={s.title}
              className="rounded-2xl border border-white/10 bg-[#0e2140] p-6 transition hover:border-cyan-300/40"
            >
              <h3 className="text-lg font-semibold text-cyan-200">{s.title}</h3>
              <p className="mt-3 text-slate-300">{s.text}</p>
            </article>
          ))}
        </div>
      </section>

      {/* Precio beta */}
      <section className="mx-auto max-w-6xl px-6 pb-24">
        <div className="mx-auto max-w-2xl rounded-3xl bg-gradient-to-br from-orange-500 to-orange-600 p-8 text-center shadow-[0_20px_60px_rgba(249,115,22,0.35)]">
          <p className="text-sm font-semibold uppercase tracking-widest text-orange-100">
            Precio de fundador — beta
          </p>
          <p className="mt-4 text-5xl font-extrabold">
            $0 <span className="text-xl font-medium text-orange-100">durante la beta</span>
          </p>
          <p className="mx-auto mt-4 max-w-md text-orange-50">
            Los 10 probadores usan todo gratis y nos dicen qué funciona y qué no.
            El precio final se decide con ellos, no antes.
          </p>
          <Link
            to="/login"
            className="mt-8 inline-block rounded-xl bg-white px-8 py-3 font-bold text-orange-600 transition hover:bg-orange-50"
          >
            Quiero ser probador
          </Link>
        </div>
      </section>

      <footer className="border-t border-white/10 py-8 text-center text-sm text-slate-400">
        FinanceAI Pro by Climberforsuccess — Hecho para la comunidad latina en EE.UU.
        <div className="mt-3 flex justify-center gap-6">
          <Link to="/privacy" className="hover:text-cyan-300">Política de Privacidad</Link>
          <Link to="/terms" className="hover:text-cyan-300">Términos de Servicio</Link>
        </div>
      </footer>
    </div>
  )
}
