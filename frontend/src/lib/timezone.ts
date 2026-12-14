// Zona horaria por cliente (14-dic-2026): el cliente escoge su zona
// según su ciudad en Configuración; se guarda en profiles.timezone.
// Sin zona guardada se usa America/New_York (comportamiento histórico),
// y Configuración propone la detectada del dispositivo.
export const DEFAULT_TIMEZONE = 'America/New_York'
export const TIMEZONE_STORAGE_KEY = 'financeai-timezone'

export function isValidTimezone(tz: unknown): tz is string {
  if (typeof tz !== 'string' || !tz) return false
  try {
    Intl.DateTimeFormat('en-US', { timeZone: tz })
    return true
  } catch {
    return false
  }
}

export function detectTimezone(): string {
  try {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone
    return isValidTimezone(tz) ? tz : DEFAULT_TIMEZONE
  } catch {
    return DEFAULT_TIMEZONE
  }
}

// Zona efectiva: perfil (persistido por authStore) > elección local >
// America/New_York. Lectura síncrona para que cardDue y demás cálculos
// de «hoy» la usen sin esperar red.
export function getEffectiveTimezone(): string {
  try {
    const raw = localStorage.getItem('auth-store')
    if (raw) {
      const tz = JSON.parse(raw)?.state?.user?.timezone
      if (isValidTimezone(tz)) return tz
    }
    const local = localStorage.getItem(TIMEZONE_STORAGE_KEY)
    if (isValidTimezone(local)) return local
  } catch { /* sin localStorage: defecto */ }
  return DEFAULT_TIMEZONE
}

export function setLocalTimezone(tz: string) {
  try { localStorage.setItem(TIMEZONE_STORAGE_KEY, tz) } catch { /* noop */ }
}

// Fecha YYYY-MM-DD de un instante en la zona dada.
export function dateKeyInTimezone(date = new Date(), tz = getEffectiveTimezone()): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: isValidTimezone(tz) ? tz : DEFAULT_TIMEZONE,
    year: 'numeric', month: '2-digit', day: '2-digit',
  }).format(date)
}

// «Hoy» en la zona del cliente, como Date a medianoche local con ese
// año/mes/día: compatible con los cálculos de días existentes.
export function todayInTimezone(tz = getEffectiveTimezone()): Date {
  const [y, m, d] = dateKeyInTimezone(new Date(), tz).split('-').map(Number)
  return new Date(y, m - 1, d)
}

export function monthKeyInTimezone(date = new Date(), tz = getEffectiveTimezone()): string {
  return dateKeyInTimezone(date, tz).slice(0, 7)
}

export function formatInTimezone(
  date: Date, locale: string, options: Intl.DateTimeFormatOptions = {},
  tz = getEffectiveTimezone(),
): string {
  return date.toLocaleDateString(locale, {
    ...options, timeZone: isValidTimezone(tz) ? tz : DEFAULT_TIMEZONE,
  })
}

// Lista común para el selector; si el navegador soporta
// Intl.supportedValuesOf se ofrece el catálogo completo.
export const COMMON_TIMEZONES = [
  'America/New_York', 'America/Chicago', 'America/Denver', 'America/Phoenix',
  'America/Los_Angeles', 'America/Anchorage', 'Pacific/Honolulu',
  'America/Puerto_Rico', 'America/Santo_Domingo', 'America/Havana',
  'America/Mexico_City', 'America/Monterrey', 'America/Tijuana',
  'America/Bogota', 'America/Lima', 'America/Santiago', 'America/Argentina/Buenos_Aires',
  'America/Caracas', 'America/Guatemala', 'America/Panama', 'America/La_Paz',
  'America/Asuncion', 'America/Montevideo', 'America/Sao_Paulo',
  'Europe/Madrid', 'Europe/London', 'Europe/Paris', 'UTC',
]

export function allTimezones(): string[] {
  try {
    const supported = (Intl as any).supportedValuesOf?.('timeZone') as string[] | undefined
    if (supported?.length) {
      return Array.from(new Set([...COMMON_TIMEZONES, ...supported])).sort()
    }
  } catch { /* lista común */ }
  return COMMON_TIMEZONES
}
