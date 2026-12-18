import { Router, Request, Response } from 'express'
import { processDueSubscriptions } from './subscriptions.js'
import { processRetentionEmails } from '../services/retention.js'
import { processCardDueAlerts } from '../services/cardDueAlerts.js'
import { processLeadMagnetEmails } from '../services/leadMagnet.js'
import { processWeeklyActiveEmails } from '../services/weeklyActive.js'

const router = Router()

// Cron en la nube (Vercel Cron): procesa suscripciones vencidas de TODOS
// los usuarios con la misma lógica atómica del lazy. Vercel manda
// Authorization: Bearer <CRON_SECRET>. Sin variable, 503 sin procesar.
async function handler(req: Request, res: Response) {
  const secret = process.env.CRON_SECRET
  if (!secret) return res.status(503).json({ error: 'not-configured' })
  if (req.headers.authorization !== `Bearer ${secret}`) {
    return res.status(401).json({ error: 'Unauthorized' })
  }
  try {
    const processed = await processDueSubscriptions()
    res.json({ success: true, processed })
  } catch (error: any) {
    console.error('Cron subscriptions error:', error)
    res.status(500).json({ error: error.message })
  }
}

router.get('/process-subscriptions', handler)
router.post('/process-subscriptions', handler)

async function retentionHandler(req: Request, res: Response) {
  const secret = process.env.CRON_SECRET
  if (!secret) return res.status(503).json({ error: 'not-configured' })
  if (req.headers.authorization !== `Bearer ${secret}`) {
    return res.status(401).json({ error: 'Unauthorized' })
  }
  try {
    const result = await processRetentionEmails()
    if (!result.configured) return res.status(503).json({ error: 'not-configured' })
    res.json({ success: true, ...result })
  } catch (error: any) {
    console.error('Cron retention error:', error)
    res.status(500).json({ error: error.message })
  }
}

router.get('/retention-emails', retentionHandler)
router.post('/retention-emails', retentionHandler)

async function cardDueHandler(req: Request, res: Response) {
  const secret = process.env.CRON_SECRET
  if (!secret) return res.status(503).json({ error: 'not-configured' })
  if (req.headers.authorization !== `Bearer ${secret}`) {
    return res.status(401).json({ error: 'Unauthorized' })
  }
  try {
    const result = await processCardDueAlerts()
    if (!result.configured) return res.status(503).json({ error: 'not-configured' })
    res.json({ success: true, ...result })
  } catch (error: any) {
    console.error('Cron card due alerts error:', error)
    res.status(500).json({ error: error.message })
  }
}

router.get('/card-due-alerts', cardDueHandler)
router.post('/card-due-alerts', cardDueHandler)

async function leadMagnetHandler(req: Request, res: Response) {
  const secret = process.env.CRON_SECRET
  if (!secret) return res.status(503).json({ error: 'not-configured' })
  if (req.headers.authorization !== `Bearer ${secret}`) {
    return res.status(401).json({ error: 'Unauthorized' })
  }
  try {
    const result = await processLeadMagnetEmails()
    if (!result.configured) return res.status(503).json({ error: 'not-configured' })
    res.json({ success: true, ...result })
  } catch (error: any) {
    console.error('Cron lead magnet error:', error)
    res.status(500).json({ error: error.message })
  }
}

router.get('/lead-magnet-emails', leadMagnetHandler)
router.post('/lead-magnet-emails', leadMagnetHandler)

async function weeklyActiveHandler(req: Request, res: Response) {
  const secret = process.env.CRON_SECRET
  if (!secret) return res.status(503).json({ error: 'not-configured' })
  if (req.headers.authorization !== `Bearer ${secret}`) {
    return res.status(401).json({ error: 'Unauthorized' })
  }
  try {
    const result = await processWeeklyActiveEmails()
    if (!result.configured) return res.status(503).json({ error: 'not-configured' })
    res.json({ success: true, ...result })
  } catch (error: any) {
    console.error('Cron weekly active error:', error)
    res.status(500).json({ error: error.message })
  }
}

router.get('/weekly-active-email', weeklyActiveHandler)
router.post('/weekly-active-email', weeklyActiveHandler)

export default router
