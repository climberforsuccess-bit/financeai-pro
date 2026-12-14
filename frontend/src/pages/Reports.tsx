import { useEffect, useMemo, useState } from 'react'
import { useAuthStore } from '../stores/authStore'
import { useLanguage } from '../context/LanguageContext'
import apiClient from '../services/apiClient'
import {
  BarChart, Bar, PieChart, Pie, Cell,
  AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip,
  Legend, ResponsiveContainer
} from 'recharts'
import { TrendingUp, AlertCircle, Target, Download } from 'lucide-react'
import { useFreedMinimumChoice } from '../lib/freedMinimum'
import { calculateAvalancheStrategy } from '../lib/debt-strategies'

// Reportes (14-dic-2026): primero el resumen que sirve, después el
// archivo. Todo determinista, sin IA, con cifras reales registradas.
// La fecha libre de deuda responde a la decisión de la persona sobre
// el mínimo liberado, igual que en Deudas y Dashboard: la app no asume.

const money = (n: number) =>
  `$${n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`

// Fecha local sin corrimiento: 'YYYY-MM-DD' se lee como día local.
const dateKey = (d: any) => String(d || '').slice(0, 10)
const parseLocalDate = (d: string) => new Date(`${dateKey(d)}T00:00:00`)

const CAT_ES: Record<string, string> = {
  food: 'Comida', transport: 'Transporte', housing: 'Vivienda',
  utilities: 'Servicios', entertainment: 'Entretenimiento', health: 'Salud',
  shopping: 'Compras', other: 'Otros', salary: 'Salario', subscriptions: 'Suscripciones',
  debt: 'Deudas', card_payment: 'Pago de tarjeta', income: 'Ingreso',
}

interface SavedReport {
  id: string
  period_start: string
  net_worth: number
  total_debt: number
  created_at?: string
  ai_insights?: { summary: string; key_points: string[]; recommendations: string[] }
}

export default function Reports() {
  const { session } = useAuthStore()
  const { language } = useLanguage()
  const es = language === 'es'
  const [freedChoice] = useFreedMinimumChoice()
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [reports, setReports] = useState<SavedReport[]>([])
  const [transactions, setTransactions] = useState<any[]>([])
  const [debts, setDebts] = useState<any[]>([])
  const [cards, setCards] = useState<any[]>([])
  const [generatingReport, setGeneratingReport] = useState(false)
  const [savedPoint, setSavedPoint] = useState(false)
  const [dlMonth, setDlMonth] = useState(new Date().getMonth() + 1)
  const [dlYear, setDlYear] = useState(new Date().getFullYear())
  const [dlWholeYear, setDlWholeYear] = useState(false)
  const [downloading, setDownloading] = useState(false)
  const [dlFormat, setDlFormat] = useState<'csv' | 'pdf'>('csv')
  const [assets, setAssets] = useState<{ id: string; name: string; amount: number }[]>([])
  const [assetName, setAssetName] = useState('')
  const [assetAmount, setAssetAmount] = useState('')
  const [editingAsset, setEditingAsset] = useState<string | null>(null)

  const loadAssets = async () => {
    try {
      const r = await apiClient.get('/api/assets')
      setAssets(r.data.data || [])
    } catch { setAssets([]) }
  }

  const saveAsset = async () => {
    const amount = parseFloat(assetAmount)
    if (!assetName.trim() || isNaN(amount) || amount < 0) return
    try {
      if (editingAsset) await apiClient.put(`/api/assets/${editingAsset}`, { name: assetName.trim(), amount })
      else await apiClient.post('/api/assets', { name: assetName.trim(), amount })
      setAssetName(''); setAssetAmount(''); setEditingAsset(null)
      loadAssets()
    } catch { /* sin romper la página */ }
  }

  const deleteAsset = async (id: string) => {
    try { await apiClient.delete(`/api/assets/${id}`); loadAssets() } catch { /* noop */ }
  }

  const totalAssets = assets.reduce((s, a) => s + (Number(a.amount) || 0), 0)

  const loadAll = async () => {
    try {
      setError(null)
      const [repRes, txRes, debtsRes, cardsRes] = await Promise.all([
        apiClient.get('/api/reports').catch(() => ({ data: { data: [] } })),
        apiClient.get('/api/transactions').catch(() => ({ data: { data: [] } })),
        apiClient.get('/api/debts').catch(() => ({ data: { data: [] } })),
        apiClient.get('/api/cards').catch(() => ({ data: { data: [] } })),
      ])
      setReports(repRes.data.data || [])
      setTransactions(txRes.data.data || [])
      setDebts(debtsRes.data.data || [])
      setCards((cardsRes.data.data || []).filter((c: any) => c.card_type !== 'debit'))
    } catch (err: any) {
      setError(err.response?.data?.error || err.message)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    if (!session?.access_token) return
    loadAll()
    loadAssets()
  }, [session?.access_token])

  const generateNewReport = async () => {
    try {
      setGeneratingReport(true)
      setError(null)
      const response = await apiClient.post('/api/reports/generate', { report_type: 'monthly' }, { timeout: 45000 })
      // El backend responde { report }, no { data }: se aceptan ambas.
      const newReport = response.data.report || response.data.data
      if (newReport) setReports(prev => [newReport, ...prev.filter(r => r.id !== newReport.id)])
      setSavedPoint(true)
      setTimeout(() => setSavedPoint(false), 4000)
    } catch (err: any) {
      setError(err.code === 'ECONNABORTED'
        ? (es ? 'El servidor tardó demasiado. Tu punto de hoy ya se ve arriba; reintenta guardar en un momento.'
              : 'The server took too long. Today\u2019s point already shows above; try saving again in a moment.')
        : (err.response?.data?.error || err.message))
    } finally {
      setGeneratingReport(false)
    }
  }

  // ---------- Resumen del mes (determinista) ----------
  const now = new Date()
  const monthKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`
  const prevDate = new Date(now.getFullYear(), now.getMonth() - 1, 1)
  const prevKey = `${prevDate.getFullYear()}-${String(prevDate.getMonth() + 1).padStart(2, '0')}`
  const monthName = now.toLocaleDateString(es ? 'es-US' : 'en-US', { month: 'long', year: 'numeric' })

  const monthTx = transactions.filter(tx => dateKey(tx.date).slice(0, 7) === monthKey)
  // Mes anterior al mismo día: comparación justa, no mes completo vs parcial.
  const prevTx = transactions.filter(tx =>
    dateKey(tx.date).slice(0, 7) === prevKey &&
    Number(dateKey(tx.date).slice(8, 10)) <= now.getDate())
  const sumType = (list: any[], type: string) =>
    list.filter(t => t.type === type).reduce((s, t) => s + (Number(t.amount) || 0), 0)
  const income = sumType(monthTx, 'income')
  const expenses = sumType(monthTx, 'expense')
  const left = income - expenses
  const prevIncome = sumType(prevTx, 'income')
  const prevExpenses = sumType(prevTx, 'expense')
  const hasPrev = prevTx.length > 0

  const byCategory = (list: any[]) => {
    const map: Record<string, number> = {}
    list.filter(t => t.type === 'expense').forEach(t => {
      const cat = String(t.category || 'other')
      map[cat] = (map[cat] || 0) + (Number(t.amount) || 0)
    })
    return map
  }
  const catNow = byCategory(monthTx)
  const catPrev = byCategory(prevTx)
  const topRise = useMemo(() => {
    if (!hasPrev) return null
    let best: { cat: string; now: number; prev: number; delta: number } | null = null
    for (const cat of Object.keys(catNow)) {
      const delta = catNow[cat] - (catPrev[cat] || 0)
      if (delta > 0 && (!best || delta > best.delta)) {
        best = { cat, now: catNow[cat], prev: catPrev[cat] || 0, delta }
      }
    }
    return best
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [JSON.stringify(catNow), JSON.stringify(catPrev), hasPrev])

  const catLabel = (cat: string) => es ? (CAT_ES[cat.toLowerCase()] || cat) : cat

  // ---------- Fecha libre de deuda según tu decisión ----------
  const items = [
    ...debts.filter(d => !d.card_id && (Number(d.current_balance) || 0) > 0).map(d => ({
      id: d.id, name: d.name, balance: Number(d.current_balance) || 0,
      apr: Number(d.interest_rate) || 0, minimum: Number(d.minimum_payment) || 0,
    })),
    ...cards.filter(c => (Number(c.balance) || 0) > 0).map(c => ({
      id: c.id, name: c.name, balance: Number(c.balance) || 0,
      apr: Number(c.apr) || 0, minimum: Number(c.minimum_payment) || 0,
    })),
  ]
  const totalDebt = items.reduce((s, i) => s + i.balance, 0)
  const missingMinimums = items.filter(i => i.minimum <= 0)
  const recycleFreed = freedChoice === 'next-debt'
  let payoffMonths: number | null = null
  if (items.length > 0 && missingMinimums.length === 0) {
    const totalMinimums = items.reduce((s, i) => s + i.minimum, 0)
    const plan = calculateAvalancheStrategy(
      items.map(i => ({
        id: i.id, name: i.name, current_balance: i.balance,
        interest_rate: i.apr, minimum_payment: i.minimum,
      })),
      totalMinimums,
      { recycleFreedMinimums: recycleFreed },
    )
    if (plan.totalMonths > 0 && plan.debts.every(d => d.payoffMonth > 0)) {
      payoffMonths = plan.totalMonths
    }
  }
  const freeDate = payoffMonths !== null
    ? new Date(now.getFullYear(), now.getMonth() + payoffMonths, 1)
    : null

  // ---------- Patrimonio con historia real ----------
  const netWorthToday = totalAssets - totalDebt
  const trend = useMemo(() => {
    // Un punto por mes desde reportes guardados (el más reciente de
    // cada mes), sin inventar historia hacia atrás.
    const byMonth = new Map<string, { key: string; value: number; created: string }>()
    for (const r of reports) {
      const key = dateKey(r.period_start).slice(0, 7)
      if (!key || r.net_worth === null || r.net_worth === undefined) continue
      const created = String(r.created_at || '')
      const existing = byMonth.get(key)
      if (!existing || created > existing.created) {
        byMonth.set(key, { key, value: Number(r.net_worth) || 0, created })
      }
    }
    const points = [...byMonth.values()].sort((a, b) => a.key.localeCompare(b.key))
    // El punto de hoy, calculado en vivo, manda sobre el del mes actual.
    const todayPoint = { key: monthKey, value: netWorthToday, created: '' }
    const merged = points.filter(p => p.key !== monthKey)
    merged.push(todayPoint)
    merged.sort((a, b) => a.key.localeCompare(b.key))
    return merged.map(p => ({
      month: p.key === monthKey
        ? (es ? 'Hoy' : 'Today')
        : parseLocalDate(`${p.key}-01`).toLocaleDateString(es ? 'es-US' : 'en-US', { month: 'short', year: '2-digit' }),
      value: p.value,
    }))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [JSON.stringify(reports.map(r => [r.period_start, r.net_worth, r.created_at])), netWorthToday, monthKey, es])

  // Reportes viejos pueden traer ai_insights con otra forma: se sanea
  // antes de renderizar. Renderizar un objeto tumbaba la pantalla entera.
  const rawInsights: any = reports.find(r => r.ai_insights && typeof (r.ai_insights as any).summary === 'string')?.ai_insights
  const latestInsights = rawInsights ? {
    summary: String(rawInsights.summary),
    recommendations: Array.isArray(rawInsights.recommendations)
      ? rawInsights.recommendations.filter((r: any) => typeof r === 'string')
      : [],
  } : null

  // ---------- Descarga por mes o año (intacta, fechas locales) ----------
  const downloadPeriodReport = async () => {
    try {
      setDownloading(true)
      setError(null)
      const all = transactions
      const inPeriod = all.filter((tx: any) => {
        const key = dateKey(tx.date)
        return Number(key.slice(0, 4)) === dlYear && (dlWholeYear || Number(key.slice(5, 7)) === dlMonth)
      })
      const dlIncome = sumType(inPeriod, 'income')
      const dlExpenses = sumType(inPeriod, 'expense')
      const byCat = byCategory(inPeriod)
      const periodLabel = dlWholeYear ? `${dlYear}` : `${dlYear}-${String(dlMonth).padStart(2, '0')}`
      const lines = [
        `FinanceAI Pro - Reporte ${periodLabel}`,
        `Ingresos,${dlIncome.toFixed(2)}`,
        `Gastos,${dlExpenses.toFixed(2)}`,
        `Balance,${(dlIncome - dlExpenses).toFixed(2)}`,
        '',
        'Gastos por categoria',
        ...Object.entries(byCat).sort((a, b) => b[1] - a[1]).map(([c, v]) => `${c},${v.toFixed(2)}`),
        '',
        'fecha,descripcion,comercio,categoria,tipo,monto',
        ...inPeriod.map((tx: any) => [dateKey(tx.date), `"${(tx.description || '').replace(/"/g, '""')}"`, `"${(tx.merchant || '').replace(/"/g, '""')}"`, tx.category, tx.type, tx.amount].join(',')),
      ]
      if (dlFormat === 'csv') {
        const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8' })
        const url = URL.createObjectURL(blob)
        const a = document.createElement('a')
        a.href = url
        a.download = `reporte-financeai-${periodLabel}.csv`
        a.click()
        URL.revokeObjectURL(url)
      } else {
        const esc = (v: any) => String(v ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;')
        const catRows = Object.entries(byCat).sort((a, b) => b[1] - a[1])
          .map(([c, v]) => `<tr><td>${esc(c)}</td><td style="text-align:right">$${v.toFixed(2)}</td></tr>`).join('')
        const txRows = inPeriod.map((tx: any) =>
          `<tr><td>${esc(dateKey(tx.date))}</td><td>${esc(tx.description)}</td><td>${esc(tx.category)}</td><td>${tx.type === 'income' ? 'Ingreso' : 'Gasto'}</td><td style="text-align:right">$${Number(tx.amount).toFixed(2)}</td></tr>`).join('')
        const w = window.open('', '_blank')
        if (!w) throw new Error(es ? 'El navegador bloqueó la ventana del PDF. Permite ventanas emergentes.' : 'The browser blocked the PDF window. Allow pop-ups.')
        w.document.write(`<!doctype html><html lang="es"><head><meta charset="utf-8">
          <title>Reporte FinanceAI Pro ${periodLabel}</title>
          <style>
            body{font-family:-apple-system,Segoe UI,Roboto,sans-serif;margin:40px;color:#0a1a33}
            header{background:#081426;color:#fff;padding:24px;border-radius:12px}
            header h1{margin:0;font-size:24px} header p{margin:4px 0 0;color:#67e8f9;letter-spacing:2px;font-size:11px;text-transform:uppercase}
            .kpis{display:flex;gap:16px;margin:24px 0}
            .kpi{flex:1;border:1px solid #dbe4f0;border-radius:12px;padding:16px}
            .kpi span{display:block;font-size:11px;text-transform:uppercase;letter-spacing:1px;color:#64748b}
            .kpi strong{font-size:24px}
            table{width:100%;border-collapse:collapse;margin:16px 0 32px}
            th,td{padding:8px;border-bottom:1px solid #e2e8f0;text-align:left;font-size:14px}
            th{text-transform:uppercase;font-size:11px;letter-spacing:1px;color:#64748b}
            h2{font-size:18px;margin:24px 0 0}
            @media print{body{margin:16px}}
          </style></head><body>
          <header><h1>FinanceAI Pro</h1><p>Reporte ${periodLabel}</p></header>
          <div class="kpis">
            <div class="kpi"><span>Ingresos</span><strong style="color:#16a34a">$${dlIncome.toFixed(2)}</strong></div>
            <div class="kpi"><span>Gastos</span><strong style="color:#dc2626">$${dlExpenses.toFixed(2)}</strong></div>
            <div class="kpi"><span>Balance</span><strong style="color:#0891b2">$${(dlIncome - dlExpenses).toFixed(2)}</strong></div>
          </div>
          <h2>Gastos por categoría</h2>
          <table><tr><th>Categoría</th><th style="text-align:right">Total</th></tr>${catRows || '<tr><td colspan="2">Sin gastos en el período</td></tr>'}</table>
          <h2>Transacciones (${inPeriod.length})</h2>
          <table><tr><th>Fecha</th><th>Descripción</th><th>Categoría</th><th>Tipo</th><th style="text-align:right">Monto</th></tr>${txRows || '<tr><td colspan="5">Sin transacciones en el período</td></tr>'}</table>
          <script>window.onload=()=>window.print()<\/script>
          </body></html>`)
        w.document.close()
      }
    } catch (err: any) {
      setError(err.response?.data?.error || err.message)
    } finally {
      setDownloading(false)
    }
  }

  if (loading) {
    return (
      <div className="p-8 flex items-center justify-center min-h-screen">
        <div className="text-center">
          <div className="animate-spin mb-4">
            <div className="h-12 w-12 border-4 border-cyan-200 border-t-cyan-500 rounded-full mx-auto"></div>
          </div>
          <p className="text-slate-300">{es ? 'Cargando reportes...' : 'Loading reports...'}</p>
        </div>
      </div>
    )
  }

  const cardCls = 'bg-[#0e2140] border border-white/10 rounded-2xl p-5 sm:p-6'

  return (
    <div className="p-4 sm:p-8 max-w-6xl mx-auto">
      <h1 className="text-3xl sm:text-4xl font-bold text-white mb-1">
        {es ? '📊 Reportes' : '📊 Reports'}
      </h1>
      <p className="text-slate-400 mb-6 capitalize">{monthName}</p>

      {error && (
        <div className="mb-6 p-4 bg-red-500/10 border border-red-500/20 rounded-lg flex items-center gap-3">
          <AlertCircle className="text-red-500" size={20} />
          <p className="text-red-400">{error}</p>
        </div>
      )}

      {/* 1. RESUMEN DEL MES EN LENGUAJE LLANO */}
      <div className="rounded-2xl p-5 sm:p-8 mb-6 bg-gradient-to-br from-[#0e2140] to-[#081426] border border-cyan-300/30">
        <p className="text-slate-300 text-sm mb-2">{es ? 'Tu mes hasta hoy' : 'Your month so far'}</p>
        {monthTx.length === 0 ? (
          <p className="text-slate-200">
            {es ? 'Aún no registras movimientos este mes. Escanea un recibo o añade una transacción y aquí verás tu resumen.'
                : 'No movements logged this month yet. Scan a receipt or add a transaction and your summary will show here.'}
          </p>
        ) : (
          <>
            <p className="text-xl sm:text-2xl text-white leading-relaxed">
              {es
                ? <>Entró <b className="text-green-400">{money(income)}</b>, salió <b className="text-red-400">{money(expenses)}</b> y {left >= 0 ? 'quedó' : 'faltó'} <b className={left >= 0 ? 'text-cyan-300' : 'text-amber-300'}>{money(Math.abs(left))}</b>.</>
                : <><b className="text-green-400">{money(income)}</b> came in, <b className="text-red-400">{money(expenses)}</b> went out, and <b className={left >= 0 ? 'text-cyan-300' : 'text-amber-300'}>{money(Math.abs(left))}</b> {left >= 0 ? 'is left' : 'is missing'}.</>}
            </p>
            <p className="text-slate-300 mt-3 text-sm sm:text-base">
              {!hasPrev
                ? (es ? 'Sin datos del mes anterior para comparar.' : 'No data from last month to compare.')
                : topRise
                  ? (es
                      ? <>Lo que más subió: <b className="text-amber-300">{catLabel(topRise.cat)}</b>, de {money(topRise.prev)} a {money(topRise.now)} (+{money(topRise.delta)}) contra el mismo período del mes anterior.</>
                      : <>Biggest increase: <b className="text-amber-300">{catLabel(topRise.cat)}</b>, from {money(topRise.prev)} to {money(topRise.now)} (+{money(topRise.delta)}) vs the same period last month.</>)
                  : (es ? 'Ninguna categoría subió contra el mismo período del mes anterior. Bien ahí.'
                        : 'No category went up vs the same period last month. Nice.')}
            </p>
          </>
        )}
      </div>

      {/* 2 + 3. FECHA LIBRE DE DEUDA Y PATRIMONIO */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mb-6">
        <div className={cardCls}>
          <div className="flex items-center justify-between mb-2">
            <h3 className="text-purple-300 text-sm font-medium">{es ? 'Libre de deuda' : 'Debt-free date'}</h3>
            <Target className="text-purple-300" size={20} />
          </div>
          {items.length === 0 ? (
            <>
              <p className="text-2xl font-black text-green-400">{es ? '🎉 Sin deuda registrada' : '🎉 No debt on record'}</p>
              <p className="text-slate-400 text-sm mt-1">{es ? 'Si tienes alguna deuda o tarjeta con saldo, regístrala en Deudas o Tarjetas.' : 'If you have any debt or card balance, log it in Debts or Cards.'}</p>
            </>
          ) : freeDate ? (
            <>
              <p className="text-3xl font-black text-white capitalize">
                {freeDate.toLocaleDateString(es ? 'es-US' : 'en-US', { month: 'long', year: 'numeric' })}
              </p>
              <p className="text-slate-300 text-sm mt-1">
                {es ? `Faltan ${payoffMonths} meses pagando tus mínimos · Deuda total ${money(totalDebt)}`
                    : `${payoffMonths} months to go paying your minimums · Total debt ${money(totalDebt)}`}
              </p>
              <p className="text-slate-400 text-sm mt-2">
                {freedChoice === 'next-debt'
                  ? (es ? 'Según tu decisión, el mínimo liberado ataca la siguiente deuda.'
                        : 'Per your decision, the freed minimum attacks the next debt.')
                  : freedChoice === 'goal'
                    ? (es ? 'Según tu decisión, el mínimo liberado va a tu meta: esta fecha no lo recicla a otra deuda.'
                          : 'Per your decision, the freed minimum goes to your goal: this date does not roll it into another debt.')
                    : (es ? 'Sin reciclar mínimos liberados, porque aún no decides qué hacer con ese dinero. Escógelo en Deudas o Metas.'
                          : 'Freed minimums are not rolled over, because you have not decided what to do with that money yet. Choose in Debts or Goals.')}
              </p>
            </>
          ) : (
            <>
              <p className="text-3xl font-black text-white">{money(totalDebt)}</p>
              <p className="text-amber-300 text-sm mt-1">
                {es ? `Añade el pago mínimo de ${missingMinimums.map(i => i.name).join(', ')} y te calculo tu fecha libre de deuda.`
                    : `Add the minimum payment for ${missingMinimums.map(i => i.name).join(', ')} and I'll calculate your debt-free date.`}
              </p>
            </>
          )}
        </div>

        <div className={cardCls}>
          <div className="flex items-center justify-between mb-2">
            <h3 className="text-emerald-300 text-sm font-medium">
              {assets.length > 0 ? (es ? 'Patrimonio neto' : 'Net worth') : (es ? 'Deuda total' : 'Total debt')}
            </h3>
            <TrendingUp className="text-emerald-300" size={20} />
          </div>
          <p className="text-3xl font-black text-white">
            {money(assets.length > 0 ? netWorthToday : totalDebt)}
          </p>
          <p className="text-slate-400 text-sm mt-1">
            {assets.length > 0
              ? (es ? `Activos ${money(totalAssets)} − deuda ${money(totalDebt)}` : `Assets ${money(totalAssets)} − debt ${money(totalDebt)}`)
              : (es ? 'Registra tus activos abajo (cuentas, 401k, carro) para ver tu patrimonio neto real.'
                    : 'Add your assets below (accounts, 401k, car) to see your real net worth.')}
          </p>
        </div>
      </div>

      {/* TENDENCIA DEL PATRIMONIO: HISTORIA REAL */}
      <div className={`${cardCls} mb-6`}>
        <div className="flex flex-wrap items-center justify-between gap-3 mb-2">
          <h3 className="text-white font-bold text-lg">{es ? 'Tendencia del patrimonio' : 'Net worth trend'}</h3>
          <button
            onClick={generateNewReport}
            disabled={generatingReport}
            className="px-4 py-2 bg-cyan-300 text-[#081426] text-sm font-bold rounded-lg hover:bg-cyan-200 transition disabled:opacity-50"
          >
            {generatingReport
              ? (es ? '⏳ Guardando...' : '⏳ Saving...')
              : savedPoint
                ? (es ? '✅ Punto guardado' : '✅ Point saved')
                : (es ? 'Guardar punto de este mes' : 'Save this month\u2019s point')}
          </button>
        </div>
        <p className="text-slate-400 text-sm mb-4">
          {trend.length >= 2
            ? (es ? 'Cada punto es un reporte guardado; el de hoy se calcula en vivo. Sin historia inventada.'
                  : 'Each point is a saved report; today\u2019s is calculated live. No invented history.')
            : (es ? 'Por ahora solo está el punto de hoy: aún no hay historia guardada. Guarda el punto de este mes y la tendencia nace el mes que viene.'
                  : 'For now there is only today\u2019s point: no saved history yet. Save this month\u2019s point and the trend starts next month.')}
        </p>
        <ResponsiveContainer width="100%" height={260}>
          <AreaChart data={trend}>
            <defs>
              <linearGradient id="colorValue" x1="0" y1="0" x2="0" y2="1">
                <stop offset="5%" stopColor="#22d3ee" stopOpacity={0.8} />
                <stop offset="95%" stopColor="#22d3ee" stopOpacity={0} />
              </linearGradient>
            </defs>
            <CartesianGrid strokeDasharray="3 3" stroke="#334155" />
            <XAxis dataKey="month" stroke="#94A3B8" />
            <YAxis stroke="#94A3B8" tickFormatter={(v: number) => `$${Number(v).toLocaleString('en-US')}`} width={80} />
            <Tooltip
              contentStyle={{ backgroundColor: '#0e2140', border: '1px solid #334155' }}
              formatter={(value: any) => money(Number(value ?? 0))}
            />
            <Area type="monotone" dataKey="value" name={es ? 'Patrimonio' : 'Net worth'} stroke="#22d3ee" fillOpacity={1} fill="url(#colorValue)" dot={{ r: 4 }} />
          </AreaChart>
        </ResponsiveContainer>
      </div>

      {/* GRÁFICOS DEL MES */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 mb-6">
        {Object.keys(catNow).length > 0 && (
          <div className={cardCls}>
            <h3 className="text-white font-bold text-lg mb-4">{es ? 'Gastos por categoría (este mes)' : 'Expenses by category (this month)'}</h3>
            <ResponsiveContainer width="100%" height={280}>
              <PieChart>
                <Pie
                  data={Object.entries(catNow).map(([cat, value]) => ({ name: catLabel(cat), value }))}
                  cx="50%" cy="50%" innerRadius={55} outerRadius={95} paddingAngle={2} dataKey="value"
                >
                  {Object.keys(catNow).map((cat, idx) => (
                    <Cell key={`cell-${cat}`} fill={['#22d3ee', '#10B981', '#F59E0B', '#EF4444', '#8B5CF6', '#EC4899', '#14B8A6', '#F97316'][idx % 8]} />
                  ))}
                </Pie>
                <Tooltip formatter={(value: any) => money(Number(value ?? 0))} />
                <Legend />
              </PieChart>
            </ResponsiveContainer>
          </div>
        )}

        <div className={cardCls}>
          <h3 className="text-white font-bold text-lg mb-4">{es ? 'Ingresos vs gastos' : 'Income vs expenses'}</h3>
          <ResponsiveContainer width="100%" height={280}>
            <BarChart data={[
              { name: es ? 'Este mes' : 'This month', income, expenses },
              { name: es ? 'Mes anterior (mismo período)' : 'Last month (same period)', income: prevIncome, expenses: prevExpenses },
            ]}>
              <CartesianGrid strokeDasharray="3 3" stroke="#334155" />
              <XAxis dataKey="name" stroke="#94A3B8" />
              <YAxis stroke="#94A3B8" />
              <Tooltip
                contentStyle={{ backgroundColor: '#0e2140', border: '1px solid #334155' }}
                formatter={(value: any) => money(Number(value ?? 0))}
              />
              <Legend />
              <Bar dataKey="income" name={es ? 'Ingresos' : 'Income'} fill="#10B981" radius={[8, 8, 0, 0]} />
              <Bar dataKey="expenses" name={es ? 'Gastos' : 'Expenses'} fill="#EF4444" radius={[8, 8, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
          {!hasPrev && (
            <p className="text-slate-400 text-sm mt-2">{es ? 'Sin datos del mes anterior.' : 'No data from last month.'}</p>
          )}
        </div>
      </div>

      {/* MIS ACTIVOS */}
      <div className={`${cardCls} mb-6`}>
        <h3 className="text-white font-bold text-lg mb-2">{es ? 'Mis activos' : 'My assets'}</h3>
        <p className="text-slate-400 text-sm mb-4">{es ? 'Cuentas, 401k, carro… tu patrimonio neto es activos − deuda.' : 'Accounts, 401k, car… your net worth is assets − debt.'}</p>
        {assets.map(a => (
          <div key={a.id} className="flex items-center justify-between py-2 border-b border-white/5">
            <span className="text-slate-200">{a.name}</span>
            <span className="flex items-center gap-3">
              <span className="text-white font-semibold">{money(Number(a.amount) || 0)}</span>
              <button className="text-cyan-300 text-sm" onClick={() => { setEditingAsset(a.id); setAssetName(a.name); setAssetAmount(String(a.amount)) }}>{es ? 'Editar' : 'Edit'}</button>
              <button className="text-red-400 text-sm" onClick={() => deleteAsset(a.id)}>{es ? 'Borrar' : 'Delete'}</button>
            </span>
          </div>
        ))}
        <div className="flex flex-wrap gap-2 mt-4">
          <input value={assetName} onChange={e => setAssetName(e.target.value)} placeholder={es ? 'Nombre (ej. 401k)' : 'Name (e.g. 401k)'} className="bg-[#081426] text-white rounded-lg px-3 py-2 flex-1 min-w-[140px] border border-white/10" />
          <input value={assetAmount} onChange={e => setAssetAmount(e.target.value)} type="number" min="0" placeholder="$" className="bg-[#081426] text-white rounded-lg px-3 py-2 w-32 border border-white/10" />
          <button onClick={saveAsset} className="bg-cyan-300 text-[#081426] font-bold rounded-lg px-4 py-2">{editingAsset ? (es ? 'Guardar' : 'Save') : (es ? 'Añadir' : 'Add')}</button>
        </div>
      </div>

      {/* ANÁLISIS IA GUARDADO (si existe) */}
      {latestInsights && (
        <div className="bg-cyan-400/10 border border-cyan-400/20 rounded-2xl p-5 sm:p-6 mb-6">
          <h3 className="text-cyan-300 font-bold text-lg mb-3">{es ? '🤖 Análisis IA (último reporte guardado)' : '🤖 AI Analysis (latest saved report)'}</h3>
          <p className="text-slate-200 leading-relaxed">{latestInsights.summary}</p>
          {latestInsights.recommendations?.length > 0 && (
            <ul className="space-y-2 mt-4">
              {latestInsights.recommendations.map((rec: string, idx: number) => (
                <li key={idx} className="flex gap-3 text-slate-300">
                  <span className="text-emerald-400 font-bold">✓</span>
                  <span>{rec}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {/* 4. DESCARGAS ABAJO */}
      <div className={cardCls}>
        <h3 className="text-white font-bold text-lg mb-2 flex items-center gap-2">
          <Download size={20} className="text-cyan-300" />
          {es ? 'Descargar reporte' : 'Download report'}
        </h3>
        <p className="text-slate-400 text-sm mb-4">
          {es ? 'CSV o PDF por mes o año completo, con resumen y detalle de transacciones.'
              : 'CSV or PDF by month or full year, with summary and transaction detail.'}
        </p>
        <div className="flex flex-wrap items-center gap-3">
          <select value={dlMonth} onChange={(e) => setDlMonth(Number(e.target.value))} disabled={dlWholeYear}
            className="px-3 py-3 rounded-lg bg-[#081426] border border-white/20 text-white disabled:opacity-40">
            {(es
              ? ['Enero','Febrero','Marzo','Abril','Mayo','Junio','Julio','Agosto','Septiembre','Octubre','Noviembre','Diciembre']
              : ['January','February','March','April','May','June','July','August','September','October','November','December']
            ).map((m, i) => (
              <option key={m} value={i + 1}>{m}</option>
            ))}
          </select>
          <select value={dlYear} onChange={(e) => setDlYear(Number(e.target.value))}
            className="px-3 py-3 rounded-lg bg-[#081426] border border-white/20 text-white">
            {[0,1,2,3].map((off) => { const y = new Date().getFullYear() - off; return <option key={y} value={y}>{y}</option> })}
          </select>
          <label className="flex items-center gap-2 text-slate-300 text-sm">
            <input type="checkbox" checked={dlWholeYear} onChange={(e) => setDlWholeYear(e.target.checked)} />
            {es ? 'Año completo' : 'Whole year'}
          </label>
          <select value={dlFormat} onChange={(e) => setDlFormat(e.target.value as 'csv' | 'pdf')}
            className="px-3 py-3 rounded-lg bg-[#081426] border border-white/20 text-white">
            <option value="csv">CSV</option>
            <option value="pdf">PDF</option>
          </select>
          <button onClick={downloadPeriodReport} disabled={downloading}
            className="px-6 py-3 bg-cyan-300 text-[#081426] font-bold rounded-lg hover:bg-cyan-200 transition disabled:opacity-50">
            {downloading ? (es ? 'Descargando...' : 'Downloading...') : (es ? 'Descargar' : 'Download')}
          </button>
        </div>
      </div>
    </div>
  )
}
