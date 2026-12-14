import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { supabase } from '../lib/supabase'

// Cierre por inactividad: marca compartida entre authStore y Layout.
export const LAST_ACTIVITY_KEY = 'lastActivityAt'
export const IDLE_LIMIT_MS = 15 * 60 * 1000
export const markActivity = () => localStorage.setItem(LAST_ACTIVITY_KEY, String(Date.now()))
export const isIdleExpired = () => {
  const last = Number(localStorage.getItem(LAST_ACTIVITY_KEY) || 0)
  return last > 0 && Date.now() - last > IDLE_LIMIT_MS
}

export interface User {
  id: string
  email: string
  full_name: string
  currency: string
  country: string
  timezone?: string | null
}

export interface Session {
  access_token: string
  refresh_token: string
  user: {
    id: string
    email: string
  }
}

interface AuthState {
  user: User | null
  session: Session | null
  loading: boolean
  error: string | null
  initAuth: () => Promise<void>
  login: (email: string, password: string) => Promise<void>
  signup: (email: string, password: string, fullName: string) => Promise<{ needsConfirmation?: boolean } | void>
  logout: () => Promise<void>
  setTimezone: (tz: string) => void
}

export const useAuthStore = create<AuthState>()(
  persist(
    (set) => ({
      setTimezone: (tz: string) =>
        set((state) => ({ user: state.user ? { ...state.user, timezone: tz } : state.user })),
      user: null,
      session: null,
      loading: true,
      error: null,

      initAuth: async () => {
        try {
          // Mantener el store sincronizado cuando Supabase refresca el token
          // o la sesión se cierra en otra pestaña.
          supabase.auth.onAuthStateChange((_event, session) => {
            if (!session) {
              set({ user: null, session: null, loading: false })
            } else {
              set((state) => ({
                session: {
                  access_token: session.access_token,
                  refresh_token: session.refresh_token || '',
                  user: { id: session.user.id, email: session.user.email || '' },
                },
                user: state.user,
                loading: false,
              }))
            }
          })

          const { data: { session } } = await supabase.auth.getSession()

          // Sesión restaurada tras >15 min sin actividad: cerrar antes de
          // mostrar cualquier pantalla con datos (sin destello del dashboard).
          if (session?.user?.id && isIdleExpired()) {
            localStorage.removeItem(LAST_ACTIVITY_KEY)
            await supabase.auth.signOut()
            set({ user: null, session: null, loading: false })
            return
          }
          if (session?.user?.id && !localStorage.getItem(LAST_ACTIVITY_KEY)) {
            markActivity()
          }

          if (session?.user?.id) {
            let { data: profile } = await supabase
              .from('profiles')
              .select('*')
              .eq('id', session.user.id)
              .single()

            // Sesión válida sin perfil (trigger falló o usuario viejo):
            // crearlo en vez de expulsar al usuario a /login.
            if (!profile) {
              const { data: created } = await supabase
                .from('profiles')
                .upsert([{ id: session.user.id, email: session.user.email || '', full_name: '', currency: 'USD', country: 'US' }], { onConflict: 'id' })
                .select()
                .single()
              profile = created
            }

            set({
              session: {
                access_token: session.access_token,
                refresh_token: session.refresh_token || '',
                user: {
                  id: session.user.id,
                  email: session.user.email || '',
                },
              },
              user: profile || null,
              loading: false,
            })
          } else {
            set({ loading: false })
          }
        } catch (error) {
          console.error('Auth init error:', error)
          set({ loading: false })
        }
      },

      login: async (email: string, password: string) => {
        try {
          set({ error: null })

          const { data: { session }, error } = await supabase.auth.signInWithPassword({
            email,
            password,
          })

          if (error) throw error

          if (session?.user?.id) {
            const { data: profile } = await supabase
              .from('profiles')
              .select('*')
              .eq('id', session.user.id)
              .single()

            // Inicio de sesión nuevo = actividad nueva; sin esto, la marca
            // vieja expulsaría al usuario en su primer intento del día.
            markActivity()
            set({
              session: {
                access_token: session.access_token,
                refresh_token: session.refresh_token || '',
                user: {
                  id: session.user.id,
                  email: session.user.email || '',
                },
              },
              user: profile || null,
            })
          }
        } catch (error: any) {
          set({ error: error.message })
          throw error
        }
      },

      signup: async (email: string, password: string, fullName: string) => {
        try {
          set({ error: null })

          const { data: { user }, error } = await supabase.auth.signUp({
            email,
            password,
          })

          if (error) throw error
          if (!user?.id) throw new Error('No user created')

          // Con confirmación de correo no hay sesión todavía: el perfil lo
          // crea el trigger y el nombre se completa al primer inicio.
          const { data: { session: signupSession } } = await supabase.auth.getSession()
          if (!signupSession) return { needsConfirmation: true }

          // El trigger on_auth_user_created ya crea el perfil al registrarse;
          // upsert evita el choque por duplicado y completa nombre/correo
          const { data: newProfile, error: profileError } = await supabase
            .from('profiles')
            .upsert([{
              id: user.id,
              email: email || '',
              full_name: fullName,
              currency: 'USD',
              country: 'US',
            }], { onConflict: 'id' })
            .select()
            .single()

          if (profileError) throw profileError

          const { data: { session } } = await supabase.auth.getSession()

          if (session) {
            markActivity()
            set({
              session: {
                access_token: session.access_token,
                refresh_token: session.refresh_token || '',
                user: {
                  id: session.user.id,
                  email: session.user.email || '',
                },
              },
              user: newProfile,
            })
          }
        } catch (error: any) {
          set({ error: error.message })
          throw error
        }
      },

      logout: async () => {
        try {
          localStorage.removeItem(LAST_ACTIVITY_KEY)
          await supabase.auth.signOut()
          // Drop any API responses cached by older service-worker versions.
          if ('caches' in window) await caches.delete('api-cache')
          set({ user: null, session: null })
        } catch (error: any) {
          set({ error: error.message })
        }
      },
    }),
    {
      name: 'auth-store',
      partialize: (state) => ({
        session: state.session,
        user: state.user,
      }),
    }
  )
)
