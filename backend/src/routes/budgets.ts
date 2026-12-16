import { Router, Response } from 'express'
import { supabase } from '../lib/supabase.js'
import { AuthRequest } from '../middleware/auth.js'

const router = Router()

const tableMissing = (e: any) => e?.code === 'PGRST205' || e?.code === '42P01'

// Presupuestos mensuales por categoría. La persona pone su límite;
// la app no asume ninguno. Si la tabla aún no existe (migración sin
// aplicar), responde configured:false y el frontend lo dice honesto.
router.get('/', async (req: AuthRequest, res: Response) => {
  try {
    if (!req.user?.id) return res.status(401).json({ error: 'Unauthorized' })
    const { data, error } = await supabase
      .from('budgets')
      .select('*')
      .eq('profile_id', req.user.profile_id)
      .order('created_at', { ascending: true })
    if (error) {
      if (tableMissing(error)) return res.json({ success: true, data: [], configured: false })
      throw error
    }
    res.json({ success: true, data: data || [], configured: true })
  } catch (error: any) {
    console.error('❌ Budgets error:', error)
    res.status(500).json({ error: error.message })
  }
})

router.post('/', async (req: AuthRequest, res: Response) => {
  try {
    if (!req.user?.id) return res.status(401).json({ error: 'Unauthorized' })
    const category = String(req.body?.category || '').trim()
    const monthlyLimit = Number(req.body?.monthly_limit)
    if (!category || !Number.isFinite(monthlyLimit) || monthlyLimit <= 0) {
      return res.status(400).json({ error: 'Invalid budget' })
    }
    const { data, error } = await supabase
      .from('budgets')
      .upsert(
        { profile_id: req.user.profile_id, category, monthly_limit: monthlyLimit },
        { onConflict: 'profile_id,category' },
      )
      .select()
      .single()
    if (error) {
      if (tableMissing(error)) return res.status(503).json({ error: 'not-configured' })
      throw error
    }
    res.json({ success: true, data })
  } catch (error: any) {
    console.error('❌ Budgets create error:', error)
    res.status(500).json({ error: error.message })
  }
})

router.delete('/:id', async (req: AuthRequest, res: Response) => {
  try {
    if (!req.user?.id) return res.status(401).json({ error: 'Unauthorized' })
    const { error } = await supabase
      .from('budgets')
      .delete()
      .eq('id', req.params.id)
      .eq('profile_id', req.user.profile_id)
    if (error) {
      if (tableMissing(error)) return res.status(503).json({ error: 'not-configured' })
      throw error
    }
    res.json({ success: true })
  } catch (error: any) {
    console.error('❌ Budgets delete error:', error)
    res.status(500).json({ error: error.message })
  }
})

export default router
