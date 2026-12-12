import { Router, Response } from 'express'
import { AuthRequest } from '../middleware/auth.js'
import {
  buildActionCenter,
  buildFinancialContext,
  deterministicInsights,
  validateInsights,
} from '../services/financialContext.js'
import { aiConfigured, generateInsightsFromFacts } from '../services/openaiService.js'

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

export default router
