import axios from 'axios'
import { useAuthStore } from '../stores/authStore'
import { supabase } from '../lib/supabase'

// Conecta directamente al backend en 3001
const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:3001'

const apiClient = axios.create({
  baseURL: API_URL,
  headers: {
    'Content-Type': 'application/json',
  },
})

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
      useAuthStore.getState().logout()
      window.location.href = '/login'
    }
    return Promise.reject(error)
  }
)

export default apiClient
