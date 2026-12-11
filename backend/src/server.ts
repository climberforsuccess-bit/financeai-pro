import express from 'express'
import cors from 'cors'
import dotenv from 'dotenv'
import dashboardRoutes from './routes/dashboard.js'
import debtRoutes from './routes/debt.js'
import transactionRoutes from './routes/transaction.js'
import cardsRoutes from './routes/cards.js'
import reportsRoutes from './routes/reports.js'
import aiRoutes from './routes/aiRoutes.js'
import { authMiddleware } from './middleware/auth.js'
import { initializeSupabase } from './utils/supabase.js'

dotenv.config()

const app = express()
const PORT = process.env.PORT || 3001

const corsOptions = {
  origin: ['http://localhost:3000', 'http://localhost:3001'],
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'DELETE', 'PATCH', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization']
}

app.use(cors(corsOptions))
app.use(express.json())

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

    app.get('/health', (req, res) => {
      res.json({ status: 'OK' })
    })

    app.listen(PORT, () => {
      console.log(`🚀 Backend running at http://localhost:${PORT}`)
    })
  } catch (error) {
    console.error('❌ Failed to start server:', error)
    process.exit(1)
  }
})()
