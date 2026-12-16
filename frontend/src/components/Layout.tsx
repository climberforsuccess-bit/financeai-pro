import Logo from './Logo'
import { useState, useEffect } from 'react'
import { useNavigate, useLocation } from 'react-router-dom'
import { useAuthStore, LAST_ACTIVITY_KEY, markActivity, isIdleExpired } from '../stores/authStore'
import { useLanguage } from '../context/LanguageContext'
import ReceiptScanner from './ReceiptScanner'
import FloatingAIChat from './FloatingAIChat'
import { usePlan } from '../lib/plan'
import LanguageToggle from './LanguageToggle'
import apiClient from '../services/apiClient'
import { upcomingDues } from '../lib/cardDue'
import { isAdminEmail } from '../lib/admin'
import { displayName } from '../lib/labels'
import {
  LayoutDashboard,
  CreditCard,
  TrendingDown,
  Target,
  FileText,
  Settings,
  LogOut,
  Menu,
  X,
  Zap,
  MessageSquare,
  ShieldCheck,
  MoreHorizontal,
  ArrowLeftRight
} from 'lucide-react'

interface LayoutProps {
  children: React.ReactNode
}

export default function Layout({ children }: LayoutProps) {
  const [sidebarOpen, setSidebarOpen] = useState(() => localStorage.getItem('sidebar-open') !== '0')
  const [dueSoon, setDueSoon] = useState(false)
  useEffect(() => { localStorage.setItem('sidebar-open', sidebarOpen ? '1' : '0') }, [sidebarOpen])
  // Indicador vivo: vencimiento de tarjeta en ≤7 días (o vencido).
  useEffect(() => { let alive = true; apiClient.get('/api/cards').then((r) => { if (!alive) return; const cards = r.data.data || []; setDueSoon(upcomingDues(cards).some((d: any) => d.daysLeft <= 7)) }).catch(() => {}); return () => { alive = false } }, [])
  const [mobileOpen, setMobileOpen] = useState(false)
  const navigate = useNavigate()
  const location = useLocation()
  const { user, logout } = useAuthStore()
  const { language, t } = useLanguage()
  const plan = usePlan()

  const menuItems = [
    { icon: LayoutDashboard, label: t('dashboard.title'), path: '/dashboard' },
    { icon: ArrowLeftRight, label: t('transactions.title'), path: '/transactions' },
    { icon: TrendingDown, label: t('debts.title'), path: '/debts' },
    { icon: Target, label: language === 'es' ? 'Metas' : 'Goals', path: '/goals' },
    { icon: CreditCard, label: language === 'es' ? 'Tarjetas' : 'Cards', path: '/cards' },
    { icon: Zap, label: language === 'es' ? 'Suscripciones' : 'Subscriptions', path: '/subscriptions' },
    { icon: FileText, label: language === 'es' ? 'Reportes' : 'Reports', path: '/reports' },
    { icon: MessageSquare, label: language === 'es' ? 'Asistente IA' : 'AI Assistant', path: '/ai-assistant' },
    { icon: Settings, label: t('common.settings') || (language === 'es' ? 'Configuración' : 'Settings'), path: '/settings' },
    ...(isAdminEmail(user?.email)
      ? [{ icon: ShieldCheck, label: 'Admin', path: '/admin' }]
      : [])
  ]

  // Cierre automático tras 15 minutos de inactividad (app financiera).
  // Marca de tiempo real: los temporizadores se duermen en segundo plano.
  useEffect(() => {
    let lastWrite = 0
    // Throttle: mousemove/scroll disparan sin parar; basta escribir cada 5 s.
    const touch = () => {
      const now = Date.now()
      if (now - lastWrite < 5000) return
      lastWrite = now
      markActivity()
    }
    const check = (): boolean => {
      if (isIdleExpired()) {
        localStorage.removeItem(LAST_ACTIVITY_KEY)
        logout()
        navigate('/login')
        return true
      }
      return false
    }
    // Si ya expiró, NO tocar la marca: hacerlo reviviría la sesión otros
    // 15 minutos si el cierre fallara o tardara.
    if (check()) return
    touch()
    const events = ['mousedown', 'keydown', 'touchstart', 'wheel', 'mousemove']
    events.forEach((e) => window.addEventListener(e, touch, { passive: true }))
    // El contenido desplaza dentro de <main>, no en window: capture lo caza.
    window.addEventListener('scroll', touch, { passive: true, capture: true })
    const onVisible = () => { if (document.visibilityState === 'visible') check() }
    document.addEventListener('visibilitychange', onVisible)
    window.addEventListener('focus', check)
    // iOS restaura pestañas desde bfcache sin visibilitychange fiable:
    // pageshow es el evento que sí dispara al revivir la página.
    window.addEventListener('pageshow', check)
    const interval = setInterval(check, 30000)
    return () => {
      events.forEach((e) => window.removeEventListener(e, touch))
      window.removeEventListener('scroll', touch, { capture: true })
      document.removeEventListener('visibilitychange', onVisible)
      window.removeEventListener('focus', check)
      window.removeEventListener('pageshow', check)
      clearInterval(interval)
    }
  }, [])

  const handleLogout = () => {
    logout()
    navigate('/login')
  }

  return (
    <div className="flex h-screen bg-[#081426]">
      {/* Fondo oscuro móvil */}
      {mobileOpen && (
        <div className="fixed inset-0 bg-black/60 z-30 lg:hidden" onClick={() => setMobileOpen(false)} />
      )}
      {/* Sidebar: cajón deslizable en móvil, fija en escritorio */}
      <aside className={`fixed inset-y-0 left-0 z-40 w-64 transform transition-transform duration-300 lg:static lg:translate-x-0 ${
        mobileOpen ? 'translate-x-0' : '-translate-x-full'
      } ${sidebarOpen ? 'lg:w-64' : 'lg:w-20'} bg-[#081426] text-white flex flex-col`}>
        {/* Logo */}
        <div className="p-6 border-b border-white/10 flex items-center justify-between">
          {(sidebarOpen || mobileOpen) && (<div className="flex items-center gap-3"><Logo size={42} /><div><h1 className="text-xl font-bold leading-none">FinanceAI <span className="text-cyan-300">Pro</span></h1><p className="mt-1 text-[10px] uppercase tracking-[0.2em] text-cyan-300/80">By Climberforsuccess</p></div></div>)}
          <button
            onClick={() => { if (window.innerWidth < 1024) setMobileOpen(false); else setSidebarOpen(!sidebarOpen) }}
            className="p-2 hover:bg-[#132c4f] rounded transition"
          >
            {sidebarOpen ? <X size={20} /> : <Menu size={20} />}
          </button>
        </div>

        {/* Navigation */}
        <nav className="flex-1 py-6 px-3 space-y-2 overflow-y-auto">
          {menuItems.map((item) => (
            <button
              key={item.path}
              title={!sidebarOpen && !mobileOpen ? item.label : undefined}
              aria-label={item.label}
              aria-current={location.pathname === item.path ? 'page' : undefined}
              onClick={() => { navigate(item.path); setMobileOpen(false) }}
              className={`relative w-full flex items-center gap-3 px-4 py-3 rounded-lg transition text-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300 ${location.pathname === item.path ? 'bg-cyan-300/15 text-cyan-200' : 'hover:bg-[#132c4f]'}`}
            >
              <span className="relative flex-shrink-0">
                <item.icon size={20} />
                {dueSoon && (item.path === '/cards' || item.path === '/debts') && (
                  <span aria-label={language === 'es' ? 'Vence algo esta semana' : 'Something is due this week'} className="absolute -top-1 -right-1 w-2.5 h-2.5 rounded-full bg-red-500 ring-2 ring-[#081426]" />
                )}
              </span>
              {(sidebarOpen || mobileOpen) && <span>{item.label}</span>}
            </button>
          ))}
          <a
            href={`mailto:climberforsuccess@gmail.com?subject=${encodeURIComponent('FinanceAI Pro feedback')}`}
            title={!sidebarOpen && !mobileOpen ? (language === 'es' ? 'Danos tu opinión' : 'Give us feedback') : undefined}
            aria-label={language === 'es' ? 'Danos tu opinión' : 'Give us feedback'}
            className="w-full flex items-center gap-3 px-4 py-3 rounded-lg transition text-sm text-cyan-200 hover:bg-[#132c4f] focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300"
          >
            <span className="flex-shrink-0 text-lg leading-none">💬</span>
            {(sidebarOpen || mobileOpen) && <span>{language === 'es' ? 'Danos tu opinión' : 'Give us feedback'}</span>}
          </a>
        </nav>

        {/* User & Logout */}
        <div className="border-t border-white/10 p-4">
          {(sidebarOpen || mobileOpen) ? (
            <div className="mb-4">
              <p className="text-sm text-slate-400">{language === 'es' ? 'Usuario' : 'User'}</p>
              <div className="mb-3"><LanguageToggle /></div>
              <p className="font-semibold text-white truncate flex items-center gap-2">
                <span className="truncate">{user?.email}</span>
                {plan === 'pro' && (
                  <span className="flex-shrink-0 bg-orange-500 text-white text-[10px] font-bold px-1.5 py-0.5 rounded-full">PRO</span>
                )}
              </p>
            </div>
          ) : null}
          <button
            onClick={handleLogout}
            className="w-full flex items-center gap-3 px-4 py-2 bg-orange-500 hover:bg-orange-600 rounded-lg transition text-sm"
          >
            <LogOut size={18} />
            {(sidebarOpen || mobileOpen) && <span>{language === 'es' ? 'Salir' : 'Logout'}</span>}
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <main className="flex-1 overflow-auto">
        {/* Header */}
        <header className="bg-[#081426] border-b border-white/10 px-4 sm:px-8 py-4 sticky top-0 z-10">
          <div className="flex justify-between items-center gap-3">
            <button
              onClick={() => setMobileOpen(true)}
              className="p-2 hover:bg-[#132c4f] rounded transition text-white lg:hidden"
              aria-label="Abrir menú"
            >
              <Menu size={22} />
            </button>
            <h2 className="text-xl sm:text-2xl font-bold text-white flex-1 truncate">
              {language === 'es' ? 'Hola' : 'Hello'}{displayName(user?.full_name, user?.email) ? `, ${displayName(user?.full_name, user?.email)}` : ''}
            </h2>
            <div className="flex items-center gap-4">
              <div className="w-10 h-10 bg-[#081426] rounded-full flex items-center justify-center text-white font-bold">
                {(displayName(user?.full_name, user?.email).charAt(0) || 'F').toUpperCase()}
              </div>
            </div>
          </div>
        </header>

        {/* Page Content */}
        <div className="p-4 sm:p-8 pb-28 lg:pb-8">
          {children}
        </div>
      </main>

      {/* Barra inferior móvil: lo más usado al alcance del pulgar */}
      <nav aria-label={language === 'es' ? 'Navegación principal' : 'Main navigation'} className="fixed bottom-0 inset-x-0 z-40 lg:hidden bg-[#081426]/95 backdrop-blur border-t border-white/10 pb-[env(safe-area-inset-bottom)]">
        <div className="grid grid-cols-5">
          {[
            { icon: LayoutDashboard, label: language === 'es' ? 'Inicio' : 'Home', path: '/dashboard' },
            { icon: CreditCard, label: language === 'es' ? 'Tarjetas' : 'Cards', path: '/cards', dot: dueSoon },
            { icon: TrendingDown, label: language === 'es' ? 'Deudas' : 'Debts', path: '/debts', dot: dueSoon },
            { icon: ArrowLeftRight, label: language === 'es' ? 'Movimientos' : 'Activity', path: '/transactions' },
          ].map((item) => (
            <button key={item.path} aria-label={item.label} aria-current={location.pathname === item.path ? 'page' : undefined}
              onClick={() => { navigate(item.path); setMobileOpen(false) }}
              className={`relative flex flex-col items-center gap-0.5 py-2 text-[11px] focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300 ${location.pathname === item.path ? 'text-cyan-300' : 'text-slate-400'}`}>
              <span className="relative"><item.icon size={22} />
                {item.dot && <span className="absolute -top-1 -right-1.5 w-2.5 h-2.5 rounded-full bg-red-500 ring-2 ring-[#081426]" />}
              </span>
              {item.label}
            </button>
          ))}
          <button aria-label={language === 'es' ? 'Más opciones' : 'More options'} aria-expanded={mobileOpen}
            onClick={() => setMobileOpen(true)}
            className={`relative flex flex-col items-center gap-0.5 py-2 text-[11px] focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300 ${mobileOpen ? 'text-cyan-300' : 'text-slate-400'}`}>
            <span className="relative"><MoreHorizontal size={22} />
              {plan === 'pro' && <span className="absolute -top-1.5 -right-3 bg-orange-500 text-white text-[8px] font-bold px-1 rounded-full">PRO</span>}
            </span>
            {language === 'es' ? 'Más' : 'More'}
          </button>
        </div>
      </nav>
      <ReceiptScanner />
      <FloatingAIChat />
    </div>
  )
}
