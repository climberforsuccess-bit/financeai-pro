import { getSupabase } from '../utils/supabase.js'

// Zona horaria por cliente (14-dic-2026): profiles.timezone, escogida
// por el cliente en Configuración. Sin columna o sin valor:
// America/New_York (comportamiento histórico), sin romper a nadie.
export const DEFAULT_TIMEZONE = 'America/New_York'

export function isValidTimezone(tz: unknown): tz is string {
  if (typeof tz !== 'string' || !tz) return false
  try {
    Intl.DateTimeFormat('en-US', { timeZone: tz })
    return true
  } catch {
    return false
  }
}

export async function getUserTimezone(profileId: string): Promise<string> {
  try {
    const { data, error } = await getSupabase()
      .from('profiles')
      .select('timezone')
      .eq('id', profileId)
      .maybeSingle()
    if (!error && isValidTimezone(data?.timezone)) return data.timezone
  } catch { /* columna ausente: defecto */ }
  return DEFAULT_TIMEZONE
}

// Mapa profile_id -> zona para crons que procesan muchos usuarios.
export async function getUserTimezones(profileIds: string[]): Promise<Map<string, string>> {
  const map = new Map<string, string>()
  if (!profileIds.length) return map
  try {
    const { data, error } = await getSupabase()
      .from('profiles')
      .select('id, timezone')
      .in('id', Array.from(new Set(profileIds)))
    if (!error) {
      for (const row of data || []) {
        if (isValidTimezone(row.timezone)) map.set(row.id, row.timezone)
      }
    }
  } catch { /* defecto para todos */ }
  return map
}

// Fecha YYYY-MM-DD de un instante en la zona dada.
export function dateKeyInTimezone(date = new Date(), tz = DEFAULT_TIMEZONE): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: isValidTimezone(tz) ? tz : DEFAULT_TIMEZONE,
    year: 'numeric', month: '2-digit', day: '2-digit',
  }).format(date)
}

// «Hoy» en la zona como fecha UTC-medianoche para comparar días.
export function todayInTimezone(tz = DEFAULT_TIMEZONE, now = new Date()): Date {
  const [y, m, d] = dateKeyInTimezone(now, tz).split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, d))
}
