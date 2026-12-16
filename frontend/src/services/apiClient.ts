import axios, { type AxiosResponse } from 'axios'
import { useAuthStore } from '../stores/authStore'
import { supabase } from '../lib/supabase'

// Conecta directamente al backend en 3001
const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:3001'

const apiClient = axios.create({
  baseURL: API_URL,
  // Nunca una espera infinita: si el servidor no responde, error claro
  // con reintento en vez de pantalla trabada.
  timeout: 60000,
  headers: {
    'Content-Type': 'application/json',
  },
})

// Velocidad (14-dic-2026): las secciones piden los mismos datos
// (tarjetas, deudas, transacciones) al cambiar de pantalla. GET
// idénticos en vuelo se comparten y la respuesta vive 15 s en caché;
// cualquier escritura (POST/PUT/DELETE) invalida todo, así nunca se
// sirve un dato viejo tras un cambio.
const GET_TTL_MS = 15000
const getCache = new Map<string, { at: number; data: any }>()
const inFlight = new Map<string, Promise<AxiosResponse>>()

export function invalidateApiCache() {
  getCache.clear()
}

// Una escritura puede venir de un componente global (p. ej. el escáner de
// recibos en Layout) mientras otra pantalla ya está montada con datos en
// estado. Invalidar la caché no basta: nadie vuelve a pedir. Este evento
// avisa a las pantallas montadas para que recarguen sin refrescar la página.
export const DATA_CHANGED_EVENT = 'financeai:data-changed'

// Al cambiar la sesión, la caché muere: jamás datos de otra cuenta.
supabase.auth.onAuthStateChange(() => invalidateApiCache())

const NO_CACHE = ['/api/account/export', '/api/admin']
const rawGet = apiClient.get.bind(apiClient)
apiClient.get = ((url: string, config?: any) => {
  if (NO_CACHE.some(prefix => url.startsWith(prefix))) return rawGet(url, config)
  const key = `${url}|${JSON.stringify(config?.params || {})}`
  const hit = getCache.get(key)
  if (hit && Date.now() - hit.at < GET_TTL_MS) {
    return Promise.resolve({ data: structuredClone(hit.data), status: 200, statusText: 'OK (cache)', headers: {}, config: config || {} } as AxiosResponse)
  }
  const pending = inFlight.get(key)
  if (pending) return pending.then(r => ({ ...r, data: structuredClone(r.data) }))
  const promise = rawGet(url, config)
    .then((r) => {
      getCache.set(key, { at: Date.now(), data: structuredClone(r.data) })
      return r
    })
    .finally(() => inFlight.delete(key))
  inFlight.set(key, promise)
  return promise
}) as typeof apiClient.get

for (const method of ['post', 'put', 'patch', 'delete'] as const) {
  const raw = (apiClient as any)[method].bind(apiClient)
  ;(apiClient as any)[method] = (...args: any[]) => {
    invalidateApiCache()
    return raw(...args)
      .then((r: any) => {
        invalidateApiCache()
        try {
          window.dispatchEvent(new CustomEvent(DATA_CHANGED_EVENT, {
            detail: { method, url: String(args[0] || '') },
          }))
        } catch { /* sin ventana (tests): nada que avisar */ }
        return r
      })
      .finally(invalidateApiCache)
  }
}

// Interceptor para agregar token JWT de Supabase.
// Se pide la sesión fresca a Supabase en cada llamada: el access_token vence
// (~1 h) y el guardado en el store quedaba viejo, causando 401 y expulsión.
apiClient.interceptors.request.use(async (config) => {
  const { data: { session } } = await supabase.auth.getSession()
  const token = session?.access_token || useAuthStore.getState().session?.access_token
  if (token) {
    config.headers.Authorization = `Bearer ${token}`
  }
  return config
})

// Interceptor para manejo de errores
apiClient.interceptors.response.use(
  (response) => response,
  (error) => {
    console.log('=== API Error ===')
    console.log('Status:', error.response?.status)
    console.log('URL:', error.config?.url)
    console.log('Data:', error.response?.data)

    if (error.response?.status === 401) {
      invalidateApiCache()
      useAuthStore.getState().logout()
      window.location.href = '/login'
    }
    return Promise.reject(error)
  }
)

export default apiClient
