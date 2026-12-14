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

// Tabla ausente en algún entorno (PostgREST PGRST205 / Postgres 42P01):
// se anota como omitida, no se confunde con error real ni con "sin datos".
function isMissingTable(error: { code?: string } | null): boolean {
  return error?.code === 'PGRST205' || error?.code === '42P01'
}

// GET /api/account/export — todos los datos del usuario en JSON.
// Si una tabla falla, NO se entrega [] silencioso: error explícito.
router.get('/export', async (req: AuthRequest, res: Response) => {
  const profileId = req.user?.profile_id
  if (!profileId) return res.status(401).json({ error: 'Unauthorized' })
  try {
    const data: Record<string, unknown> = {
      exported_at: new Date().toISOString(),
      email: req.user?.email || null,
    }
    const failed: string[] = []
    const skipped: string[] = []
    const { data: profile, error: profileError } = await supabase
      .from('profiles').select('*').eq('id', profileId).maybeSingle()
    if (profileError) failed.push('profile')
    data.profile = profile || null
    for (const table of USER_TABLES) {
      const { data: rows, error } = await supabase
        .from(table).select('*').eq('profile_id', profileId)
      if (error) {
        if (isMissingTable(error)) { skipped.push(table); data[table] = [] }
        else { failed.push(table); data[table] = [] }
      } else {
        data[table] = rows || []
      }
    }
    if (failed.length > 0) {
      console.error('❌ Account export incomplete, failed:', failed.join(', '))
      return res.status(500).json({ error: 'Export incomplete', failed })
    }
    if (skipped.length > 0) data.skipped_tables = skipped
    res.json(data)
  } catch (error) {
    console.error('❌ Account export error:', error)
    res.status(500).json({ error: 'Export failed' })
  }
})

// DELETE /api/account — borra datos, perfil y usuario de auth.
// Confirmación seria en el cliente (escribir BORRAR / DELETE).
// Si algo falla, NO se dice borrado: error explícito y la cuenta
// queda intacta para reintentar (la operación es idempotente).
router.delete('/', async (req: AuthRequest, res: Response) => {
  const profileId = req.user?.profile_id
  const confirm = String(req.body?.confirm || '')
  if (!profileId) return res.status(401).json({ error: 'Unauthorized' })
  if (confirm !== 'BORRAR' && confirm !== 'DELETE') {
    return res.status(400).json({ error: 'Confirmation required' })
  }
  try {
    const failed: string[] = []
    for (const table of USER_TABLES) {
      const { error } = await supabase
        .from(table).delete().eq('profile_id', profileId)
      if (error && !isMissingTable(error)) {
        console.error(`⚠️ Delete ${table}:`, error.message)
        failed.push(table)
      }
    }
    if (failed.length > 0) {
      return res.status(500).json({ error: 'Delete incomplete', failed })
    }
    const { error: profileError } = await supabase
      .from('profiles').delete().eq('id', profileId)
    if (profileError) {
      console.error('⚠️ Delete profile:', profileError.message)
      return res.status(500).json({ error: 'Delete incomplete', failed: ['profile'] })
    }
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
