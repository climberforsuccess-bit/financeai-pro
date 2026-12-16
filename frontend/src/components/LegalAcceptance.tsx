import { useState } from 'react'
import { useAuthStore } from '../stores/authStore'
import { useLanguage } from '../context/LanguageContext'
import { recordLegalAcceptance } from '../lib/googleAuth'

// Pantalla breve para quien entró con Google sin pasar por la casilla
// legal del registro con correo. Se acepta una sola vez y queda guardado.
export default function LegalAcceptance() {
  const { session, user, setLegalAccepted, logout } = useAuthStore()
  const { language } = useLanguage()
  const es = language === 'es'
  const [checked, setChecked] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  const userId = session?.user?.id || user?.id || ''

  const handleAccept = async () => {
    if (!checked || !userId) return
    setSaving(true)
    setError('')
    try {
      await recordLegalAcceptance(userId)
      setLegalAccepted()
    } catch {
      setError(
        es
          ? 'No se pudo guardar tu aceptación. Revisa tu conexión e inténtalo otra vez.'
          : 'We could not save your acceptance. Check your connection and try again.',
      )
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="min-h-screen bg-[#081426] flex items-center justify-center p-4">
      <div className="bg-[#132c4f] border border-white/10 rounded-2xl shadow-2xl p-8 w-full max-w-md">
        <h1 className="text-2xl font-bold text-white mb-3">
          {es ? 'Un paso antes de entrar' : 'One step before you enter'}
        </h1>
        <p className="text-slate-300 text-sm mb-6">
          {es
            ? 'Entraste con Google. Para usar FinanceAI Pro necesitamos que aceptes nuestros términos, igual que quien se registra con correo.'
            : 'You signed in with Google. To use FinanceAI Pro we need you to accept our terms, just like someone who registers with email.'}
        </p>

        {error && (
          <div className="bg-red-50 border border-red-200 rounded-lg p-3 mb-4 text-red-700 text-sm">
            {error}
          </div>
        )}

        <label className="flex items-start gap-2 text-sm text-slate-200 mb-6">
          <input
            type="checkbox"
            checked={checked}
            onChange={(e) => setChecked(e.target.checked)}
            className="mt-1 shrink-0"
          />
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
          type="button"
          onClick={handleAccept}
          disabled={!checked || saving}
          className="w-full bg-cyan-300 hover:bg-cyan-200 disabled:bg-gray-400 text-[#081426] font-bold py-2 rounded-lg transition"
        >
          {saving
            ? es
              ? 'Guardando...'
              : 'Saving...'
            : es
              ? 'Acepto y entro'
              : 'I accept, let me in'}
        </button>

        <button
          type="button"
          onClick={() => logout()}
          disabled={saving}
          className="w-full text-sm text-slate-400 hover:underline mt-4"
        >
          {es ? 'No acepto, cerrar sesión' : "I don't accept, sign out"}
        </button>
      </div>
    </div>
  )
}
