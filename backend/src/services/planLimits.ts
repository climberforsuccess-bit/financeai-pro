import { getSupabase } from '../utils/supabase.js'
import { dateKeyInTimezone, getUserTimezone } from './timezone.js'

// Delimitación Gratis vs Pro acordada el 13-dic-2026
// (goals/finance-app-audit/files/planes-gratis-pro-2026-12-13.md).
// Lo que gasta modelo se limita en Gratis porque cada llamada la paga
// Orledis; en Pro se libera. El conteo vive en Supabase (tabla ai_usage),
// no en memoria: en Vercel serverless un contador en memoria se reinicia
// con cada instancia fría y el tope no sería real.
export type Plan = 'free' | 'pro'
export type AiKind = 'scan' | 'insights'

export const PLAN_LIMITS: Record<Plan, Record<AiKind, number>> = {
  free: { scan: 2, insights: 1 },
  pro: { scan: 10, insights: 10 },
}

// Tope mensual adicional (mes calendario en la zona del cliente): solo Gratis
// escáner, 20/mes. El que se alcance primero bloquea. Pro sin tope mensual.
export const PLAN_MONTHLY_LIMITS: Record<Plan, Partial<Record<AiKind, number>>> = {
  free: { scan: 20 },
  pro: {},
}

export interface QuotaResult {
  allowed: boolean
  plan: Plan
  limit: number
  remaining: number | null
  blockedBy?: 'daily' | 'monthly'
  monthlyLimit?: number
  monthlyRemaining?: number | null
}

// Día de uso en la zona del cliente (profiles.timezone; sin ella,
// America/New_York): el tope se renueva a su medianoche. El RPC
// consume_ai_usage recibe el día ya calculado, sin cambios en SQL.
function usageDay(tz: string): string {
  return dateKeyInTimezone(new Date(), tz)
}

function usageMonthStart(tz: string): string {
  return usageDay(tz).slice(0, 8) + '01'
}

export async function getPlan(profileId: string): Promise<Plan> {
  try {
    const supabase = getSupabase()
    const { data, error } = await supabase
      .from('user_plans')
      .select('plan, plan_expires_at')
      .eq('profile_id', profileId)
      .maybeSingle()
    if (error || !data) return 'free'
    if (data.plan !== 'pro') return 'free'
    if (data.plan_expires_at && new Date(data.plan_expires_at).getTime() <= Date.now()) {
      return 'free'
    }
    return 'pro'
  } catch {
    return 'free'
  }
}

// Respaldo solo si la migración aún no se aplicó: mismo límite del plan,
// en memoria. Nunca deja el tope viejo (10 escaneos / 5 insights).
const fallbackUsage = new Map<string, number>()
function consumeFallback(
  profileId: string,
  kind: AiKind,
  limit: number,
  tz: string,
  monthlyLimit?: number,
): { remaining: number; monthlyRemaining: number | null } | { blockedBy: 'daily' | 'monthly' } {
  const dayKey = `${profileId}:${kind}:${usageDay(tz)}`
  const monthKey = `${profileId}:${kind}:m:${usageDay(tz).slice(0, 7)}`
  const dayCount = fallbackUsage.get(dayKey) || 0
  const monthCount = fallbackUsage.get(monthKey) || 0
  if (monthlyLimit !== undefined && monthCount >= monthlyLimit) return { blockedBy: 'monthly' }
  if (dayCount >= limit) return { blockedBy: 'daily' }
  fallbackUsage.set(dayKey, dayCount + 1)
  fallbackUsage.set(monthKey, monthCount + 1)
  return {
    remaining: limit - dayCount - 1,
    monthlyRemaining: monthlyLimit !== undefined ? monthlyLimit - monthCount - 1 : null,
  }
}

export async function consumeAiQuota(profileId: string, kind: AiKind): Promise<QuotaResult> {
  const plan = await getPlan(profileId)
  const tz = await getUserTimezone(profileId)
  const limit = PLAN_LIMITS[plan][kind]
  const monthlyLimit = PLAN_MONTHLY_LIMITS[plan][kind]

  try {
    const supabase = getSupabase()
    const { data, error } = await supabase.rpc('consume_ai_usage', {
      p_profile_id: profileId,
      p_kind: kind,
      p_limit: limit,
      p_usage_day: usageDay(tz),
      p_monthly_limit: monthlyLimit ?? null,
      p_month_start: usageMonthStart(tz),
    })
    if (error) throw error
    // Devuelve el conteo diario nuevo, -1 tope diario, -2 tope mensual.
    const count = Number(data)
    if (count === -2) {
      return { allowed: false, plan, limit, remaining: 0, blockedBy: 'monthly', monthlyLimit, monthlyRemaining: 0 }
    }
    if (!Number.isFinite(count) || count < 0) {
      return { allowed: false, plan, limit, remaining: 0, blockedBy: 'daily', monthlyLimit }
    }
    return { allowed: true, plan, limit, remaining: Math.max(0, limit - count), monthlyLimit }
  } catch (error) {
    console.warn('consume_ai_usage no disponible, usando respaldo en memoria:', error)
    const result = consumeFallback(profileId, kind, limit, tz, monthlyLimit)
    if ('blockedBy' in result) {
      return { allowed: false, plan, limit, remaining: 0, blockedBy: result.blockedBy, monthlyLimit, monthlyRemaining: result.blockedBy === 'monthly' ? 0 : undefined }
    }
    return { allowed: true, plan, limit, remaining: result.remaining, monthlyLimit, monthlyRemaining: result.monthlyRemaining }
  }
}
