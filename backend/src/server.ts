import express from 'express'
import cors from 'cors'
import dotenv from 'dotenv'
import dashboardRoutes from './routes/dashboard.js'
import debtRoutes from './routes/debt.js'
import transactionRoutes from './routes/transaction.js'
import cardsRoutes from './routes/cards.js'
import reportsRoutes from './routes/reports.js'
import aiRoutes from './routes/aiRoutes.js'
import subscriptionsRoutes from './routes/subscriptions.js'
import welcomeRoutes from './routes/welcome.js'
import assetsRoutes from './routes/assets.js'
import budgetsRoutes from './routes/budgets.js'
import cronRoutes from './routes/cron.js'
import adminRoutes from './routes/admin.js'
import promoRoutes from './routes/promo.js'
import accountRoutes from './routes/account.js'
import billingRoutes, { checkoutHandler, portalHandler, webhookHandler } from './routes/billing.js'
import clientErrorsRoutes from './routes/clientErrors.js'
import leadMagnetRoutes from './routes/leadMagnet.js'
import { authMiddleware } from './middleware/auth.js'
import { initializeSupabase } from './utils/supabase.js'

dotenv.config()

const app = express()
const PORT = process.env.PORT || 3001

const corsOptions = {
  origin: [
    'http://localhost:3000',
    'http://localhost:3001',
    'http://localhost:5173',
    ...(process.env.FRONTEND_URL ? [process.env.FRONTEND_URL] : []),
    /\.vercel\.app$/,
    'https://climberforsuccess.online',
    'https://www.climberforsuccess.online',
  ],
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'DELETE', 'PATCH', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization']
}

app.use(cors(corsOptions))
// El escáner trae su propio límite (8mb) en su ruta; el global lo saltaría con 413.
// El webhook de Stripe necesita el cuerpo crudo para verificar la firma.
app.use((req, res, next) =>
  req.path === '/api/ai/scan-receipt' || req.path === '/api/billing/webhook'
    ? next()
    : express.json()(req, res, next)
)

;(async () => {
  try {
    await initializeSupabase()

    app.use('/api/dashboard', authMiddleware, dashboardRoutes)
    app.use('/api/debts', authMiddleware, debtRoutes)
    app.use('/api/debt', authMiddleware, debtRoutes)
    app.use('/api/transactions', authMiddleware, transactionRoutes)
    app.use('/api/transaction', authMiddleware, transactionRoutes)
    app.use('/api/cards', authMiddleware, cardsRoutes)
    app.use('/api/reports', authMiddleware, reportsRoutes)
    app.use('/api/ai', authMiddleware, aiRoutes)
    app.use('/api/subscriptions', authMiddleware, subscriptionsRoutes)
    app.use('/api/welcome', authMiddleware, welcomeRoutes)
    app.use('/api/assets', authMiddleware, assetsRoutes)
    app.use('/api/budgets', authMiddleware, budgetsRoutes)
    app.use('/api/cron', cronRoutes)
    app.use('/api/admin', authMiddleware, adminRoutes)
    app.use('/api/promo', authMiddleware, promoRoutes)
    app.use('/api/account', authMiddleware, accountRoutes)
    // Billing: founders-count público, checkout/portal autenticados,
    // webhook con firma Stripe (sin auth de usuario).
    // Errores del frontend: público con rate-limit (puede fallar antes del login).
    app.use('/api/client-errors', clientErrorsRoutes)
    // Lead magnet de deuda: captura pública opcional en la landing.
    app.use('/api/lead-magnet', leadMagnetRoutes)
    app.use('/api/billing', billingRoutes)
    app.post('/api/billing/checkout', authMiddleware, checkoutHandler)
    app.post('/api/billing/portal', authMiddleware, portalHandler)
    app.post('/api/billing/webhook', express.raw({ type: 'application/json' }), webhookHandler)

    app.get('/health', (req, res) => {
      res.json({ status: 'OK' })
    })

    if (!process.env.VERCEL) {
      app.listen(PORT, () => {
        console.log(`🚀 Backend running at http://localhost:${PORT}`)
      })
    }
  } catch (error) {
    console.error('❌ Failed to start server:', error)
    process.exit(1)
  }
})()

export default app

// FinanceAI Pro API en linea v2
