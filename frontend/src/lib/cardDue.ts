// Vencimientos de tarjetas: día fijo del mes, meses cortos incluidos
// (día 31 en febrero = 28/29). Si el vencimiento de este ciclo pasó hace
// ≤10 días se muestra como vencido; después ya cuenta el próximo ciclo.
//
// Día de corte: la gente conoce su vencimiento, no el corte. Si no hay
// statement_day guardado, el corte se estima como vencimiento − 21 días
// (mínimo legal en EE.UU. entre corte y vencimiento), calculado sobre
// fechas reales. El estimado NO se guarda en la base: se deriva al
// mostrar, marcado como estimado. Si el usuario escribe el corte real,
// deja de ser estimado.
import { todayInTimezone } from './timezone'

export interface DueInfo {
  date: Date
  daysLeft: number // negativo = venció hace esos días
  overdue: boolean
}

export interface StatementInfo {
  date: Date
  daysLeft: number
  estimated: boolean
}

function clampedDate(year: number, month: number, day: number): Date {
  const last = new Date(year, month + 1, 0).getDate()
  return new Date(year, month, Math.min(day, last))
}

function startOfDay(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate())
}

function daysBetween(from: Date, to: Date): number {
  return Math.round((startOfDay(to).getTime() - startOfDay(from).getTime()) / 86400000)
}

export function cardDueInfo(dueDay: number, today = todayInTimezone()): DueInfo {
  const t = startOfDay(today)
  const thisMonth = clampedDate(t.getFullYear(), t.getMonth(), dueDay)
  const diff = daysBetween(t, thisMonth)
  if (diff >= 0) return { date: thisMonth, daysLeft: diff, overdue: false }
  if (diff >= -10) return { date: thisMonth, daysLeft: diff, overdue: true }
  const next = clampedDate(t.getFullYear(), t.getMonth() + 1, dueDay)
  return { date: next, daysLeft: daysBetween(t, next), overdue: false }
}

// Próximo corte a partir de hoy. Con statement_day guardado es la próxima
// ocurrencia de ese día (meses cortos incluidos). Sin él, se estima desde
// el vencimiento: se revisan los vencimientos de este mes y los dos
// siguientes y se toma el primer corte (vencimiento − 21 días) que aún
// no pasó, para manejar cambio de mes/año y febrero.
export function cardStatementInfo(
  card: { due_day?: number | null; statement_day?: number | null },
  today = todayInTimezone(),
): StatementInfo | null {
  const t = startOfDay(today)
  if (card.statement_day) {
    const day = Number(card.statement_day)
    for (let offset = 0; offset <= 1; offset++) {
      const date = clampedDate(t.getFullYear(), t.getMonth() + offset, day)
      const daysLeft = daysBetween(t, date)
      if (daysLeft >= 0) return { date, daysLeft, estimated: false }
    }
    return null
  }
  if (!card.due_day) return null
  const dueDay = Number(card.due_day)
  for (let offset = 0; offset <= 2; offset++) {
    const due = clampedDate(t.getFullYear(), t.getMonth() + offset, dueDay)
    const date = new Date(due.getFullYear(), due.getMonth(), due.getDate() - 21)
    const daysLeft = daysBetween(t, date)
    if (daysLeft >= 0) return { date, daysLeft, estimated: true }
  }
  return null
}

export function upcomingDues<T extends { balance: number; due_day?: number | null; statement_day?: number | null; card_type?: string }>(
  cards: T[],
  today = todayInTimezone(),
): { card: T; due: DueInfo; statement: StatementInfo | null }[] {
  return cards
    .filter((c) => (c.card_type || 'credit') === 'credit' && Number(c.balance) > 0 && c.due_day)
    .map((card) => ({
      card,
      due: cardDueInfo(Number(card.due_day), today),
      statement: cardStatementInfo(card, today),
    }))
    .sort((a, b) => a.due.daysLeft - b.due.daysLeft)
}
