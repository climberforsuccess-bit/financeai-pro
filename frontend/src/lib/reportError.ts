// Reporte de errores al servidor (16-dic-2026), monitoreo propio sin
// Sentry. Solo mensaje, ruta y stack recortados: nada financiero ni
// personal. Falla en silencio: reportar jamás debe romper la app.
const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:3001'

const sent = new Map<string, number>()
const THROTTLE_MS = 60 * 1000
const MAX_PER_SESSION = 20
let totalSent = 0

export function reportClientError(error: unknown) {
  try {
    if (totalSent >= MAX_PER_SESSION) return
    const message =
      error instanceof Error
        ? error.message
        : typeof error === 'string'
          ? error
          : 'Unknown error'
    const route = window.location.pathname
    const key = `${route}|${message}`
    const now = Date.now()
    if (now - (sent.get(key) || 0) < THROTTLE_MS) return
    sent.set(key, now)
    totalSent++
    fetch(`${API_URL}/api/client-errors`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        message: message.slice(0, 500),
        route,
        stack: error instanceof Error ? (error.stack || '').slice(0, 1000) : '',
      }),
      keepalive: true,
    }).catch(() => {})
  } catch {
    /* nunca romper por reportar */
  }
}

export function installGlobalErrorReporting() {
  window.addEventListener('error', (event) => {
    reportClientError(event.error || event.message)
  })
  window.addEventListener('unhandledrejection', (event) => {
    reportClientError(event.reason)
  })
}
