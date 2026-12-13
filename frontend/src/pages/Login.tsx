import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { useAuthStore } from '../stores/authStore'

function translateError(message: string): string {
  if (/invalid login credentials/i.test(message)) return 'Correo o contraseña incorrectos.'
  if (/user already registered/i.test(message)) return 'Ese correo ya tiene una cuenta. Inicia sesión.'
  if (/password should be at least/i.test(message)) return 'La contraseña debe tener al menos 6 caracteres.'
  if (/email not confirmed/i.test(message)) return 'Confirma tu correo antes de entrar. Revisa tu bandeja.'
  if (/rate limit|too many/i.test(message)) return 'Demasiados intentos. Espera unos minutos y vuelve a probar.'
  return message
}

export default function Login() {
  const [tab, setTab] = useState<'login' | 'signup'>('login')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [fullName, setFullName] = useState('')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [loading, setLoading] = useState(false)
  const navigate = useNavigate()
  const { initAuth, signup } = useAuthStore()

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault()
    setError('')
    setLoading(true)

    try {
      const { error: signInError } = await supabase.auth.signInWithPassword({
        email,
        password,
      })

      if (signInError) throw signInError

      await initAuth()
      navigate('/dashboard')
    } catch (err: any) {
      setError(translateError(err.message || 'Error al iniciar sesión'))
    } finally {
      setLoading(false)
    }
  }

  const handleForgotPassword = async () => {
    setError('')
    setNotice('')
    if (!email) {
      setError('Escribe tu correo arriba y luego pulsa ¿Olvidaste tu contraseña?')
      return
    }
    setLoading(true)
    try {
      const { error: resetError } = await supabase.auth.resetPasswordForEmail(email, {
        redirectTo: `${window.location.origin}/reset-password`,
      })
      if (resetError) throw resetError
      setNotice('Si ese correo tiene cuenta, te enviamos un enlace para crear una contraseña nueva.')
    } catch (err: any) {
      setError(translateError(err.message || 'No se pudo enviar el enlace'))
    } finally {
      setLoading(false)
    }
  }

  const handleSignup = async (e: React.FormEvent) => {
    e.preventDefault()
    setError('')
    setLoading(true)

    try {
      const result: any = await signup(email, password, fullName)
      if (result?.needsConfirmation) {
        setNotice('Cuenta creada. Te enviamos un correo de confirmación: ábrelo y pulsa el enlace para entrar. Revisa también spam.')
        setTab('login')
        return
      }

      // Login automático después del signup
      const { error: signInError } = await supabase.auth.signInWithPassword({
        email,
        password,
      })

      if (signInError) throw signInError

      await initAuth()
      navigate('/dashboard')
    } catch (err: any) {
      setError(translateError(err.message || 'Error al registrarse'))
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="min-h-screen bg-[#081426] flex items-center justify-center p-4">
      <div className="bg-[#0e2140] border border-white/10 rounded-2xl shadow-2xl p-8 w-full max-w-md">
        <h1 className="text-3xl font-bold text-center text-white mb-8">FinanceAI Pro</h1>

        {/* Tabs */}
        <div className="flex gap-2 mb-6 border-b border-white/10">
          <button
            onClick={() => {
              setTab('login')
              setError('')
            }}
            className={`pb-3 px-4 font-semibold transition ${
              tab === 'login'
                ? 'text-cyan-300 border-b-2 border-cyan-300'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            Iniciar Sesión
          </button>
          <button
            onClick={() => {
              setTab('signup')
              setError('')
            }}
            className={`pb-3 px-4 font-semibold transition ${
              tab === 'signup'
                ? 'text-cyan-300 border-b-2 border-cyan-300'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            Registrarse
          </button>
        </div>

        {error && (
          <div className="bg-red-50 border border-red-200 rounded-lg p-3 mb-4 text-red-700 text-sm">
            {error}
          </div>
        )}

        {notice && (
          <div className="bg-green-50 border border-green-200 rounded-lg p-3 mb-4 text-green-700 text-sm">
            {notice}
          </div>
        )}

        {/* Login Form */}
        {tab === 'login' && (
          <form onSubmit={handleLogin} className="space-y-4">
            <div>
              <label className="block text-sm font-medium text-slate-200 mb-2">Email</label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full px-4 py-2 border border-white/20 bg-[#081426] text-white rounded-lg focus:ring-2 focus:ring-cyan-300 focus:border-transparent outline-none"
                required
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-200 mb-2">Contraseña</label>
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full px-4 py-2 border border-white/20 bg-[#081426] text-white rounded-lg focus:ring-2 focus:ring-cyan-300 focus:border-transparent outline-none"
                required
              />
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full bg-cyan-300 hover:bg-cyan-200 disabled:bg-gray-400 text-[#081426] font-bold py-2 rounded-lg transition"
            >
              {loading ? 'Ingresando...' : 'Ingresar'}
            </button>

            <button
              type="button"
              onClick={handleForgotPassword}
              disabled={loading}
              className="w-full text-sm text-cyan-300 hover:underline"
            >
              ¿Olvidaste tu contraseña?
            </button>
          </form>
        )}

        {/* Signup Form */}
        {tab === 'signup' && (
          <form onSubmit={handleSignup} className="space-y-4">
            <div>
              <label className="block text-sm font-medium text-slate-200 mb-2">Nombre Completo</label>
              <input
                type="text"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                className="w-full px-4 py-2 border border-white/20 bg-[#081426] text-white rounded-lg focus:ring-2 focus:ring-cyan-300 focus:border-transparent outline-none"
                required
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-200 mb-2">Email</label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full px-4 py-2 border border-white/20 bg-[#081426] text-white rounded-lg focus:ring-2 focus:ring-cyan-300 focus:border-transparent outline-none"
                required
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-200 mb-2">Contraseña</label>
              <input
                type="password" minLength={6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full px-4 py-2 border border-white/20 bg-[#081426] text-white rounded-lg focus:ring-2 focus:ring-cyan-300 focus:border-transparent outline-none"
                required
              />
            </div>

            <label className="flex items-start gap-2 text-sm text-slate-200">
              <input type="checkbox" required className="mt-1 shrink-0" />
              <span>
                Acepto los{' '}
                <a href="/terms" target="_blank" rel="noopener noreferrer" className="text-cyan-300 underline">Términos de uso</a>
                {' '}y la{' '}
                <a href="/privacy" target="_blank" rel="noopener noreferrer" className="text-cyan-300 underline">Política de privacidad</a>
              </span>
            </label>

            <button
              type="submit"
              disabled={loading}
              className="w-full bg-cyan-300 hover:bg-cyan-200 disabled:bg-gray-400 text-[#081426] font-bold py-2 rounded-lg transition"
            >
              {loading ? 'Registrando...' : 'Registrarse'}
            </button>
          </form>
        )}
      </div>
    </div>
  )
}
