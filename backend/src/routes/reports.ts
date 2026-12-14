import { Router, Response } from 'express'
import { AuthRequest } from '../middleware/auth.js'
import { getSupabase } from '../utils/supabase.js'
import { v4 as uuidv4 } from 'uuid'
import { dateKeyInTimezone, getUserTimezone } from '../services/timezone.js'

const router = Router()

// GET all reports for user (WITH AUTH)
router.get('/', async (req: AuthRequest, res: Response) => {
  try {
    if (!req.user?.id) {
      return res.status(401).json({ error: 'Unauthorized' })
    }

    const supabase = getSupabase()
    const profileId = req.user.id

    const { data: reports, error } = await supabase
      .from('reports')
      .select('*')
      .eq('profile_id', profileId)
      .order('created_at', { ascending: false })
      .limit(12)

    if (error) {
      console.error('Reports fetch error:', error)
      return res.status(500).json({ error: error.message })
    }

    res.json({
      success: true,
      data: reports || []
    })
  } catch (error: any) {
    console.error('Reports error:', error)
    res.status(500).json({ error: error.message })
  }
})

// POST generate new report (WITH AUTH: profileId must match authenticated user)
router.post('/generate', async (req: AuthRequest, res: Response) => {
  try {
    if (!req.user?.id) {
      return res.status(401).json({ error: 'Unauthorized' })
    }

    const supabase = getSupabase()

    // Si el body no trae profileId, usar el del usuario autenticado.
    // Si lo trae, debe coincidir con el usuario autenticado (403 si no).
    const profileId = req.body.profileId || req.user.id

    if (profileId !== req.user.id) {
      return res.status(403).json({ error: 'Forbidden: profileId does not match authenticated user' })
    }

    console.log('📊 Generating report for profile:', profileId)

    const { report_type = 'monthly' } = req.body

    // Periodo = mes actual en la zona del cliente (no la del servidor)
    const tz = await getUserTimezone(profileId)
    const [ty, tm] = dateKeyInTimezone(new Date(), tz).split('-').map(Number)
    const periodStartStr = `${ty}-${String(tm).padStart(2, '0')}-01`
    const lastDay = new Date(Date.UTC(ty, tm, 0)).getUTCDate()
    const periodEndStr = `${ty}-${String(tm).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}`

    console.log(`📅 Period: ${periodStartStr} to ${periodEndStr}`)

    // Mes anterior real para comparación (se calcula antes para
    // pedir todo en paralelo: una espera, no seis en serie).
    const prev = new Date(Date.UTC(ty, tm - 2, 1))
    const py = prev.getUTCFullYear(), pm = prev.getUTCMonth() + 1
    const prevLast = new Date(Date.UTC(py, pm, 0)).getUTCDate()
    const prevStartStr = `${py}-${String(pm).padStart(2, '0')}-01`
    const prevEndStr = `${py}-${String(pm).padStart(2, '0')}-${String(prevLast).padStart(2, '0')}`

    const [debtsRes, transRes, assetsRes, prevRes] = await Promise.all([
      supabase.from('debts').select('*').eq('profile_id', profileId),
      supabase.from('transactions').select('*').eq('profile_id', profileId)
        .gte('date', periodStartStr).lte('date', periodEndStr),
      supabase.from('assets').select('amount').eq('profile_id', profileId),
      supabase.from('transactions').select('type, amount').eq('profile_id', profileId)
        .gte('date', prevStartStr).lte('date', prevEndStr),
    ])
    if (debtsRes.error) throw debtsRes.error
    if (transRes.error) throw transRes.error
    const debts = debtsRes.data
    const transactions = transRes.data
    const assets = assetsRes.data
    const prevTx = prevRes.data

    console.log(`   Found ${debts?.length || 0} debts and ${transactions?.length || 0} transactions in period`)

    // Calculate metrics using correct column names
    const totalDebt = (debts || []).reduce((sum: number, d: any) => sum + (d.current_balance || 0), 0)
    const totalExpenses = (transactions || []).filter((t: any) => t.type === 'expense').reduce((sum: number, t: any) => sum + (t.amount || 0), 0)
    const totalIncome = (transactions || []).filter((t: any) => t.type === 'income').reduce((sum: number, t: any) => sum + (t.amount || 0), 0)
    // Patrimonio neto real: activos registrados - deuda total.
    // Sin activos no hay patrimonio que mostrar (la UI enseña la deuda).
    const totalAssets = (assets || []).reduce((sum: number, a: any) => sum + (Number(a.amount) || 0), 0)
    const hasAssets = (assets || []).length > 0
    const netWorth = totalAssets - totalDebt

    // Group expenses by category
    const expenseByCategory: Record<string, number> = {}
    const incomeByCategory: Record<string, number> = {}
    
    ;(transactions || []).forEach((t: any) => {
      if (t.type === 'expense') {
        const cat = t.category || 'Uncategorized'
        expenseByCategory[cat] = (expenseByCategory[cat] || 0) + (t.amount || 0)
      } else if (t.type === 'income') {
        const cat = t.category || 'Uncategorized'
        incomeByCategory[cat] = (incomeByCategory[cat] || 0) + (t.amount || 0)
      }
    })

    // Calculate debt metrics
    const totalPaid = (debts || []).reduce((sum: number, d: any) => sum + (d.amount_paid || 0), 0)
    const avgDebtAmount = debts && debts.length > 0 ? totalDebt / debts.length : 0

    // Create report using actual columns
    const report = {
      id: uuidv4(),
      profile_id: profileId,
      report_type,
      period_start: periodStartStr,
      period_end: periodEndStr,
      total_income: totalIncome,
      total_expenses: totalExpenses,
      total_debt: totalDebt,
      total_savings: totalIncome - totalExpenses,
      net_worth: netWorth,
      debt_count: debts?.length || 0,
      debt_paid_off: 0,
      debt_paid_amount: totalPaid,
      average_debt_amount: avgDebtAmount,
      transaction_count: transactions?.length || 0,
      expense_by_category: expenseByCategory,
      income_by_category: incomeByCategory,
      currency: 'USD',
      created_at: new Date().toISOString()
    }

    const { data: savedReport, error: saveError } = await supabase
      .from('reports')
      .insert([report])
      .select()

    if (saveError) throw saveError

    const previousTotalExpenses = (prevTx || [])
      .filter((t: any) => t.type === 'expense')
      .reduce((sum: number, t: any) => sum + (t.amount || 0), 0)

    // Proyección libre de deuda pagando los mínimos registrados (con interés)
    let payoffMonths: number | null = null
    let debtFreeDate: string | null = null
    const balances = (debts || [])
      .filter((d: any) => (d.current_balance || 0) > 0)
      .map((d: any) => ({
        balance: Number(d.current_balance) || 0,
        apr: Number(d.interest_rate) || 0,
        minimum: Number(d.minimum_payment) || 0,
      }))
    if (balances.length > 0 && balances.every((b: any) => b.minimum > 0)) {
      let months = 0
      const sim = balances.map((b: any) => ({ ...b }))
      while (sim.some((b: any) => b.balance > 0) && months < 600) {
        months++
        for (const b of sim) {
          if (b.balance <= 0) continue
          b.balance += b.balance * (b.apr / 100 / 12)
          b.balance = Math.max(0, b.balance - b.minimum)
        }
      }
      if (months < 600) {
        payoffMonths = months
        const d = new Date(Date.UTC(ty, tm - 1 + months, 1))
        debtFreeDate = d.toISOString().split('T')[0]
      }
    }

    console.log('✅ Report saved:', report.id)

    res.json({
      success: true,
      report: {
        ...(savedReport[0] || report),
        total_assets: totalAssets,
        has_assets: hasAssets,
        previous_total_expenses: previousTotalExpenses,
        debt_payoff_projection_months: payoffMonths,
        projections: { debt_free_date: debtFreeDate },
      }
    })
  } catch (error: any) {
    console.error('❌ Generate report error:', error)
    res.status(500).json({ error: error.message })
  }
})

export default router
