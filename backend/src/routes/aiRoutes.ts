import express, { Router, Response } from 'express'
import { AuthRequest } from '../middleware/auth.js'
import {
  buildActionCenter,
  buildFinancialContext,
  deterministicInsights,
  validateInsights,
} from '../services/financialContext.js'
import { aiConfigured, generateInsightsFromFacts, scanReceiptImage } from '../services/openaiService.js'

const router = Router()

// Tope de gasto del board: máximo de llamadas al modelo por usuario y día.
// Al llegar al tope no hay error seco: se sirven los insights deterministas.
const DAILY_LIMIT = Number(process.env.AI_DAILY_LIMIT_PER_USER || 5)
const usage = new Map<string, { day: string; count: number }>()

function consumeQuota(profileId: string): boolean {
  const day = new Date().toISOString().slice(0, 10)
  const entry = usage.get(profileId)
  if (!entry || entry.day !== day) {
    usage.set(profileId, { day, count: 1 })
    return true
  }
  if (entry.count >= DAILY_LIMIT) return false
  entry.count += 1
  return true
}

// Financial Action Center: determinista, sin costo de modelo.
router.get('/action-center', async (req: AuthRequest, res: Response) => {
  try {
    const profileId = req.user?.profile_id
    if (!profileId) return res.status(401).json({ error: 'Unauthorized' })
    const language = (req.query.lang as 'en' | 'es') || 'es'
    const facts = await buildFinancialContext(profileId)
    res.json({ success: true, data: { facts, actions: buildActionCenter(facts, language) } })
  } catch (error: any) {
    console.error('Action Center Error:', error)
    res.status(500).json({ error: 'Failed to build action center' })
  }
})

// Engine 6: Context Builder en servidor. El cuerpo del cliente se ignora;
// los datos salen de Supabase con el profile_id autenticado.
router.post('/dashboard-insights', async (req: AuthRequest, res: Response) => {
  try {
    const profileId = req.user?.profile_id
    if (!profileId) return res.status(401).json({ error: 'Unauthorized' })
    const language = (req.query.lang as 'en' | 'es') || 'es'

    const facts = await buildFinancialContext(profileId)
    const actions = buildActionCenter(facts, language)
    const fallback = deterministicInsights(actions)

    if (!aiConfigured()) {
      return res.json({ insights: fallback, actions, facts, source: 'deterministic', reason: 'ai-not-configured' })
    }
    if (!consumeQuota(profileId)) {
      return res.json({ insights: fallback, actions, facts, source: 'deterministic', reason: 'daily-limit' })
    }

    try {
      const insights = await generateInsightsFromFacts(facts, actions, language)
      const validation = validateInsights(insights, facts, actions)
      if (!validation.ok) {
        console.warn('Validation rechazó insights con cifras inventadas:', validation.invented)
        return res.json({ insights: fallback, actions, facts, source: 'deterministic', reason: 'validation-rejected' })
      }
      return res.json({ insights, actions, facts, source: 'ai' })
    } catch (aiError) {
      console.error('AI Insights Error:', aiError)
      return res.json({ insights: fallback, actions, facts, source: 'deterministic', reason: 'ai-error' })
    }
  } catch (error) {
    console.error('AI Insights Error:', error)
    res.status(500).json({ error: 'Failed to generate insights' })
  }
})

// Engine 5: escáner de recibos. La imagen no se guarda en ningún lado;
// solo se extraen los datos y el usuario confirma antes de guardar.
const SCAN_LIMIT = Number(process.env.SCAN_DAILY_LIMIT_PER_USER || 10)
const scanUsage = new Map<string, { day: string; count: number }>()
function consumeScanQuota(profileId: string): boolean {
  const day = new Date().toISOString().slice(0, 10)
  const entry = scanUsage.get(profileId)
  if (!entry || entry.day !== day) {
    scanUsage.set(profileId, { day, count: 1 })
    return true
  }
  if (entry.count >= SCAN_LIMIT) return false
  entry.count += 1
  return true
}

router.post('/scan-receipt', express.json({ limit: '8mb' }), async (req: AuthRequest, res: Response) => {
  const language = (req.query.lang as 'en' | 'es') || 'es'
  const err = (es: string, en: string) => (language === 'es' ? es : en)
  try {
    const profileId = req.user?.profile_id
    if (!profileId) return res.status(401).json({ error: 'Unauthorized' })
    const { image_base64, mime_type } = req.body || {}
    const allowed = ['image/jpeg', 'image/png', 'image/webp']
    if (!image_base64 || typeof image_base64 !== 'string' || !allowed.includes(mime_type)) {
      return res.status(400).json({ error: err('Envía una imagen JPEG, PNG o WebP.', 'Send a JPEG, PNG or WebP image.') })
    }
    if (image_base64.length > 6 * 1024 * 1024) {
      return res.status(413).json({ error: err('La imagen es demasiado grande (máx. ~6 MB).', 'Image too large (max ~6 MB).') })
    }
    if (!aiConfigured()) {
      return res.status(503).json({ error: err('El escáner no está configurado todavía.', 'Scanner is not configured yet.') })
    }
    if (!consumeScanQuota(profileId)) {
      return res.status(429).json({ error: err('Llegaste al tope diario de escaneos. Inténtalo mañana o registra el gasto a mano.', 'Daily scan limit reached. Try tomorrow or enter the expense manually.') })
    }
    const data = await scanReceiptImage(image_base64, mime_type)
    if (!data.is_receipt) {
      return res.status(422).json({ error: err('Eso no parece un recibo. Prueba con una foto clara del recibo completo.', 'That does not look like a receipt. Try a clear photo of the full receipt.') })
    }
    // amount puede venir null: el frontend pide completarlo, nunca se inventa.
    return res.json({ success: true, data })
  } catch (error) {
    console.error('Scan Receipt Error:', error)
    return res.status(500).json({ error: err('No se pudo analizar el recibo. Inténtalo de nuevo.', 'Could not analyze the receipt. Try again.') })
  }
})

export default router
