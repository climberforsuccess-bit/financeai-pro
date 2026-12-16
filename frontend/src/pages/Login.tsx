import { useEffect, useState } from 'react'
import Logo from '../components/Logo'
import { useNavigate } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { useAuthStore } from '../stores/authStore'
import { useLanguage } from '../context/LanguageContext'
import { signInWithGoogle, OAUTH_ERROR_KEY } from '../lib/googleAuth'
import PasswordInput from '../components/PasswordInput'

function translateError(message: string, es: boolean): string {
  if (/invalid login credentials/i.test(message))
    return es ? 'Correo o contraseña incorrectos.' : 'Incorrect email or password.'
  if (/user already registered/i.test(message))
    return es ? 'Ese correo ya tiene una cuenta. Inicia sesión.' : 'That email already has an account. Sign in.'
  if (/password should be at least/i.test(message))
    return es ? 'La contraseña debe tener al menos 6 caracteres.' : 'Password must be at least 6 characters.'
  if (/email not confirmed/i.test(message))
    return es ? 'Confirma tu correo antes de entrar. Revisa tu bandeja.' : 'Confirm your email before signing in. Check your inbox.'
  if (/rate limit|too many/i.test(message))
    return es ? 'Demasiados intentos. Espera unos minutos y vuelve a probar.' : 'Too many attempts. Wait a few minutes and try again.'
  return message
}

function GoogleIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true" className="shrink-0">
      <path fill="#FFC107" d="M43.6 20.1H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 8 3l5.7-5.7C34.3 6.1 29.3 4 24 4 13 4 4 13 4 24s9 20 20 20 20-9 20-20c0-1.3-.1-2.6-.4-3.9z" />
      <path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 8 3l5.7-5.7C34.3 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
      <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-7.9l-6.5 5C9.5 39.6 16.2 44 24 44z" />
      <path fill="#1976D2" d="M43.6 20.1H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C36.9 39.2 44 34 44 24c0-1.3-.1-2.6-.4-3.9z" />
    </svg>
  )
}

export default function Login() {
  const [tab, setTab] = useState<'login' | 'signup'>('login')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [fullName, setFullName] = useState('')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [loading, setLoading] = useState(false)
  const [googleLoading, setGoogleLoading] = useState(false)
  const navigate = useNavigate()
  const { initAuth, signup } = useAuthStore()
  const { language, setLanguage } = useLanguage()
  const es = language === 'es'

  // Error devuelto por Google/Supabase en un intento anterior.
  useEffect(() => {
    try {
      const oauthError = sessionStorage.getItem(OAUTH_ERROR_KEY)
      if (oauthError) {
        sessionStorage.removeItem(OAUTH_ERROR_KEY)
        setError(
          es
            ? 'No se pudo entrar con Google. Entra con tu correo o inténtalo otra vez.'
            : 'Google sign-in did not work. Sign in with your email or try again.',
        )
      }
    } catch {
      // Sin sessionStorage no hay nada que mostrar.
    }
    // Solo al montar: el idioma inicial basta para este aviso.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const handleGoogle = async () => {
    setError('')
    setNotice('')
    setGoogleLoading(true)
    const result = await signInWithGoogle()
    if (result.status === 'not-enabled') {
      setGoogleLoading(false)
      setError(
        es
          ? 'Google aún no está activado. Entra con tu correo.'
          : 'Google is not enabled yet. Sign in with your email.',
      )
    } else if (result.status === 'error') {
      setGoogleLoading(false)
      setError(translateError(result.message, es))
    }
    // 'redirecting': el navegador ya va camino a Google.
  }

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
      setError(translateError(err.message || (es ? 'Error al iniciar sesión' : 'Sign-in error'), es))
    } finally {
      setLoading(false)
    }
  }

  const handleForgotPassword = async () => {
    setError('')
    setNotice('')
    if (!email) {
      setError(
        es
          ? 'Escribe tu correo arriba y luego pulsa ¿Olvidaste tu contraseña?'
          : 'Type your email above, then tap Forgot your password?',
      )
      return
    }
    setLoading(true)
    try {
      const { error: resetError } = await supabase.auth.resetPasswordForEmail(email, {
        redirectTo: `${window.location.origin}/reset-password`,
      })
      if (resetError) throw resetError
      setNotice(
        es
          ? 'Si ese correo tiene cuenta, te enviamos un enlace para crear una contraseña nueva.'
          : 'If that email has an account, we sent you a link to create a new password.',
      )
    } catch (err: any) {
      setError(translateError(err.message || (es ? 'No se pudo enviar el enlace' : 'Could not send the link'), es))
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
        setNotice(
          es
            ? 'Cuenta creada. Te enviamos un correo de confirmación: ábrelo y pulsa el enlace para entrar. Revisa también spam.'
            : 'Account created. We sent you a confirmation email: open it and tap the link to sign in. Check spam too.',
        )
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
      setError(translateError(err.message || (es ? 'Error al registrarse' : 'Sign-up error'), es))
    } finally {
      setLoading(false)
    }
  }

  const inputClass =
    'w-full px-4 py-2 border border-white/20 bg-[#081426] text-white rounded-lg focus:ring-2 focus:ring-cyan-300 focus:border-transparent outline-none'

  return (
    <div className="min-h-screen bg-[#081426] flex items-center justify-center p-4">
      <div className="bg-[#132c4f] border border-white/10 rounded-2xl shadow-2xl p-8 w-full max-w-md">
        <div className="flex justify-end mb-2">
          <div className="flex gap-1 text-xs font-semibold" role="group" aria-label={es ? 'Idioma' : 'Language'}>
            <button
              type="button"
              onClick={() => setLanguage('es')}
              className={es ? 'text-cyan-300' : 'text-slate-400 hover:text-slate-200'}
            >
              ES
            </button>
            <span className="text-slate-500">|</span>
            <button
              type="button"
              onClick={() => setLanguage('en')}
              className={!es ? 'text-cyan-300' : 'text-slate-400 hover:text-slate-200'}
            >
              EN
            </button>
          </div>
        </div>

        <div className="flex flex-col items-center gap-3 mb-8"><Logo size={72} /><h1 className="text-3xl font-bold text-center text-white">FinanceAI <span className="text-cyan-300">Pro</span></h1></div>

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
            {es ? 'Iniciar Sesión' : 'Sign In'}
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
            {es ? 'Registrarse' : 'Sign Up'}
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

        {/* Google primero: un toque y adentro, sin contraseña que olvidar */}
        <button
          type="button"
          onClick={handleGoogle}
          disabled={googleLoading || loading}
          className="w-full flex items-center justify-center gap-3 bg-white hover:bg-slate-100 disabled:bg-gray-400 text-slate-800 font-semibold py-2.5 rounded-lg transition"
        >
          <GoogleIcon />
          {googleLoading
            ? es
              ? 'Conectando con Google...'
              : 'Connecting to Google...'
            : es
              ? 'Continuar con Google'
              : 'Continue with Google'}
        </button>

        <div className="flex items-center gap-3 my-5" aria-hidden="true">
          <div className="flex-1 border-t border-white/10" />
          <span className="text-xs text-slate-400">{es ? 'o con tu correo' : 'or with your email'}</span>
          <div className="flex-1 border-t border-white/10" />
        </div>

        {/* Login Form */}
        {tab === 'login' && (
          <form onSubmit={handleLogin} className="space-y-4">
            <div>
              <label className="block text-sm font-medium text-slate-200 mb-2">Email</label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className={inputClass}
                required
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-200 mb-2">
                {es ? 'Contraseña' : 'Password'}
              </label>
              <PasswordInput
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className={inputClass}
                autoComplete="current-password"
                required
              />
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full bg-cyan-300 hover:bg-cyan-200 disabled:bg-gray-400 text-[#081426] font-bold py-2 rounded-lg transition"
            >
              {loading ? (es ? 'Ingresando...' : 'Signing in...') : es ? 'Ingresar' : 'Sign In'}
            </button>

            <button
              type="button"
              onClick={handleForgotPassword}
              disabled={loading}
              className="w-full text-sm text-cyan-300 hover:underline"
            >
              {es ? '¿Olvidaste tu contraseña?' : 'Forgot your password?'}
            </button>
          </form>
        )}

        {/* Signup Form */}
        {tab === 'signup' && (
          <form onSubmit={handleSignup} className="space-y-4">
            <div>
              <label className="block text-sm font-medium text-slate-200 mb-2">
                {es ? 'Nombre Completo' : 'Full Name'}
              </label>
              <input
                type="text"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                className={inputClass}
                required
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-200 mb-2">Email</label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className={inputClass}
                required
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-200 mb-2">
                {es ? 'Contraseña' : 'Password'}
              </label>
              <PasswordInput
                minLength={6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className={inputClass}
                autoComplete="new-password"
                required
              />
            </div>

            <label className="flex items-start gap-2 text-sm text-slate-200">
              <input type="checkbox" required className="mt-1 shrink-0" />
              <span>
                {es ? 'Acepto los ' : 'I accept the '}
                <a href="/terms" target="_blank" rel="noopener noreferrer" className="text-cyan-300 underline">
                  {es ? 'Términos de uso' : 'Terms of use'}
                </a>
                {es ? ' y la ' : ' and the '}
                <a href="/privacy" target="_blank" rel="noopener noreferrer" className="text-cyan-300 underline">
                  {es ? 'Política de privacidad' : 'Privacy policy'}
                </a>
              </span>
            </label>

            <button
              type="submit"
              disabled={loading}
              className="w-full bg-cyan-300 hover:bg-cyan-200 disabled:bg-gray-400 text-[#081426] font-bold py-2 rounded-lg transition"
            >
              {loading ? (es ? 'Registrando...' : 'Signing up...') : es ? 'Registrarse' : 'Sign Up'}
            </button>
          </form>
        )}
      </div>
    </div>
  )
}
