import express, { Router, Response } from 'express'
import { AuthRequest } from '../middleware/auth.js'
import {
  buildActionCenter,
  buildFinancialContext,
  deterministicInsights,
  validateInsights,
} from '../services/financialContext.js'
import { aiConfigured, ChatTurn, generateChatReply, generateInsightsFromFacts, scanReceiptImage } from '../services/openaiService.js'
import { consumeAiQuota, getPlan } from '../services/planLimits.js'
import { aiCacheKey, getCachedAiResponse, setCachedAiResponse } from '../services/aiCache.js'

const router = Router()

// Topes por plan (Gratis/Pro) en services/planLimits.ts, con conteo
// persistente en Supabase. Al llegar al tope de insights no hay error
// seco: se sirven los insights deterministas.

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
    // Caché: mismos datos = misma respuesta, sin modelo y sin cuota.
    const cacheKey = aiCacheKey({ kind: 'insights', language, facts, actions })
    const cached = await getCachedAiResponse(profileId, 'insights', cacheKey)
    if (cached) {
      return res.json({ insights: cached, actions, facts, source: 'ai-cache', cached: true })
    }
    const quota = await consumeAiQuota(profileId, 'insights')
    if (!quota.allowed) {
      return res.json({
        insights: fallback,
        actions,
        facts,
        source: 'deterministic',
        reason: 'daily-limit',
        plan: quota.plan,
        limit: quota.limit,
      })
    }

    try {
      const insights = await generateInsightsFromFacts(facts, actions, language)
      const validation = validateInsights(insights, facts, actions)
      if (!validation.ok) {
        console.warn('Validation rechazó insights con cifras inventadas:', validation.invented)
        return res.json({ insights: fallback, actions, facts, source: 'deterministic', reason: 'validation-rejected' })
      }
      await setCachedAiResponse(profileId, 'insights', cacheKey, insights)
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
// Cada análisis cuenta contra el tope del plan (Gratis 2/día y 20/mes, Pro 10/día),
// también si la foto no resulta ser un recibo: el modelo ya se pagó.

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
    const quota = await consumeAiQuota(profileId, 'scan')
    if (!quota.allowed) {
      const message = quota.plan === 'free' && quota.blockedBy === 'monthly'
        ? err(
            `Llegaste a tus ${quota.monthlyLimit} escaneos gratis de este mes. Se renuevan el día 1; mientras, registra el gasto a mano. En Pro los escaneos son ilimitados.`,
            `You reached your ${quota.monthlyLimit} free scans for this month. They renew on the 1st; meanwhile, enter the expense manually. Pro scans are unlimited.`,
          )
        : quota.plan === 'free'
        ? err(
            `Llegaste a tus ${quota.limit} escaneos gratis de hoy. Mañana se renuevan; mientras, registra el gasto a mano. En Pro los escaneos son ilimitados.`,
            `You reached your ${quota.limit} free scans for today. They renew tomorrow; meanwhile, enter the expense manually. Pro scans are unlimited.`,
          )
        : err(
            `Llegaste al tope de uso justo de ${quota.limit} escaneos de hoy. Mañana se renueva.`,
            `You reached today's fair-use limit of ${quota.limit} scans. It renews tomorrow.`,
          )
      return res.status(429).json({
        error: message,
        code: quota.blockedBy === 'monthly' ? 'monthly-scan-limit' : 'daily-scan-limit',
        plan: quota.plan,
        limit: quota.limit,
        remaining: 0,
      })
    }
    const data = await scanReceiptImage(image_base64, mime_type)
    if (!data.is_receipt) {
      return res.status(422).json({ error: err('Eso no parece un recibo. Prueba con una foto clara del recibo completo.', 'That does not look like a receipt. Try a clear photo of the full receipt.') })
    }
    // amount puede venir null: el frontend pide completarlo, nunca se inventa.
    return res.json({
      success: true,
      data,
      plan: quota.plan,
      limit: quota.limit,
      remaining: quota.remaining,
    })
  } catch (error) {
    console.error('Scan Receipt Error:', error)
    return res.status(500).json({ error: err('No se pudo analizar el recibo. Inténtalo de nuevo.', 'Could not analyze the receipt. Try again.') })
  }
})

// Chat IA (plan Pro): pregunta libre sobre los datos del usuario. El modelo
// solo explica los hechos del Context Builder; la respuesta pasa por el
// candado Validation y, si trae cifras inventadas, se sirve el fallback
// determinista del Action Center. Consume cuota 'insights' (Pro 10/día).
router.post('/chat', async (req: AuthRequest, res: Response) => {
  const language = (req.query.lang as 'en' | 'es') || 'es'
  const err = (es: string, en: string) => (language === 'es' ? es : en)
  try {
    const profileId = req.user?.profile_id
    if (!profileId) return res.status(401).json({ error: 'Unauthorized' })

    const { message, history, section } = req.body || {}
    const SECTIONS = ['cards','debts','dashboard','subscriptions','goals','transactions','general']
    const cleanSection = typeof section === 'string' && SECTIONS.includes(section) ? section : 'general'
    if (!message || typeof message !== 'string' || !message.trim()) {
      return res.status(400).json({ error: err('Escribe una pregunta.', 'Write a question.') })
    }
    const cleanMessage = message.trim().slice(0, 1000)
    const cleanHistory: ChatTurn[] = (Array.isArray(history) ? history : [])
      .filter((h: any) => h && (h.role === 'user' || h.role === 'assistant') && typeof h.content === 'string' && h.content.trim())
      .slice(-6)
      .map((h: any) => ({ role: h.role, content: h.content.trim().slice(0, 1000) }))

    const plan = await getPlan(profileId)
    if (plan !== 'pro') {
      return res.status(403).json({
        error: err(
          'El chat IA es parte del plan Pro. En el plan gratis tienes tus insights diarios y el escáner de recibos.',
          'AI chat is part of the Pro plan. The free plan includes your daily insights and the receipt scanner.',
        ),
        code: 'pro-required',
        plan,
      })
    }

    const facts = await buildFinancialContext(profileId)
    const actions = buildActionCenter(facts, language)
    const fallbackReply = actions.length
      ? actions.slice(0, 2).map((a) => `${a.title}. ${a.detail}`).join('\n')
      : err(
          'Todavía no tengo datos suficientes en tu cuenta para responder eso. Registra tus deudas, tarjetas o transacciones y vuelve a preguntar.',
          'I do not have enough data in your account to answer that yet. Register your debts, cards or transactions and ask again.',
        )

    if (!aiConfigured()) {
      return res.json({ reply: fallbackReply, source: 'deterministic', reason: 'ai-not-configured', plan })
    }

    // Caché: misma pregunta + mismos datos = misma respuesta, sin
    // modelo y sin cuota. El historial entra en la huella porque
    // cambia el sentido de la pregunta.
    const cacheKey = aiCacheKey({
      kind: 'chat',
      language,
      facts,
      actions,
      question: `[${cleanSection}] ${cleanMessage}`,
      history: cleanHistory,
    })
    const cached = await getCachedAiResponse<string>(profileId, 'chat', cacheKey)
    if (cached) {
      return res.json({ reply: cached, source: 'ai-cache', cached: true, plan })
    }

    const quota = await consumeAiQuota(profileId, 'insights')
    if (!quota.allowed) {
      return res.status(429).json({
        error: err(
          `Llegaste a tus ${quota.limit} consultas IA de hoy. Mañana se renuevan.`,
          `You reached your ${quota.limit} AI queries for today. They renew tomorrow.`,
        ),
        code: 'daily-limit',
        plan: quota.plan,
        limit: quota.limit,
        remaining: 0,
      })
    }

    try {
      const reply = await generateChatReply(facts, actions, cleanMessage, cleanHistory, language, cleanSection)
      const validation = validateInsights(
        [{ title: '', message: reply, priority: 'medium' }],
        facts,
        actions,
      )
      if (!validation.ok) {
        console.warn('Validation rechazó respuesta de chat con cifras inventadas:', validation.invented)
        return res.json({ reply: fallbackReply, source: 'deterministic', reason: 'validation-rejected', plan, remaining: quota.remaining })
      }
      await setCachedAiResponse(profileId, 'chat', cacheKey, reply)
      return res.json({ reply, source: 'ai', plan, remaining: quota.remaining })
    } catch (aiError) {
      console.error('AI Chat Error:', aiError)
      return res.json({ reply: fallbackReply, source: 'deterministic', reason: 'ai-error', plan, remaining: quota.remaining })
    }
  } catch (error) {
    console.error('AI Chat Error:', error)
    res.status(500).json({ error: err('No se pudo responder. Inténtalo de nuevo.', 'Could not answer. Try again.') })
  }
})

export default router
