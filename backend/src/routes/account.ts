import { Router, Response } from 'express'
import { supabase } from '../lib/supabase.js'
import type { AuthRequest } from '../middleware/auth.js'

const router = Router()

// Tablas del usuario por profile_id. Exportar y borrar nunca se
// gatean por plan (decisión 13-dic-2026).
const USER_TABLES = [
  'transactions', 'debts', 'debt_payments', 'cards', 'goals',
  'subscriptions', 'assets', 'user_plans', 'ai_usage',
  'ai_response_cache', 'welcome_emails', 'retention_emails',
  'relaunch_emails', 'card_due_alerts', 'promo_redemptions',
] as const

// GET /api/account/export — todos los datos del usuario en JSON.
router.get('/export', async (req: AuthRequest, res: Response) => {
  const profileId = req.user?.profile_id
  if (!profileId) return res.status(401).json({ error: 'Unauthorized' })
  try {
    const data: Record<string, unknown> = {
      exported_at: new Date().toISOString(),
      email: req.user?.email || null,
    }
    const { data: profile } = await supabase
      .from('profiles').select('*').eq('id', profileId).maybeSingle()
    data.profile = profile || null
    for (const table of USER_TABLES) {
      const { data: rows, error } = await supabase
        .from(table).select('*').eq('profile_id', profileId)
      // Tabla ausente en algún entorno: se omite, no rompe la exportación.
      data[table] = error ? [] : rows || []
    }
    res.json(data)
  } catch (error) {
    console.error('❌ Account export error:', error)
    res.status(500).json({ error: 'Export failed' })
  }
})

// DELETE /api/account — borra datos, perfil y usuario de auth.
// Confirmación seria en el cliente (escribir BORRAR / DELETE).
router.delete('/', async (req: AuthRequest, res: Response) => {
  const profileId = req.user?.profile_id
  const confirm = String(req.body?.confirm || '')
  if (!profileId) return res.status(401).json({ error: 'Unauthorized' })
  if (confirm !== 'BORRAR' && confirm !== 'DELETE') {
    return res.status(400).json({ error: 'Confirmation required' })
  }
  try {
    for (const table of USER_TABLES) {
      const { error } = await supabase
        .from(table).delete().eq('profile_id', profileId)
      if (error) console.error(`⚠️ Delete ${table}:`, error.message)
    }
    const { error: profileError } = await supabase
      .from('profiles').delete().eq('id', profileId)
    if (profileError) console.error('⚠️ Delete profile:', profileError.message)
    const { error: authError } = await supabase.auth.admin.deleteUser(profileId)
    if (authError) {
      console.error('❌ Delete auth user:', authError.message)
      return res.status(500).json({ error: 'Account data deleted, sign-in removal failed. Contact support.' })
    }
    res.json({ success: true })
  } catch (error) {
    console.error('❌ Account delete error:', error)
    res.status(500).json({ error: 'Delete failed' })
  }
})

export default router
