import { Router, Response } from 'express'
import { AuthRequest } from '../middleware/auth.js'
import { getSupabase } from '../utils/supabase.js'

const router = Router()

const validDay = (v: any) => {
  const n = Number(v)
  return Number.isInteger(n) && n >= 1 && n <= 31 ? n : null
}
const isMissingColumn = (e: any) =>
  e?.code === 'PGRST204' || e?.code === '42703' || /due_day|minimum_payment|statement_day|initial_balance/.test(e?.message || '')

// GET all cards
router.get('/', async (req: AuthRequest, res: Response) => {
  try {
    const supabase = getSupabase()
    const profileId = req.user?.profile_id

    if (!profileId) {
      return res.status(401).json({ error: 'Profile ID not found in token' })
    }

    const { data: cards, error } = await supabase
      .from('cards')
      .select('*')
      .eq('profile_id', profileId)
      .order('created_at', { ascending: false })

    if (error) throw error

    // Progreso sin fricción: una tarjeta existente sin punto de partida lo
    // fija sola en su primera carga, con el saldo de hoy. Nadie tiene que
    // editar cada tarjeta solo para que el progreso empiece a contar, y no
    // se inventa historia: el punto de partida es hoy.
    const rows = cards || []
    const sinPartida = rows.filter(
      (c: any) => c.initial_balance === null || c.initial_balance === undefined
    )
    if (sinPartida.length > 0) {
      await Promise.all(
        sinPartida.map(async (c: any) => {
          const partida = Number(c.balance) || 0
          const { error: upErr } = await supabase
            .from('cards')
            .update({ initial_balance: partida })
            .eq('id', c.id)
            .eq('profile_id', profileId)
            .is('initial_balance', null)
          if (!upErr) c.initial_balance = partida
        })
      )
    }

    res.json({ success: true, data: rows })
  } catch (error: any) {
    console.error('Cards GET error:', error)
    res.status(500).json({ error: error.message })
  }
})

// POST new card
router.post('/', async (req: AuthRequest, res: Response) => {
  try {
    const supabase = getSupabase()
    const profileId = req.user?.profile_id
    const { name, bank, balance, limit_amount, apr, color, card_type, due_day, minimum_payment, statement_day } = req.body

    if (!profileId) {
      return res.status(401).json({ error: 'Profile ID not found' })
    }

    if (!name || limit_amount === undefined) {
      return res.status(400).json({ error: 'Name and limit_amount required' })
    }

    console.log('📤 POST /cards recibió card_type:', card_type)

    const { data, error } = await supabase
      .from('cards')
      .insert([{
        profile_id: profileId,
        name,
        bank: bank || '',
        balance: balance || 0,
        limit_amount,
        apr: apr || 0,
        color: color || '#3B82F6',
        card_type: card_type || 'credit',
        due_day: validDay(due_day),
        minimum_payment: Number(minimum_payment) || 0,
        statement_day: validDay(statement_day),
        initial_balance: Number(balance) || 0,
      }])
      .select()
      .single()

    if (error && isMissingColumn(error)) {
      const retry = await supabase.from('cards').insert([{
        profile_id: profileId, name, bank: bank || '', balance: balance || 0,
        limit_amount, apr: apr || 0, color: color || '#3B82F6', card_type: card_type || 'credit',
      }]).select().single()
      if (retry.error) throw retry.error
      return res.status(201).json({ success: true, data: retry.data })
    }
    if (error) throw error

    console.log('✅ Card creada en BD:', data)
    res.status(201).json({ success: true, data })
  } catch (error: any) {
    console.error('Cards POST error:', error)
    res.status(500).json({ error: error.message })
  }
})

// PUT update card
router.put('/:id', async (req: AuthRequest, res: Response) => {
  try {
    const supabase = getSupabase()
    const profileId = req.user?.profile_id
    const cardId = req.params.id
    const { name, bank, balance, limit_amount, apr, color, card_type, due_day, minimum_payment, statement_day } = req.body

    if (!profileId) {
      return res.status(401).json({ error: 'Profile ID not found' })
    }

    console.log('📤 PUT /cards/:id recibió card_type:', card_type)

    const { data: existing } = await supabase
      .from('cards')
      .select('*')
      .eq('id', cardId)
      .eq('profile_id', profileId)
      .single()

    if (!existing) {
      return res.status(404).json({ error: 'Card not found or unauthorized' })
    }

    const updatePayload: any = {}
    // Progreso: tarjeta existente sin punto de partida lo fija hoy con su
    // saldo actual (antes de esta edición), sin inventar historia.
    if ((existing as any).initial_balance === null || (existing as any).initial_balance === undefined) {
      updatePayload.initial_balance = Number((existing as any).balance) || 0
    }
    if (name) updatePayload.name = name
    if (bank) updatePayload.bank = bank
    if (balance !== undefined) updatePayload.balance = balance
    if (limit_amount !== undefined) updatePayload.limit_amount = limit_amount
    if (apr !== undefined) updatePayload.apr = apr
    if (color) updatePayload.color = color
    if (card_type) updatePayload.card_type = card_type
    if (due_day !== undefined) updatePayload.due_day = validDay(due_day)
    if (minimum_payment !== undefined) updatePayload.minimum_payment = Number(minimum_payment) || 0
    if (statement_day !== undefined) updatePayload.statement_day = validDay(statement_day)

    console.log('🔵 Payload para actualizar:', updatePayload)

    const { data, error } = await supabase
      .from('cards')
      .update(updatePayload)
      .eq('id', cardId)
      .select()
      .single()

    if (error && isMissingColumn(error)) {
      const { due_day: _d, minimum_payment: _m, statement_day: _s, initial_balance: _i, ...rest } = updatePayload
      const retry = await supabase.from('cards').update(rest).eq('id', cardId).select().single()
      if (retry.error) throw retry.error
      return res.json({ success: true, data: retry.data })
    }
    if (error) throw error

    console.log('✅ Card actualizada en BD:', data)
    res.json({ success: true, data })
  } catch (error: any) {
    console.error('Cards PUT error:', error)
    res.status(500).json({ error: error.message })
  }
})

// DELETE card
router.delete('/:id', async (req: AuthRequest, res: Response) => {
  try {
    const supabase = getSupabase()
    const profileId = req.user?.profile_id
    const cardId = req.params.id

    if (!profileId) {
      return res.status(401).json({ error: 'Profile ID not found' })
    }

    const { data: existing } = await supabase
      .from('cards')
      .select('id')
      .eq('id', cardId)
      .eq('profile_id', profileId)
      .single()

    if (!existing) {
      return res.status(404).json({ error: 'Card not found or unauthorized' })
    }

    const { error } = await supabase
      .from('cards')
      .delete()
      .eq('id', cardId)

    if (error) throw error

    res.json({ success: true, message: 'Card deleted' })
  } catch (error: any) {
    console.error('Cards DELETE error:', error)
    res.status(500).json({ error: error.message })
  }
})

export default router
