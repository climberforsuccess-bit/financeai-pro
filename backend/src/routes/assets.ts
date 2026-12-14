import { Router, Response } from 'express'
import { supabase } from '../lib/supabase.js'
import { AuthRequest } from '../middleware/auth.js'

const router = Router()

const tableMissing = (e: any) => e?.code === 'PGRST205' || e?.code === '42P01'

// Activos del usuario (cuentas, 401k, carro) para patrimonio neto real.
router.get('/', async (req: AuthRequest, res: Response) => {
  try {
    if (!req.user?.id) return res.status(401).json({ error: 'Unauthorized' })
    const { data, error } = await supabase
      .from('assets')
      .select('*')
      .eq('profile_id', req.user.profile_id)
      .order('created_at', { ascending: true })
    if (error) {
      if (tableMissing(error)) return res.json({ success: true, data: [], configured: false })
      throw error
    }
    res.json({ success: true, data: data || [], configured: true })
  } catch (error: any) {
    console.error('❌ Assets error:', error)
    res.status(500).json({ error: error.message })
  }
})

router.post('/', async (req: AuthRequest, res: Response) => {
  try {
    if (!req.user?.id) return res.status(401).json({ error: 'Unauthorized' })
    const name = String(req.body?.name || '').trim()
    const amount = Number(req.body?.amount)
    if (!name || !Number.isFinite(amount) || amount < 0) {
      return res.status(400).json({ error: 'Invalid asset' })
    }
    const { data, error } = await supabase
      .from('assets')
      .insert({ profile_id: req.user.profile_id, name, amount })
      .select()
      .single()
    if (error) {
      if (tableMissing(error)) return res.status(503).json({ error: 'not-configured' })
      throw error
    }
    res.json({ success: true, data })
  } catch (error: any) {
    console.error('❌ Assets create error:', error)
    res.status(500).json({ error: error.message })
  }
})

router.put('/:id', async (req: AuthRequest, res: Response) => {
  try {
    if (!req.user?.id) return res.status(401).json({ error: 'Unauthorized' })
    const name = String(req.body?.name || '').trim()
    const amount = Number(req.body?.amount)
    if (!name || !Number.isFinite(amount) || amount < 0) {
      return res.status(400).json({ error: 'Invalid asset' })
    }
    const { data, error } = await supabase
      .from('assets')
      .update({ name, amount })
      .eq('id', req.params.id)
      .eq('profile_id', req.user.profile_id)
      .select()
      .single()
    if (error) {
      if (tableMissing(error)) return res.status(503).json({ error: 'not-configured' })
      throw error
    }
    res.json({ success: true, data })
  } catch (error: any) {
    console.error('❌ Assets update error:', error)
    res.status(500).json({ error: error.message })
  }
})

router.delete('/:id', async (req: AuthRequest, res: Response) => {
  try {
    if (!req.user?.id) return res.status(401).json({ error: 'Unauthorized' })
    const { error } = await supabase
      .from('assets')
      .delete()
      .eq('id', req.params.id)
      .eq('profile_id', req.user.profile_id)
    if (error) {
      if (tableMissing(error)) return res.status(503).json({ error: 'not-configured' })
      throw error
    }
    res.json({ success: true })
  } catch (error: any) {
    console.error('❌ Assets delete error:', error)
    res.status(500).json({ error: error.message })
  }
})

export default router
