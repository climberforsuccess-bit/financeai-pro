// Port de repo-v2/lib/debt-strategies.ts (matemática verificada con las
// deudas reales de Orledis: avalancha 14 meses/$1,406.54 de interés vs
// bola de nieve 14 meses/$1,842.04 con $1,000/mes).
// No se reescribió la matemática: solo se adaptó el tipo de entrada al
// shape de deuda que usa esta app Vite (id, name, current_balance,
// interest_rate, minimum_payment).

export interface SimulatableDebt {
  id: string
  name: string
  current_balance: number
  interest_rate: number
  minimum_payment?: number
}

export interface PayoffPlan {
  debts: DebtWithPlan[]
  totalMonths: number
  totalInterestPaid: number
}

export interface DebtWithPlan extends SimulatableDebt {
  payoffMonth: number
  totalInterestOnDebt: number
  monthlyPayment: number
}

export interface StrategyComparison {
  avalanche: PayoffPlan & { strategy: string }
  snowball: PayoffPlan & { strategy: string }
  consolidation: PayoffPlan & { strategy: string }
  hybrid: PayoffPlan & { strategy: string }
  all: Array<PayoffPlan & { strategy: string }>
  best: PayoffPlan & { strategy: string }
}

// Tope de seguridad: garantiza que la simulación siempre termina,
// incluso si el presupuesto mensual no cubre los intereses.
const MAX_MONTHS = 600

interface SimDebt {
  debt: SimulatableDebt
  balance: number
  rate: number
  min: number
  payoffMonth: number
  interestPaid: number
}

// Simulación mes a mes, modelo adaptado de Smart Card Saver:
// 1) se acumula el interés mensual de cada deuda viva,
// 2) se pagan los mínimos de todas,
// 3) el resto del presupuesto va a la deuda objetivo según la estrategia.
// `sortTarget` define el orden de pago: la primera deuda viva en ese
// orden es el objetivo del extra. Devuelve las deudas en ese orden,
// con el mes en que cada una se liquida (0 si no se liquida en el tope).
export interface SimulateOptions {
  // Destino del mínimo liberado: lo decide la persona, no la app.
  // true = al morir una deuda su mínimo ataca la siguiente.
  // false = cada deuda muere con su mínimo; el dinero liberado no
  // se suma a ninguna otra deuda (va a una meta o aún sin decidir).
  // Solo el extra por encima de los mínimos originales sigue
  // atacando la deuda objetivo.
  recycleFreedMinimums?: boolean
}

function simulate(
  debts: SimulatableDebt[],
  monthlyPayment: number,
  sortTarget: (a: SimDebt, b: SimDebt) => number,
  options?: SimulateOptions
): PayoffPlan {
  const recycle = options?.recycleFreedMinimums !== false
  const originalMinimums = debts
    .filter((d) => d.current_balance > 0)
    .reduce((sum, d) => sum + (d.minimum_payment || 0), 0)
  const fixedExtra = Math.max(0, monthlyPayment - originalMinimums)
  const sim: SimDebt[] = debts
    .filter((d) => d.current_balance > 0)
    .map((d) => ({
      debt: d,
      balance: d.current_balance,
      rate: d.interest_rate || 0,
      min: d.minimum_payment || 0,
      payoffMonth: 0,
      interestPaid: 0,
    }))

  if (sim.length === 0) {
    return { debts: [], totalMonths: 0, totalInterestPaid: 0 }
  }

  const ordered = [...sim].sort(sortTarget)

  let totalInterestPaid = 0
  let month = 0

  while (sim.some((d) => d.balance > 0.01) && month < MAX_MONTHS) {
    month++

    // 1. Interés mensual de cada deuda viva
    for (const d of sim) {
      if (d.balance > 0.01) {
        const interest = (d.balance * d.rate) / 100 / 12
        d.balance += interest
        d.interestPaid += interest
        totalInterestPaid += interest
      }
    }

    // 2. Mínimos primero
    let remaining = monthlyPayment
    for (const d of sim) {
      if (d.balance <= 0.01 || remaining <= 0) continue
      const pay = Math.min(d.min, d.balance, remaining)
      d.balance -= pay
      remaining -= pay
    }

    // 3. El extra va a la deuda objetivo. Sin reciclar, el extra es
    // solo lo que la persona paga por encima de sus mínimos
    // originales: el mínimo de una deuda muerta no se suma.
    if (!recycle) remaining = Math.min(remaining, fixedExtra)
    const target = ordered.find((d) => d.balance > 0.01)
    if (target && remaining > 0) {
      const pay = Math.min(remaining, target.balance)
      target.balance -= pay
      remaining -= pay
    }

    // 4. Registrar liquidaciones
    for (const d of sim) {
      if (d.balance <= 0.01 && d.payoffMonth === 0) {
        d.payoffMonth = month
        d.balance = 0
      }
    }
  }

  const debtsWithPlan: DebtWithPlan[] = ordered.map((d) => ({
    ...d.debt,
    payoffMonth: d.payoffMonth,
    totalInterestOnDebt: d.interestPaid,
    monthlyPayment: d.min,
  }))

  return {
    debts: debtsWithPlan,
    totalMonths: month,
    totalInterestPaid,
  }
}

export function calculateAvalancheStrategy(
  debts: SimulatableDebt[],
  monthlyPayment: number,
  options?: SimulateOptions
): PayoffPlan {
  // Mayor tasa de interés primero
  return simulate(debts, monthlyPayment, (a, b) => b.rate - a.rate, options)
}

export function calculateSnowballStrategy(
  debts: SimulatableDebt[],
  monthlyPayment: number,
  options?: SimulateOptions
): PayoffPlan {
  // Menor saldo primero
  return simulate(debts, monthlyPayment, (a, b) => a.balance - b.balance, options)
}

export function calculateConsolidationStrategy(
  debts: SimulatableDebt[],
  monthlyPayment: number,
  // Sin efecto: es una sola deuda consolidada, no hay mínimo que reciclar.
  _options?: SimulateOptions
): PayoffPlan {
  const totalBalance = debts.reduce((sum, d) => sum + d.current_balance, 0)
  const avgInterestRate = totalBalance > 0
    ? debts.reduce((sum, d) => sum + (d.interest_rate || 0) * d.current_balance, 0) / totalBalance
    : 0

  const debtsWithPlan: DebtWithPlan[] = debts.map((debt) => ({
    ...debt,
    payoffMonth: 0,
    totalInterestOnDebt: 0,
    monthlyPayment: monthlyPayment,
  }))

  let balance = totalBalance
  let interestPaid = 0
  let month = 0
  const monthlyRate = avgInterestRate / 100 / 12

  while (balance > 0 && month < MAX_MONTHS) {
    month++
    const interest = balance * monthlyRate
    interestPaid += interest
    balance = Math.max(0, balance + interest - monthlyPayment)
  }

  for (const debt of debtsWithPlan) {
    debt.payoffMonth = month
    debt.totalInterestOnDebt = (interestPaid * debt.current_balance) / totalBalance
  }

  return {
    debts: debtsWithPlan,
    totalMonths: month,
    totalInterestPaid: interestPaid,
  }
}

export function calculateHybridStrategy(
  debts: SimulatableDebt[],
  monthlyPayment: number,
  options?: SimulateOptions
): PayoffPlan {
  // Deudas con tasa alta (>15%) primero por tasa, el resto por saldo
  return simulate(debts, monthlyPayment, (a, b) => {
    const aHigh = a.rate > 15 ? 0 : 1
    const bHigh = b.rate > 15 ? 0 : 1
    if (aHigh !== bHigh) return aHigh - bHigh
    if (aHigh === 0) return b.rate - a.rate
    return a.balance - b.balance
  }, options)
}

export function compareStrategies(
  debts: SimulatableDebt[],
  monthlyPayment: number
): StrategyComparison {
  const avalanche = calculateAvalancheStrategy(debts, monthlyPayment)
  const snowball = calculateSnowballStrategy(debts, monthlyPayment)
  const consolidation = calculateConsolidationStrategy(debts, monthlyPayment)
  const hybrid = calculateHybridStrategy(debts, monthlyPayment)

  const strategies = [
    { ...avalanche, strategy: 'avalanche' },
    { ...snowball, strategy: 'snowball' },
    { ...consolidation, strategy: 'consolidation' },
    { ...hybrid, strategy: 'hybrid' },
  ]

  const best = strategies.reduce((prev, curr) =>
    curr.totalInterestPaid < prev.totalInterestPaid ? curr : prev
  )

  return {
    avalanche: { ...avalanche, strategy: 'avalanche' },
    snowball: { ...snowball, strategy: 'snowball' },
    consolidation: { ...consolidation, strategy: 'consolidation' },
    hybrid: { ...hybrid, strategy: 'hybrid' },
    all: strategies,
    best,
  }
}
