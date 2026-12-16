import { Router, Request, Response } from 'express'

// Monitoreo de errores ligero propio (16-dic-2026), sin Sentry ni
// servicios pagos: el frontend reporta errores de render/JS y quedan
// en la consola del servidor (logs de Vercel). Público porque un error
// puede pasar antes del login; rate-limit simple en memoria por IP.
// Nunca se guardan datos financieros ni personales: solo mensaje,
// ruta (pathname) y user agent recortados.
const router = Router()

const WINDOW_MS = 60 * 1000
const MAX_PER_WINDOW = 30
const hits = new Map<string, { count: number; resetAt: number }>()

function rateLimited(ip: string): boolean {
  const now = Date.now()
  // Limpieza ocasional para que el mapa no crezca sin fin.
  if (hits.size > 5000) {
    for (const [key, value] of hits) {
      if (value.resetAt <= now) hits.delete(key)
    }
  }
  const entry = hits.get(ip)
  if (!entry || entry.resetAt <= now) {
    hits.set(ip, { count: 1, resetAt: now + WINDOW_MS })
    return false
  }
  entry.count++
  return entry.count > MAX_PER_WINDOW
}

const clip = (value: unknown, max: number): string =>
  typeof value === 'string' ? value.slice(0, max) : ''

router.post('/', (req: Request, res: Response) => {
  const ip = req.ip || req.socket.remoteAddress || 'unknown'
  if (rateLimited(ip)) {
    return res.status(429).json({ error: 'Too many reports' })
  }
  const message = clip(req.body?.message, 500)
  if (!message) return res.status(400).json({ error: 'message required' })
  // Solo el pathname: sin query string, que podría traer datos.
  const route = clip(req.body?.route, 200).split('?')[0]
  console.error(
    JSON.stringify({
      kind: 'client-error',
      at: new Date().toISOString(),
      message,
      route,
      stack: clip(req.body?.stack, 1000),
      userAgent: clip(req.headers['user-agent'], 200),
    }),
  )
  return res.status(204).end()
})

export default router
