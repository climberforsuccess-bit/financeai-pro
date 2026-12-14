import { BrowserRouter as Router, Routes, Route, Navigate } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { useAuthStore } from './stores/authStore'
import Layout from './components/Layout'
import LegalAcceptance from './components/LegalAcceptance'
import { OAUTH_ERROR_KEY } from './lib/googleAuth'
import Login from './pages/Login'
import ResetPassword from './pages/ResetPassword'
import Landing from './pages/Landing'
import { Privacy, Terms } from './pages/Legal'
const Dashboard = lazy(() => import('./pages/Dashboard'))
const Transactions = lazy(() => import('./pages/Transactions'))
const Debts = lazy(() => import('./pages/Debts'))
const Goals = lazy(() => import('./pages/Goals'))
const Cards = lazy(() => import('./pages/Cards'))
const Subscriptions = lazy(() => import('./pages/Subscriptions'))
const Reports = lazy(() => import('./pages/Reports'))
const AIAssistant = lazy(() => import('./pages/AIAssistant'))
const Settings = lazy(() => import('./pages/Settings'))
const Admin = lazy(() => import('./pages/Admin'))
import { useEffect, Suspense, lazy } from 'react'
import ErrorBoundary from './components/ErrorBoundary'

const queryClient = new QueryClient()

function SectionFallback() {
  const es = (localStorage.getItem('language') || 'es') === 'es'
  return (
    <div className="p-8 flex items-center justify-center">
      <div className="text-center">
        <div className="h-10 w-10 border-4 border-cyan-200 border-t-cyan-500 rounded-full animate-spin mx-auto mb-3"></div>
        <p className="text-slate-300">{es ? 'Cargando...' : 'Loading...'}</p>
      </div>
    </div>
  )
}

function ProtectedRoute({ children }: { children: React.ReactNode }) {
  const { user, session, needsLegalAcceptance } = useAuthStore()
  if (!user && !session) return <Navigate to="/login" />
  // Entró con Google sin aceptación legal guardada: una vez, antes de usar la app.
  if (needsLegalAcceptance) return <LegalAcceptance />
  // Error boundary por sección: un fallo nunca deja la pantalla negra.
  return (
    <Layout>
      <ErrorBoundary resetKey={window.location.pathname}>
        <Suspense fallback={<SectionFallback />}>{children}</Suspense>
      </ErrorBoundary>
    </Layout>
  )
}

export default function App() {
  const { user, loading, initAuth } = useAuthStore()

  useEffect(() => {
    // Si Google/Supabase devuelve un error de OAuth, guardarlo para
    // mostrarlo en /login en vez de dejar al usuario sin explicación.
    const params = new URLSearchParams(window.location.search)
    const hashParams = new URLSearchParams(window.location.hash.replace(/^#/, ''))
    const oauthError = params.get('error_description') || hashParams.get('error_description')
    if (oauthError) {
      try {
        sessionStorage.setItem(OAUTH_ERROR_KEY, oauthError)
      } catch {
        // Sin sessionStorage, el error simplemente no se muestra.
      }
      window.history.replaceState(null, '', window.location.pathname)
    }
    initAuth()
  }, [])

  if (loading) {
    return (
      <div className="flex items-center justify-center h-screen bg-gray-50">
        <div className="text-center">
          <div className="w-12 h-12 border-4 border-blue-600 border-t-transparent rounded-full animate-spin mx-auto mb-4"></div>
          <p className="text-gray-600">Cargando...</p>
        </div>
      </div>
    )
  }

  return (
    <QueryClientProvider client={queryClient}>
      <Router>
        <Routes>
          <Route path="/login" element={<Login />} />
          <Route path="/reset-password" element={<ResetPassword />} />
          <Route path="/privacy" element={<Privacy />} />
          <Route path="/terms" element={<Terms />} />
          
          <Route
            path="/dashboard"
            element={
              <ProtectedRoute>
                <Dashboard />
              </ProtectedRoute>
            }
          />
          <Route
            path="/transactions"
            element={
              <ProtectedRoute>
                <Transactions />
              </ProtectedRoute>
            }
          />
          <Route
            path="/debts"
            element={
              <ProtectedRoute>
                <Debts />
              </ProtectedRoute>
            }
          />
          <Route
            path="/goals"
            element={
              <ProtectedRoute>
                <Goals />
              </ProtectedRoute>
            }
          />
          <Route
            path="/cards"
            element={
              <ProtectedRoute>
                <Cards />
              </ProtectedRoute>
            }
          />
          <Route
            path="/subscriptions"
            element={
              <ProtectedRoute>
                <Subscriptions />
              </ProtectedRoute>
            }
          />
          <Route
            path="/reports"
            element={
              <ProtectedRoute>
                <Reports />
              </ProtectedRoute>
            }
          />
          <Route
            path="/ai-assistant"
            element={
              <ProtectedRoute>
                <AIAssistant />
              </ProtectedRoute>
            }
          />
          <Route
            path="/settings"
            element={
              <ProtectedRoute>
                <Settings />
              </ProtectedRoute>
            }
          />
          
          <Route
            path="/admin"
            element={
              <ProtectedRoute>
                <Admin />
              </ProtectedRoute>
            }
          />

          <Route path="/" element={user ? <Navigate to="/dashboard" /> : <Landing />} />
        </Routes>
      </Router>
    </QueryClientProvider>
  )
}
