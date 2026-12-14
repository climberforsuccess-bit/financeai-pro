// Metas sugeridas y recordatorio de aporte (14-dic-2026).
// Principio de Orledis: la app sugiere y pregunta, no asume; nada se
// crea sin el sí de la persona. Sugerencias descartadas y recordatorios
// se guardan en el dispositivo (localStorage), igual que la elección
// del mínimo liberado. No hay campos en profiles/goals para esto; si
// algún día se quiere sincronizar entre dispositivos, serían columnas
// nuevas — hoy local basta y se documenta en la UI.
import { useEffect, useState } from 'react'

const DISMISSED_KEY = 'financeai-dismissed-goal-suggestions'
const REMINDERS_KEY = 'financeai-goal-contribution-reminders'
const EVENT = 'financeai-goal-reminders-changed'

export interface ContributionReminder {
  amount: number
  day: number // día del mes escogido por la persona (1-31)
  lastContribMonth: string | null // 'YYYY-MM' del último aporte registrado aquí
}

function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key)
    return raw ? (JSON.parse(raw) as T) : fallback
  } catch { return fallback }
}
function writeJson(key: string, value: unknown) {
  try { localStorage.setItem(key, JSON.stringify(value)) } catch { /* noop */ }
  try { window.dispatchEvent(new CustomEvent(EVENT)) } catch { /* noop */ }
}

export function getDismissedSuggestions(): string[] {
  const v = readJson<unknown>(DISMISSED_KEY, [])
  return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []
}
export function dismissSuggestion(key: string) {
  writeJson(DISMISSED_KEY, [...new Set([...getDismissedSuggestions(), key])])
}

export function getReminders(): Record<string, ContributionReminder> {
  const v = readJson<Record<string, ContributionReminder>>(REMINDERS_KEY, {})
  return v && typeof v === 'object' ? v : {}
}
export function setReminder(goalId: string, reminder: ContributionReminder | null) {
  const all = getReminders()
  if (reminder) all[goalId] = reminder
  else delete all[goalId]
  writeJson(REMINDERS_KEY, all)
}
export function markContributed(goalId: string) {
  const all = getReminders()
  if (!all[goalId]) return
  const now = new Date()
  all[goalId] = { ...all[goalId], lastContribMonth: monthKey(now) }
  writeJson(REMINDERS_KEY, all)
}

export function monthKey(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
}

// ¿Toca recordar hoy? Solo si la persona fijó monto y día, ya llegó
// ese día este mes (con clamp a meses cortos) y no aportó este mes.
export function reminderDue(r: ContributionReminder, today = new Date()): boolean {
  if (!(r.amount > 0) || !(r.day >= 1)) return false
  if (r.lastContribMonth === monthKey(today)) return false
  const lastDay = new Date(today.getFullYear(), today.getMonth() + 1, 0).getDate()
  return today.getDate() >= Math.min(r.day, lastDay)
}

export function useGoalReminders(): Record<string, ContributionReminder> {
  const [reminders, setReminders] = useState<Record<string, ContributionReminder>>(() => getReminders())
  useEffect(() => {
    const onChange = () => setReminders(getReminders())
    window.addEventListener(EVENT, onChange)
    window.addEventListener('storage', onChange)
    return () => {
      window.removeEventListener(EVENT, onChange)
      window.removeEventListener('storage', onChange)
    }
  }, [])
  return reminders
}

export function useDismissedSuggestions(): string[] {
  const [dismissed, setDismissed] = useState<string[]>(() => getDismissedSuggestions())
  useEffect(() => {
    const onChange = () => setDismissed(getDismissedSuggestions())
    window.addEventListener(EVENT, onChange)
    window.addEventListener('storage', onChange)
    return () => {
      window.removeEventListener(EVENT, onChange)
      window.removeEventListener('storage', onChange)
    }
  }, [])
  return dismissed
}
