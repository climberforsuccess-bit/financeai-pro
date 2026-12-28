import { supabase } from './supabase'
import { TERMS_VERSION } from './legal'

// «Continuar con Google» (14-dic-2026). El proveedor se activa en
// Supabase > Authentication > Providers > Google con la credencial OAuth
// de Google Cloud (guía: files/google-signin-config-2026-12-14.md).
// Hasta que se active, el botón avisa honesto y no manda a nadie a una
// pantalla de error de Supabase.

export const OAUTH_ERROR_KEY = 'oauthError'

const legalLocalKey = (userId: string) => `legalAccepted:${userId}`

export function hasLocalLegalAcceptance(userId: string): boolean {
  try {
    return Boolean(localStorage.getItem(legalLocalKey(userId)))
  } catch {
    return false
  }
}

// ¿El proveedor Google está encendido en Supabase? El endpoint público
// /auth/v1/settings lo dice. Si la consulta falla (red), devolvemos null
// y dejamos que el intento siga: no bloqueamos por un chequeo caído.
async function isGoogleProviderEnabled(): Promise<boolean | null> {
  try {
    const url = import.meta.env.VITE_SUPABASE_URL
    const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY
    if (!url || !anonKey) return null
    const res = await fetch(`${url}/auth/v1/settings`, {
      headers: { apikey: anonKey },
    })
    if (!res.ok) return null
    const data = await res.json()
    if (typeof data?.external?.google === 'boolean') return data.external.google
    return null
  } catch {
    return null
  }
}

export type GoogleSignInResult =
  | { status: 'redirecting' }
  | { status: 'not-enabled' }
  | { status: 'error'; message: string }

export async function signInWithGoogle(): Promise<GoogleSignInResult> {
  const enabled = await isGoogleProviderEnabled()
  if (enabled === false) return { status: 'not-enabled' }

  const { error } = await supabase.auth.signInWithOAuth({
    provider: 'google',
    options: {
      // Vuelve a la app en el mismo origen (dominio, Vercel o localhost).
      // Esa URL debe estar en Supabase > Authentication > URL Configuration
      // > Redirect URLs; si no, Supabase cae al Site URL y la raíz
      // redirige igual a /dashboard con sesión.
      redirectTo: `${window.location.origin}/dashboard`,
      // Siempre mostrar el selector de cuenta de Google: sin esto, tras
      // cerrar sesión en la app Google reutiliza la cuenta activa y no
      // deja cambiar de correo (reportado 28-dic-2026).
      queryParams: { prompt: 'select_account' },
    },
  })
  if (error) {
    if (/provider.*not enabled|unsupported provider/i.test(error.message)) {
      return { status: 'not-enabled' }
    }
    return { status: 'error', message: error.message }
  }
  return { status: 'redirecting' }
}

// Guarda la aceptación legal de quien entró por Google (no pasó por la
// casilla del registro con correo). Triple registro, cada uno tolera que
// el otro falte: metadatos del usuario en Auth (siempre disponible),
// columna profiles.legal_accepted_at (tras su migración) y marca local
// en el dispositivo como respaldo inmediato.
export async function recordLegalAcceptance(userId: string): Promise<void> {
  const acceptedAt = new Date().toISOString()
  try {
    localStorage.setItem(legalLocalKey(userId), acceptedAt)
  } catch {
    // Sin almacenamiento local, quedan Auth y profiles.
  }
  await supabase.auth.updateUser({ data: { legal_accepted_at: acceptedAt, legal_terms_version: TERMS_VERSION } })
  const { error } = await supabase
    .from('profiles')
    .update({ legal_accepted_at: acceptedAt, legal_terms_version: TERMS_VERSION })
    .eq('id', userId)
  if (error) {
    // Columna de versión aún sin migrar: reintenta solo con la fecha; la
    // aceptación completa ya quedó en los metadatos de Auth y en local.
    const { error: retryError } = await supabase
      .from('profiles')
      .update({ legal_accepted_at: acceptedAt })
      .eq('id', userId)
    if (retryError) {
      console.warn('aceptación legal no guardada en profiles:', retryError.message)
    }
  }
}
