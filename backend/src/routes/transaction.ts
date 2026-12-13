import { Router, Response } from 'express'
import { supabase } from '../lib/supabase.js'
import { AuthRequest } from '../middleware/auth.js'

const router = Router()

console.log('🔄 Loading transaction routes')

// GET - Obtener transacciones del usuario
router.get('/', async (req: AuthRequest, res: Response) => {
  try {
    console.log('📥 GET /transaction - User:', req.user?.id)
    
    if (!req.user?.id) {
      return res.status(401).json({ error: 'Unauthorized' })
    }

    const { data, error } = await supabase
      .from('transactions')
      .select('*')
      .eq('profile_id', req.user.profile_id)
      .order('created_at', { ascending: false })

    if (error) throw error

    res.json({ success: true, data })
  } catch (error: any) {
    console.error('Transaction GET error:', error)
    res.status(500).json({ error: error.message })
  }
})

// POST - Crear transacción
// Ajusta el saldo de una tarjeta del usuario (delta puede ser negativo)
async function adjustCardBalance(profileId: string, cardId: string, delta: number) {
  if (!cardId || !delta) return
  const { data: card } = await supabase
    .from('cards').select('id, balance')
    .eq('id', cardId).eq('profile_id', profileId).single()
  if (card) {
    await supabase.from('cards')
      .update({ balance: Math.max(0, (Number(card.balance) || 0) + delta) })
      .eq('id', cardId)
  }
}
// Efecto de una transacción sobre el saldo de su tarjeta:
// gasto con tarjeta suma; pago a la tarjeta (categoría deuda) resta.
const cardEffect = (tx: any) => {
  if (!tx?.card_id || tx.type !== 'expense') return 0
  if (tx.payment_method === 'credit_card') return Number(tx.amount) || 0
  if (tx.payment_method === 'card_payment' && tx.category === 'debt') return -(Number(tx.amount) || 0)
  return 0
}

router.post('/', async (req: AuthRequest, res: Response) => {
  try {
    console.log('📤 POST /transaction - User:', req.user?.id)
    
    if (!req.user?.id) {
      return res.status(401).json({ error: 'Unauthorized' })
    }

    const { amount, category, description, date, type, merchant, payment_method, notes, card_id } = req.body

    if (!amount || !category) {
      return res.status(400).json({ error: 'Amount and category required' })
    }

    // Un pago a tarjeta no puede superar su saldo: si lo hiciera, el saldo
    // quedaría en cero y borrar la transacción lo inflaría por encima.
    if (card_id && payment_method === 'card_payment' && category === 'debt') {
      const { data: card } = await supabase
        .from('cards')
        .select('id, balance')
        .eq('id', card_id)
        .eq('profile_id', req.user.profile_id)
        .single()
      if (!card) {
        return res.status(404).json({ error: 'Card not found or unauthorized' })
      }
      if (Number(amount) > (Number(card.balance) || 0)) {
        return res.status(400).json({ error: 'Payment exceeds card balance' })
      }
    }

    const { data, error } = await supabase
      .from('transactions')
      .insert([{
        profile_id: req.user.profile_id,
        amount,
        category,
        description,
        date: date || new Date().toISOString(),
        type: type || 'expense',
        merchant: merchant || null,
        payment_method: payment_method || null,
        card_id: card_id || null,
        notes: notes || null,
        created_at: new Date().toISOString(),
      }])
      .select()
      .single()

    if (error) throw error

    // Tracking de tarjeta: gasto con tarjeta suma a su saldo,
    // pago a la tarjeta lo baja.
    let cardBalance: number | null = null
    const effect = cardEffect(data)
    if (data.card_id && effect) {
      await adjustCardBalance(req.user.profile_id as string, data.card_id, effect)
      const { data: card } = await supabase
        .from('cards')
        .select('balance')
        .eq('id', data.card_id)
        .eq('profile_id', req.user.profile_id)
        .single()
      cardBalance = card ? Number(card.balance) : null
    }

    res.status(201).json({ success: true, data, card_balance: cardBalance })
  } catch (error: any) {
    console.error('Transaction POST error:', error)
    res.status(500).json({ error: error.message })
  }
})

// PUT - Actualizar transacción (solo del usuario)
router.put('/:id', async (req: AuthRequest, res: Response) => {
  try {
    console.log('📝 PUT /transaction/:id - User:', req.user?.id)

    if (!req.user?.id) {
      return res.status(401).json({ error: 'Unauthorized' })
    }

    const { amount, category, description, date, type, merchant, payment_method, notes, card_id } = req.body

    const { data: existing } = await supabase
      .from('transactions')
      .select('*')
      .eq('id', req.params.id)
      .eq('profile_id', req.user.profile_id)
      .single()

    if (!existing) {
      return res.status(404).json({ error: 'Transaction not found or unauthorized' })
    }

    const { data, error } = await supabase
      .from('transactions')
      .update({
        ...(amount !== undefined && { amount }),
        ...(category && { category }),
        ...(description !== undefined && { description }),
        ...(date && { date }),
        ...(type && { type }),
        ...(merchant !== undefined && { merchant }),
        ...(payment_method !== undefined && { payment_method }),
        ...(notes !== undefined && { notes }),
        ...(card_id !== undefined && { card_id: card_id || null }),
      })
      .eq('id', req.params.id)
      .eq('profile_id', req.user.profile_id)
      .select()
      .single()

    if (error) throw error

    // Reajuste de saldo: revertir efecto anterior y aplicar el nuevo
    const oldEffect = cardEffect(existing)
    const newEffect = cardEffect(data)
    if (existing.card_id && oldEffect) await adjustCardBalance(req.user.profile_id as string, existing.card_id, -oldEffect)
    if (data.card_id && newEffect) await adjustCardBalance(req.user.profile_id as string, data.card_id, newEffect)

    res.json({ success: true, data })
  } catch (error: any) {
    console.error('Transaction PUT error:', error)
    res.status(500).json({ error: error.message })
  }
})

// DELETE - Borrar transacción (solo del usuario)
router.delete('/:id', async (req: AuthRequest, res: Response) => {
  try {
    console.log('🗑️ DELETE /transaction/:id - User:', req.user?.id)

    if (!req.user?.id) {
      return res.status(401).json({ error: 'Unauthorized' })
    }

    const { data: existing } = await supabase
      .from('transactions')
      .select('*')
      .eq('id', req.params.id)
      .eq('profile_id', req.user.profile_id)
      .single()

    if (!existing) {
      return res.status(404).json({ error: 'Transaction not found or unauthorized' })
    }

    const { error } = await supabase
      .from('transactions')
      .delete()
      .eq('id', req.params.id)
      .eq('profile_id', req.user.profile_id)

    if (error) throw error

    // Revertir el efecto sobre el saldo de la tarjeta
    const effect = cardEffect(existing)
    if (existing.card_id && effect) await adjustCardBalance(req.user.profile_id as string, existing.card_id, -effect)

    res.json({ success: true, message: 'Transaction deleted' })
  } catch (error: any) {
    console.error('Transaction DELETE error:', error)
    res.status(500).json({ error: error.message })
  }
})

export default router
