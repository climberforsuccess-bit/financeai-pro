import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import PasswordInput from '../components/PasswordInput'

export default function ResetPassword() {
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [ready, setReady] = useState(false)
  const [loading, setLoading] = useState(false)
  const navigate = useNavigate()

  useEffect(() => {
    // El enlace del correo abre una sesión de recuperación en la URL;
    // supabase-js la detecta y emite PASSWORD_RECOVERY.
    const { data: listener } = supabase.auth.onAuthStateChange((event) => {
      if (event === 'PASSWORD_RECOVERY' || event === 'SIGNED_IN') setReady(true)
    })
    supabase.auth.getSession().then(({ data }) => {
      if (data.session) setReady(true)
    })
    return () => listener.subscription.unsubscribe()
  }, [])

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError('')
    setLoading(true)
    try {
      const { error: updateError } = await supabase.auth.updateUser({ password })
      if (updateError) throw updateError
      navigate('/dashboard')
    } catch (err: any) {
      setError(err.message || 'No se pudo cambiar la contraseña. Pide un enlace nuevo.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="min-h-screen bg-[#081426] flex items-center justify-center p-4">
      <div className="bg-[#132c4f] border border-white/10 rounded-2xl shadow-2xl p-8 w-full max-w-md">
        <h1 className="text-3xl font-bold text-center text-white mb-8">FinanceAI Pro</h1>
        <h2 className="text-xl font-semibold text-white mb-4">Nueva contraseña</h2>

        {error && (
          <div className="bg-red-50 border border-red-200 rounded-lg p-3 mb-4 text-red-700 text-sm">
            {error}
          </div>
        )}

        {!ready ? (
          <p className="text-slate-300">
            Abre esta página desde el enlace que te enviamos por correo. Si el enlace venció,
            vuelve a pedirlo en la pantalla de inicio de sesión.
          </p>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="block text-sm font-medium text-slate-200 mb-2">Contraseña nueva</label>
              <PasswordInput
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                minLength={6}
                autoComplete="new-password"
                className="w-full px-4 py-2 border border-white/20 bg-[#081426] text-white rounded-lg focus:ring-2 focus:ring-cyan-300 focus:border-transparent outline-none"
                required
              />
              <p className="text-xs text-slate-400 mt-1">Mínimo 6 caracteres.</p>
            </div>
            <button
              type="submit"
              disabled={loading}
              className="w-full bg-cyan-300 hover:bg-cyan-200 disabled:bg-gray-400 text-[#081426] font-bold py-2 rounded-lg transition"
            >
              {loading ? 'Guardando...' : 'Guardar y entrar'}
            </button>
          </form>
        )}
      </div>
    </div>
  )
}
