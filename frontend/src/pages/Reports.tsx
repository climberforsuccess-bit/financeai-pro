import { useEffect, useState } from 'react'
import { useAuthStore } from '../stores/authStore'
import { useLanguage } from '../context/LanguageContext'
import apiClient from '../services/apiClient'
import {
  BarChart, Bar, PieChart, Pie, Cell,
  AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip,
  Legend, ResponsiveContainer
} from 'recharts'
import { TrendingUp, AlertCircle, Target, Zap } from 'lucide-react'

interface ReportData {
  id: string
  report_type: string
  period_start: string
  period_end: string
  total_income: number
  total_expenses: number
  total_debt: number
  total_savings: number
  net_worth: number
  previous_total_expenses: number
  previous_total_income: number
  debt_count: number
  debt_paid_off: number
  debt_paid_amount: number
  average_debt_amount: number
  debt_payoff_projection_months: number
  transaction_count: number
  expense_by_category: Record<string, number>
  income_by_category: Record<string, number>
  goals_total: number
  goals_completed: number
  ai_insights: {
    summary: string
    key_points: string[]
    recommendations: string[]
  }
  projections: {
    debt_free_date: string
    savings_projection_6m: number
  }
  currency: string
}

export default function Reports() {
  const { session } = useAuthStore()
  const { language } = useLanguage()
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [reports, setReports] = useState<ReportData[]>([])
  const [selectedReport, setSelectedReport] = useState<ReportData | null>(null)
  const [generatingReport, setGeneratingReport] = useState(false)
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
    } catch { /* tabla aún no creada: sin romper la página */ }
  }

  const deleteAsset = async (id: string) => {
    try { await apiClient.delete(`/api/assets/${id}`); loadAssets() } catch { /* noop */ }
  }

  const totalAssets = assets.reduce((s, a) => s + (Number(a.amount) || 0), 0)

  useEffect(() => {
    if (!session?.access_token) return
    loadReports()
    loadAssets()
  }, [session?.access_token])

  const loadReports = async () => {
    try {
      setError(null)
      const response = await apiClient.get('/api/reports')
      setReports(response.data.data || [])
      if (response.data.data && response.data.data.length > 0) {
        setSelectedReport(response.data.data[0])
      }
    } catch (err: any) {
      console.error('Reports error:', err)
      setError(err.response?.data?.error || err.message)
    } finally {
      setLoading(false)
    }
  }

  const generateNewReport = async () => {
    try {
      setGeneratingReport(true)
      setError(null)
      const response = await apiClient.post('/api/reports/generate', {
        report_type: 'monthly'
      })
      const newReport = response.data.data
      setReports([newReport, ...reports])
      setSelectedReport(newReport)
    } catch (err: any) {
      console.error('Generate report error:', err)
      setError(err.response?.data?.error || err.message)
    } finally {
      setGeneratingReport(false)
    }
  }

  // Descarga de reporte por mes o año completo (CSV con resumen + detalle)
  const downloadPeriodReport = async () => {
    try {
      setDownloading(true)
      setError(null)
      const response = await apiClient.get('/api/transactions')
      const all = response.data.data || []
      const inPeriod = all.filter((tx: any) => {
        const d = new Date(tx.date)
        return d.getFullYear() === dlYear && (dlWholeYear || d.getMonth() + 1 === dlMonth)
      })
      const income = inPeriod.filter((t: any) => t.type === 'income').reduce((a: number, t: any) => a + Number(t.amount), 0)
      const expenses = inPeriod.filter((t: any) => t.type === 'expense').reduce((a: number, t: any) => a + Number(t.amount), 0)
      const byCat: Record<string, number> = {}
      inPeriod.filter((t: any) => t.type === 'expense').forEach((t: any) => { byCat[t.category] = (byCat[t.category] || 0) + Number(t.amount) })
      const periodLabel = dlWholeYear ? `${dlYear}` : `${dlYear}-${String(dlMonth).padStart(2, '0')}`
      const lines = [
        `FinanceAI Pro - Reporte ${periodLabel}`,
        `Ingresos,${income.toFixed(2)}`,
        `Gastos,${expenses.toFixed(2)}`,
        `Balance,${(income - expenses).toFixed(2)}`,
        '',
        'Gastos por categoria',
        ...Object.entries(byCat).sort((a, b) => b[1] - a[1]).map(([c, v]) => `${c},${v.toFixed(2)}`),
        '',
        'fecha,descripcion,comercio,categoria,tipo,monto',
        ...inPeriod.map((tx: any) => [tx.date, `"${(tx.description || '').replace(/"/g, '""')}"`, `"${(tx.merchant || '').replace(/"/g, '""')}"`, tx.category, tx.type, tx.amount].join(',')),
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
        // PDF: ventana imprimible con la marca; el navegador guarda como PDF
        const esc = (v: any) => String(v ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;')
        const catRows = Object.entries(byCat).sort((a, b) => b[1] - a[1])
          .map(([c, v]) => `<tr><td>${esc(c)}</td><td style="text-align:right">$${v.toFixed(2)}</td></tr>`).join('')
        const txRows = inPeriod.map((tx: any) =>
          `<tr><td>${esc(tx.date)}</td><td>${esc(tx.description)}</td><td>${esc(tx.category)}</td><td>${tx.type === 'income' ? 'Ingreso' : 'Gasto'}</td><td style="text-align:right">$${Number(tx.amount).toFixed(2)}</td></tr>`).join('')
        const w = window.open('', '_blank')
        if (!w) throw new Error('El navegador bloqueó la ventana del PDF. Permite ventanas emergentes.')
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
            <div class="kpi"><span>Ingresos</span><strong style="color:#16a34a">$${income.toFixed(2)}</strong></div>
            <div class="kpi"><span>Gastos</span><strong style="color:#dc2626">$${expenses.toFixed(2)}</strong></div>
            <div class="kpi"><span>Balance</span><strong style="color:#0891b2">$${(income - expenses).toFixed(2)}</strong></div>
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
            <div className="h-12 w-12 border-4 border-blue-200 border-t-blue-600 rounded-full mx-auto"></div>
          </div>
          <p className="text-slate-300">{language === 'es' ? 'Cargando reportes...' : 'Loading reports...'}</p>
        </div>
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-900 via-slate-800 to-slate-900 p-8">
      <div className="max-w-7xl mx-auto">
        {/* Header */}
        <div className="flex justify-between items-start mb-12">
          <div>
            <h1 className="text-5xl font-black text-white mb-2">
              {language === 'es' ? '📊 Reportes Financieros' : '📊 Financial Reports'}
            </h1>
            <p className="text-slate-400 text-lg">
              {language === 'es' 
                ? 'Análisis detallado de tu situación financiera'
                : 'Detailed analysis of your financial situation'}
            </p>
          </div>
        </div>

        {/* Error */}
        {error && (
          <div className="mb-6 p-4 bg-red-500/10 border border-red-500/20 rounded-lg flex items-center gap-3">
            <AlertCircle className="text-red-500" size={20} />
            <p className="text-red-400">{error}</p>
          </div>
        )}

        {/* Action Buttons */}
        <div className="flex flex-wrap items-center gap-3 mb-8">
          <button
            onClick={generateNewReport}
            disabled={generatingReport}
            className="px-6 py-3 bg-gradient-to-r from-blue-500 to-cyan-500 text-white font-semibold rounded-lg hover:from-blue-600 hover:to-cyan-600 transition-all disabled:opacity-50 shadow-lg"
          >
            {generatingReport 
              ? (language === 'es' ? 'Generando...' : 'Generating...')
              : (language === 'es' ? '+ Generar Reporte' : '+ Generate Report')}
          </button>
          <select value={dlMonth} onChange={(e) => setDlMonth(Number(e.target.value))} disabled={dlWholeYear}
            className="px-3 py-3 rounded-lg bg-[#0e2140] border border-white/20 text-white disabled:opacity-40">
            {['Enero','Febrero','Marzo','Abril','Mayo','Junio','Julio','Agosto','Septiembre','Octubre','Noviembre','Diciembre'].map((m, i) => (
              <option key={m} value={i + 1}>{m}</option>
            ))}
          </select>
          <select value={dlYear} onChange={(e) => setDlYear(Number(e.target.value))}
            className="px-3 py-3 rounded-lg bg-[#0e2140] border border-white/20 text-white">
            {[0,1,2,3].map((off) => { const y = new Date().getFullYear() - off; return <option key={y} value={y}>{y}</option> })}
          </select>
          <label className="flex items-center gap-2 text-slate-300 text-sm">
            <input type="checkbox" checked={dlWholeYear} onChange={(e) => setDlWholeYear(e.target.checked)} />
            {language === 'es' ? 'Año completo' : 'Whole year'}
          </label>
          <select value={dlFormat} onChange={(e) => setDlFormat(e.target.value as 'csv' | 'pdf')}
            className="px-3 py-3 rounded-lg bg-[#0e2140] border border-white/20 text-white">
            <option value="csv">CSV</option>
            <option value="pdf">PDF</option>
          </select>
          <button onClick={downloadPeriodReport} disabled={downloading}
            className="px-6 py-3 bg-cyan-300 text-[#081426] font-bold rounded-lg hover:bg-cyan-200 transition-all disabled:opacity-50">
            {downloading ? 'Descargando...' : (language === 'es' ? 'Descargar reporte' : 'Download report')}
          </button>
        </div>

        {/* Reports Tabs */}
        {reports.length > 0 && (
          <div className="flex gap-2 mb-8 overflow-x-auto pb-2">
            {reports.map((report) => (
              <button
                key={report.id}
                onClick={() => setSelectedReport(report)}
                className={`px-4 py-2 rounded-lg font-medium transition-all whitespace-nowrap ${
                  selectedReport?.id === report.id
                    ? 'bg-cyan-400 text-white shadow-lg'
                    : 'bg-slate-700 text-slate-300 hover:bg-slate-600'
                }`}
              >
                {new Date(report.period_start).toLocaleDateString(language === 'es' ? 'es-ES' : 'en-US', {
                  month: 'short',
                  year: 'numeric'
                })}
              </button>
            ))}
          </div>
        )}

        {/* Report Content */}
        {selectedReport && (
          <div className="space-y-8">
            {/* KPI Cards */}
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
              {/* Net Worth */}
              <div className="bg-gradient-to-br from-emerald-500/10 to-teal-500/10 border border-emerald-500/20 rounded-xl p-6 backdrop-blur">
                <div className="flex items-center justify-between mb-2">
                  <h3 className="text-emerald-400 text-sm font-medium">{assets.length > 0 ? (language === 'es' ? 'Patrimonio neto' : 'Net worth') : (language === 'es' ? 'Deuda total' : 'Total debt')}</h3>
                  <TrendingUp className="text-emerald-400" size={20} />
                </div>
                <p className="text-3xl font-black text-white mb-1">
                  {selectedReport.currency} {(assets.length > 0 ? totalAssets - selectedReport.total_debt : selectedReport.total_debt).toLocaleString('en-US', { maximumFractionDigits: 2 })}
                </p>
                <p className="text-emerald-400 text-sm">
                  {assets.length > 0
                    ? (language === 'es' ? `Activos ${totalAssets.toLocaleString('en-US')} − deuda ${selectedReport.total_debt.toLocaleString('en-US')}` : `Assets ${totalAssets.toLocaleString('en-US')} − debt ${selectedReport.total_debt.toLocaleString('en-US')}`)
                    : (language === 'es' ? 'Registra tus activos abajo (cuentas, 401k, carro) para ver tu patrimonio neto real.' : 'Add your assets below (accounts, 401k, car) to see your real net worth.')}
                </p>
              </div>

              {/* Total Debt */}
              <div className="bg-gradient-to-br from-red-500/10 to-pink-500/10 border border-red-500/20 rounded-xl p-6 backdrop-blur">
                <div className="flex items-center justify-between mb-2">
                  <h3 className="text-red-400 text-sm font-medium">{language === 'es' ? 'Deuda Total' : 'Total Debt'}</h3>
                  <AlertCircle className="text-red-400" size={20} />
                </div>
                <p className="text-3xl font-black text-white mb-1">
                  {selectedReport.currency} {selectedReport.total_debt.toLocaleString('en-US', { maximumFractionDigits: 2 })}
                </p>
                <p className="text-red-400 text-sm">{selectedReport.debt_count} {language === 'es' ? 'deudas' : 'debts'}</p>
              </div>

              {/* Monthly Expenses */}
              <div className="bg-gradient-to-br from-orange-500/10 to-amber-500/10 border border-orange-500/20 rounded-xl p-6 backdrop-blur">
                <div className="flex items-center justify-between mb-2">
                  <h3 className="text-orange-400 text-sm font-medium">{language === 'es' ? 'Gastos' : 'Expenses'}</h3>
                  <Zap className="text-orange-400" size={20} />
                </div>
                <p className="text-3xl font-black text-white mb-1">
                  {selectedReport.currency} {selectedReport.total_expenses.toLocaleString('en-US', { maximumFractionDigits: 2 })}
                </p>
                <p className="text-orange-400 text-sm">
                  {selectedReport.previous_total_expenses > 0
                    ? `${((((selectedReport.total_expenses - selectedReport.previous_total_expenses) / selectedReport.previous_total_expenses) * 100).toFixed(1))}% vs mes anterior`
                    : (language === 'es' ? 'Sin datos del mes anterior' : 'No data last month')}
                </p>
              </div>

              {/* Debt-Free Date */}
              <div className="bg-gradient-to-br from-purple-500/10 to-violet-500/10 border border-purple-500/20 rounded-xl p-6 backdrop-blur">
                <div className="flex items-center justify-between mb-2">
                  <h3 className="text-purple-400 text-sm font-medium">{language === 'es' ? 'Libre de Deuda' : 'Debt-Free Date'}</h3>
                  <Target className="text-purple-400" size={20} />
                </div>
                <p className="text-2xl font-black text-white mb-1">
                  {selectedReport.total_debt <= 0
                    ? (language === 'es' ? 'Sin deuda' : 'Debt-free')
                    : selectedReport.debt_payoff_projection_months
                      ? `${selectedReport.debt_payoff_projection_months} ${language === 'es' ? 'meses' : 'months'}`
                      : (language === 'es' ? 'Añade pagos mínimos' : 'Add minimum payments')}
                </p>
                <p className="text-purple-400 text-sm">
                  {selectedReport.projections?.debt_free_date
                    ? new Date(selectedReport.projections.debt_free_date).toLocaleDateString(language === 'es' ? 'es-ES' : 'en-US')
                    : '-'}
                </p>
              </div>
            </div>

            {/* Charts Grid */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
              {/* Expense by Category - Pie Chart */}
              {selectedReport.expense_by_category && Object.keys(selectedReport.expense_by_category).length > 0 && (
                <div className="bg-slate-800/50 border border-slate-700 rounded-xl p-6 backdrop-blur">
                  <h3 className="text-white font-bold text-lg mb-6">{language === 'es' ? 'Gastos por Categoría' : 'Expenses by Category'}</h3>
                  <ResponsiveContainer width="100%" height={300}>
                    <PieChart>
                      <Pie
                        data={Object.entries(selectedReport.expense_by_category).map(([rawName, value]) => { const catEs: Record<string,string> = { food:'Comida', transport:'Transporte', housing:'Vivienda', utilities:'Servicios', entertainment:'Entretenimiento', health:'Salud', shopping:'Compras', other:'Otros', salary:'Salario' }; const name = language === 'es' ? (catEs[rawName.toLowerCase()] || rawName) : rawName; return ({
                          name,
                          value: typeof value === 'number' ? value : 0
                        }) })}
                        cx="50%"
                        cy="50%"
                        innerRadius={60}
                        outerRadius={100}
                        paddingAngle={2}
                        dataKey="value"
                      >
                        {['#3B82F6', '#10B981', '#F59E0B', '#EF4444', '#8B5CF6', '#EC4899', '#14B8A6', '#F97316'].map((color, idx) => (
                          <Cell key={`cell-${idx}`} fill={color} />
                        ))}
                      </Pie>
                      <Tooltip formatter={(value) => `${selectedReport.currency} ${Number(value ?? 0).toFixed(2)}`} />
                    </PieChart>
                  </ResponsiveContainer>
                </div>
              )}

              {/* Income vs Expenses - Bar Chart */}
              <div className="bg-slate-800/50 border border-slate-700 rounded-xl p-6 backdrop-blur">
                <h3 className="text-white font-bold text-lg mb-6">{language === 'es' ? 'Ingresos vs Gastos' : 'Income vs Expenses'}</h3>
                <ResponsiveContainer width="100%" height={300}>
                  <BarChart data={[
                    {
                      name: language === 'es' ? 'Mes Actual' : 'Current Month',
                      income: selectedReport.total_income,
                      expenses: selectedReport.total_expenses
                    },
                    {
                      name: language === 'es' ? 'Mes Anterior' : 'Previous Month',
                      income: selectedReport.previous_total_income,
                      expenses: selectedReport.previous_total_expenses
                    }
                  ]}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#475569" />
                    <XAxis dataKey="name" stroke="#94A3B8" />
                    <YAxis stroke="#94A3B8" />
                    <Tooltip
                      contentStyle={{ backgroundColor: '#1E293B', border: '1px solid #475569' }}
                      formatter={(value) => `${selectedReport.currency} ${Number(value ?? 0).toFixed(2)}`}
                    />
                    <Legend />
                    <Bar dataKey="income" name={language === 'es' ? 'Ingresos' : 'Income'} fill="#10B981" radius={[8, 8, 0, 0]} />
                    <Bar dataKey="expenses" name={language === 'es' ? 'Gastos' : 'Expenses'} fill="#EF4444" radius={[8, 8, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>

              {/* Activos registrados */}
              <div className="bg-white/5 border border-white/10 rounded-xl p-6">
                <h3 className="text-white font-bold text-lg mb-2">{language === 'es' ? 'Mis activos' : 'My assets'}</h3>
                <p className="text-slate-400 text-sm mb-4">{language === 'es' ? 'Cuentas, 401k, carro… tu patrimonio neto es activos − deuda.' : 'Accounts, 401k, car… your net worth is assets − debt.'}</p>
                {assets.map(a => (
                  <div key={a.id} className="flex items-center justify-between py-2 border-b border-white/5">
                    <span className="text-slate-200">{a.name}</span>
                    <span className="flex items-center gap-3">
                      <span className="text-white font-semibold">${Number(a.amount).toLocaleString('en-US')}</span>
                      <button className="text-cyan-400 text-sm" onClick={() => { setEditingAsset(a.id); setAssetName(a.name); setAssetAmount(String(a.amount)) }}>{language === 'es' ? 'Editar' : 'Edit'}</button>
                      <button className="text-red-400 text-sm" onClick={() => deleteAsset(a.id)}>{language === 'es' ? 'Borrar' : 'Delete'}</button>
                    </span>
                  </div>
                ))}
                <div className="flex flex-wrap gap-2 mt-4">
                  <input value={assetName} onChange={e => setAssetName(e.target.value)} placeholder={language === 'es' ? 'Nombre (ej. 401k)' : 'Name (e.g. 401k)'} className="bg-slate-800 text-white rounded-lg px-3 py-2 flex-1 min-w-[140px]" />
                  <input value={assetAmount} onChange={e => setAssetAmount(e.target.value)} type="number" min="0" placeholder="$" className="bg-slate-800 text-white rounded-lg px-3 py-2 w-32" />
                  <button onClick={saveAsset} className="bg-cyan-500 text-slate-900 font-bold rounded-lg px-4 py-2">{editingAsset ? (language === 'es' ? 'Guardar' : 'Save') : (language === 'es' ? 'Añadir' : 'Add')}</button>
                </div>
              </div>

              {/* Net Worth Trend - Area Chart */}
              <div className="bg-slate-800/50 border border-slate-700 rounded-xl p-6 backdrop-blur lg:col-span-2">
                <h3 className="text-white font-bold text-lg mb-6">{language === 'es' ? 'Tendencia del Patrimonio' : 'Net Worth Trend'}</h3>
                <ResponsiveContainer width="100%" height={300}>
                  <AreaChart data={[
                    { month: language === 'es' ? 'Hoy' : 'Today', value: assets.length > 0 ? totalAssets - selectedReport.total_debt : -selectedReport.total_debt }
                  ]}>
                    <defs>
                      <linearGradient id="colorValue" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#3B82F6" stopOpacity={0.8} />
                        <stop offset="95%" stopColor="#3B82F6" stopOpacity={0} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" stroke="#475569" />
                    <XAxis dataKey="month" stroke="#94A3B8" />
                    <YAxis stroke="#94A3B8" />
                    <Tooltip
                      contentStyle={{ backgroundColor: '#1E293B', border: '1px solid #475569' }}
                      formatter={(value) => `${selectedReport.currency} ${Number(value ?? 0).toFixed(2)}`}
                    />
                    <Area type="monotone" dataKey="value" stroke="#3B82F6" fillOpacity={1} fill="url(#colorValue)" />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            </div>

            {/* AI Insights */}
            {selectedReport.ai_insights && (
              <div className="space-y-4">
                {/* Summary */}
                <div className="bg-cyan-400/10 border border-blue-500/20 rounded-xl p-6 backdrop-blur">
                  <h3 className="text-blue-400 font-bold text-lg mb-3">{language === 'es' ? '🤖 Análisis IA' : '🤖 AI Analysis'}</h3>
                  <p className="text-slate-200 leading-relaxed">{selectedReport.ai_insights.summary}</p>
                </div>

                {/* Key Points */}
                {selectedReport.ai_insights.key_points && selectedReport.ai_insights.key_points.length > 0 && (
                  <div className="bg-slate-800/50 border border-slate-700 rounded-xl p-6 backdrop-blur">
                    <h4 className="text-white font-bold mb-4">{language === 'es' ? 'Puntos Clave' : 'Key Points'}</h4>
                    <ul className="space-y-2">
                      {selectedReport.ai_insights.key_points.map((point, idx) => (
                        <li key={idx} className="flex gap-3 text-slate-300">
                          <span className="text-cyan-400 font-bold">•</span>
                          <span>{point}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                {/* Recommendations */}
                {selectedReport.ai_insights.recommendations && selectedReport.ai_insights.recommendations.length > 0 && (
                  <div className="bg-emerald-500/10 border border-emerald-500/20 rounded-xl p-6 backdrop-blur">
                    <h4 className="text-emerald-400 font-bold mb-4">{language === 'es' ? 'Recomendaciones' : 'Recommendations'}</h4>
                    <ul className="space-y-2">
                      {selectedReport.ai_insights.recommendations.map((rec, idx) => (
                        <li key={idx} className="flex gap-3 text-slate-300">
                          <span className="text-emerald-400 font-bold">✓</span>
                          <span>{rec}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* Empty State */}
        {reports.length === 0 && !loading && (
          <div className="text-center py-16">
            <div className="inline-block p-4 bg-slate-700/50 rounded-full mb-4">
              <TrendingUp className="text-slate-400" size={32} />
            </div>
            <h3 className="text-white font-bold text-xl mb-2">
              {language === 'es' ? 'Sin reportes aún' : 'No reports yet'}
            </h3>
            <p className="text-slate-400 mb-6">
              {language === 'es' 
                ? 'Genera tu primer reporte para ver análisis detallados'
                : 'Generate your first report to see detailed analysis'}
            </p>
            <button
              onClick={generateNewReport}
              disabled={generatingReport}
              className="px-6 py-3 bg-gradient-to-r from-blue-500 to-cyan-500 text-white font-semibold rounded-lg hover:from-blue-600 hover:to-cyan-600 transition-all"
            >
              {language === 'es' ? 'Generar Primer Reporte' : 'Generate First Report'}
            </button>
          </div>
        )}
      </div>
    </div>
  )
}
