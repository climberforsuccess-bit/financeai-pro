import { useState } from 'react'
import { useNavigate, useLocation } from 'react-router-dom'
import { useAuthStore } from '../stores/authStore'
import { useLanguage } from '../context/LanguageContext'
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
  MessageSquare
} from 'lucide-react'

interface LayoutProps {
  children: React.ReactNode
}

export default function Layout({ children }: LayoutProps) {
  const [sidebarOpen, setSidebarOpen] = useState(true)
  const navigate = useNavigate()
  const location = useLocation()
  const { user, logout } = useAuthStore()
  const { language, t } = useLanguage()

  const menuItems = [
    { icon: LayoutDashboard, label: t('dashboard.title'), path: '/dashboard' },
    { icon: CreditCard, label: t('transactions.title'), path: '/transactions' },
    { icon: TrendingDown, label: t('debts.title'), path: '/debts' },
    { icon: Target, label: language === 'es' ? 'Metas' : 'Goals', path: '/goals' },
    { icon: CreditCard, label: language === 'es' ? 'Tarjetas' : 'Cards', path: '/cards' },
    { icon: Zap, label: language === 'es' ? 'Suscripciones' : 'Subscriptions', path: '/subscriptions' },
    { icon: FileText, label: language === 'es' ? 'Reportes' : 'Reports', path: '/reports' },
    { icon: MessageSquare, label: language === 'es' ? 'Asistente IA' : 'AI Assistant', path: '/ai-assistant' },
    { icon: Settings, label: t('common.settings') || (language === 'es' ? 'Configuración' : 'Settings'), path: '/settings' }
  ]

  const handleLogout = () => {
    logout()
    navigate('/login')
  }

  return (
    <div className="flex h-screen bg-[#081426]">
      {/* Sidebar */}
      <aside className={`${
        sidebarOpen ? 'w-64' : 'w-20'
      } bg-[#081426] text-white transition-all duration-300 flex flex-col`}>
        {/* Logo */}
        <div className="p-6 border-b border-white/10 flex items-center justify-between">
          {sidebarOpen && (<div><h1 className="text-xl font-bold leading-none">FinanceAI <span className="text-cyan-300">Pro</span></h1><p className="mt-1 text-[10px] uppercase tracking-[0.2em] text-cyan-300/80">By Climberforsuccess</p></div>)}
          <button
            onClick={() => setSidebarOpen(!sidebarOpen)}
            className="p-2 hover:bg-[#0e2140] rounded transition"
          >
            {sidebarOpen ? <X size={20} /> : <Menu size={20} />}
          </button>
        </div>

        {/* Navigation */}
        <nav className="flex-1 py-6 px-3 space-y-2 overflow-y-auto">
          {menuItems.map((item) => (
            <button
              key={item.path}
              onClick={() => navigate(item.path)}
              className={`w-full flex items-center gap-3 px-4 py-3 rounded-lg transition text-sm ${location.pathname === item.path ? 'bg-cyan-300/15 text-cyan-200' : 'hover:bg-[#0e2140]'}`}
            >
              <item.icon size={20} className="flex-shrink-0" />
              {sidebarOpen && <span>{item.label}</span>}
            </button>
          ))}
        </nav>

        {/* User & Logout */}
        <div className="border-t border-white/10 p-4">
          {sidebarOpen ? (
            <div className="mb-4">
              <p className="text-sm text-slate-400">{language === 'es' ? 'Usuario' : 'User'}</p>
              <p className="font-semibold text-white truncate">{user?.email}</p>
            </div>
          ) : null}
          <button
            onClick={handleLogout}
            className="w-full flex items-center gap-3 px-4 py-2 bg-orange-500 hover:bg-orange-600 rounded-lg transition text-sm"
          >
            <LogOut size={18} />
            {sidebarOpen && <span>{language === 'es' ? 'Salir' : 'Logout'}</span>}
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <main className="flex-1 overflow-auto">
        {/* Header */}
        <header className="bg-[#081426] border-b border-white/10 px-8 py-4 sticky top-0 z-10">
          <div className="flex justify-between items-center">
            <h2 className="text-2xl font-bold text-white">
              {language === 'es' ? 'Hola' : 'Hello'}, {user?.full_name || user?.email}
            </h2>
            <div className="flex items-center gap-4">
              <div className="w-10 h-10 bg-[#081426] rounded-full flex items-center justify-center text-white font-bold">
                {(user?.full_name?.charAt(0) || user?.email?.charAt(0) || 'U').toUpperCase()}
              </div>
            </div>
          </div>
        </header>

        {/* Page Content */}
        <div className="p-8">
          {children}
        </div>
      </main>
    </div>
  )
}
