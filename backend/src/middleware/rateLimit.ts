import { NextFunction, Request, Response } from 'express'

// Límite general de peticiones por IP (30-dic-2026, cierre del hueco de
// seguridad). En memoria, sin dependencias: en Vercel cada instancia lleva
// su cuenta, así que el límite efectivo puede ser algo mayor con varias
// instancias calientes; aun así frena abuso y fuerza bruta. Las rutas
// públicas lead-magnet y client-errors conservan su límite propio más
// estricto; el webhook de Stripe y los crons se excluyen en server.ts
// porque tienen su propia verificación (firma / CRON_SECRET).

interface Bucket {
  count: number
  resetAt: number
}

export interface RateLimitOptions {
  windowMs: number
  max: number
  // Rutas a saltar (comparadas contra req.path).
  skipPaths?: string[]
}

export function createRateLimit(options: RateLimitOptions) {
  const { windowMs, max, skipPaths = [] } = options
  const hits = new Map<string, Bucket>()

  return function rateLimit(req: Request, res: Response, next: NextFunction) {
    // El preflight CORS no cuenta: no es una petición real del cliente.
    if (req.method === 'OPTIONS') return next()
    // req.path pierde el prefijo de montaje; originalUrl conserva la ruta completa.
    const fullPath = (req.originalUrl || req.path).split('?')[0]
    if (skipPaths.some((p) => fullPath === p || fullPath.startsWith(`${p}/`))) {
      return next()
    }

    const now = Date.now()
    if (hits.size > 5000) {
      for (const [key, value] of hits) {
        if (value.resetAt <= now) hits.delete(key)
      }
    }

    const ip = req.ip || req.socket.remoteAddress || 'unknown'
    let entry = hits.get(ip)
    if (!entry || entry.resetAt <= now) {
      entry = { count: 0, resetAt: now + windowMs }
      hits.set(ip, entry)
    }
    entry.count++

    const remaining = Math.max(0, max - entry.count)
    const resetSeconds = Math.max(0, Math.ceil((entry.resetAt - now) / 1000))
    res.setHeader('RateLimit-Limit', String(max))
    res.setHeader('RateLimit-Remaining', String(remaining))
    res.setHeader('RateLimit-Reset', String(resetSeconds))

    if (entry.count > max) {
      res.setHeader('Retry-After', String(resetSeconds))
      return res.status(429).json({
        error:
          'Demasiadas peticiones. Espera un momento e inténtalo de nuevo. / Too many requests. Please wait a moment and try again.',
        code: 'rate_limited',
      })
    }

    return next()
  }
}

// General: generoso para no romper el uso normal (cada pantalla hace
// varias lecturas y una casa puede compartir IP). 600 / 15 min por IP.
export const generalRateLimit = createRateLimit({
  windowMs: 15 * 60 * 1000,
  max: 600,
  skipPaths: ['/api/billing/webhook', '/api/cron'],
})

// Sensible: IA (cuesta dinero), admin, códigos promo, cuenta y checkout.
// 120 / 15 min por IP, muy por encima del uso legítimo de esas rutas.
export const sensitiveRateLimit = createRateLimit({
  windowMs: 15 * 60 * 1000,
  max: 120,
})
