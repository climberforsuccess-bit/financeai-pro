// Vencimientos de tarjetas: día fijo del mes, meses cortos incluidos
// (día 31 en febrero = 28/29). Si el vencimiento de este ciclo pasó hace
// ≤10 días se muestra como vencido; después ya cuenta el próximo ciclo.
export interface DueInfo {
  date: Date
  daysLeft: number // negativo = venció hace esos días
  overdue: boolean
}

function clampedDate(year: number, month: number, day: number): Date {
  const last = new Date(year, month + 1, 0).getDate()
  return new Date(year, month, Math.min(day, last))
}

export function cardDueInfo(dueDay: number, today = new Date()): DueInfo {
  const t = new Date(today.getFullYear(), today.getMonth(), today.getDate())
  const thisMonth = clampedDate(t.getFullYear(), t.getMonth(), dueDay)
  const diff = Math.round((thisMonth.getTime() - t.getTime()) / 86400000)
  if (diff >= 0) return { date: thisMonth, daysLeft: diff, overdue: false }
  if (diff >= -10) return { date: thisMonth, daysLeft: diff, overdue: true }
  const next = clampedDate(t.getFullYear(), t.getMonth() + 1, dueDay)
  return { date: next, daysLeft: Math.round((next.getTime() - t.getTime()) / 86400000), overdue: false }
}

export function upcomingDues<T extends { balance: number; due_day?: number | null; card_type?: string }>(
  cards: T[],
  today = new Date(),
): { card: T; due: DueInfo }[] {
  return cards
    .filter((c) => (c.card_type || 'credit') === 'credit' && Number(c.balance) > 0 && c.due_day)
    .map((card) => ({ card, due: cardDueInfo(Number(card.due_day), today) }))
    .sort((a, b) => a.due.daysLeft - b.due.daysLeft)
}
