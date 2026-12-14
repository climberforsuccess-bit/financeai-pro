import { useEffect, useState } from 'react'
import { supabase } from './supabase'

// Plan del usuario desde user_plans (RLS: cada quien lee solo su fila).
// Sin fila = Gratis. Si la lectura falla, se asume Gratis y nada se rompe:
// los topes reales los aplica el backend, esto es solo presentación.
export type Plan = 'free' | 'pro'

export async function fetchPlan(): Promise<Plan> {
  try {
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) return 'free'
    const { data, error } = await supabase
      .from('user_plans')
      .select('plan, plan_expires_at')
      .eq('profile_id', user.id)
      .maybeSingle()
    if (error || !data) return 'free'
    if (data.plan !== 'pro') return 'free'
    if (data.plan_expires_at && new Date(data.plan_expires_at).getTime() <= Date.now()) return 'free'
    return 'pro'
  } catch {
    return 'free'
  }
}

export function usePlan(): Plan {
  const [plan, setPlan] = useState<Plan>('free')
  useEffect(() => {
    let alive = true
    fetchPlan().then((p) => { if (alive) setPlan(p) })
    return () => { alive = false }
  }, [])
  return plan
}
