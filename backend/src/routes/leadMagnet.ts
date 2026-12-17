import { Router, Request, Response } from 'express'
import { supabase } from '../lib/supabase.js'
import { sendLeadEmail, LEAD_EXCLUDED } from '../services/leadMagnet.js'

// Captura del lead magnet de deuda (16-dic-2026). Público, con rate-limit
// simple por IP. Dos puertas, no un peaje: la hoja es opcional y el
// registro de la app sigue libre. Si el correo ya existe, éxito igual
// sin duplicar la secuencia.
const router = Router()

const WINDOW_MS = 60 * 1000
const MAX_PER_WINDOW = 10
const hits = new Map<string, { count: number; resetAt: number }>()

function rateLimited(ip: string): boolean {
  const now = Date.now()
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

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/

router.post('/', async (req: Request, res: Response) => {
  const ip = req.ip || req.socket.remoteAddress || 'unknown'
  if (rateLimited(ip)) return res.status(429).json({ error: 'Too many requests' })
  const email = String(req.body?.email || '').trim().toLowerCase()
  const lang = req.body?.lang === 'en' ? 'en' : 'es'
  if (!EMAIL_RE.test(email) || email.length > 254) {
    return res.status(400).json({
      error: lang === 'es' ? 'Escribe un correo válido.' : 'Enter a valid email.',
    })
  }
  try {
    const { data, error } = await supabase
      .from('lead_magnets')
      .insert({ email, lang, source: 'landing' })
      .select('id')
      .single()
    if (error) {
      // 23505 = ya registrado: éxito igual, sin duplicar secuencia.
      if ((error as any).code === '23505') return res.json({ success: true, already: true })
      console.error('Lead magnet insert error:', error)
      return res.status(500).json({
        error: lang === 'es' ? 'No se pudo registrar. Inténtalo de nuevo.' : 'Could not sign you up. Try again.',
      })
    }
    // Día 0 inmediato; si Resend falla, el cron lo reintenta.
    if (!LEAD_EXCLUDED.has(email)) {
      await sendLeadEmail('day0', data.id, email, lang)
    }
    return res.json({ success: true })
  } catch (error) {
    console.error('Lead magnet error:', error)
    return res.status(500).json({ error: 'Server error' })
  }
})

export default router
