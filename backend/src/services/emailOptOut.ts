// Lista de bajas de correo (preparado 17-dic-2026, pendiente de publicar):
// todos los correos prometen «responde salir y no te escribimos más», pero
// sin esta tabla no había dónde registrar la baja y el semanal repetiría.
// La baja se registra desde Admin cuando alguien responde «salir» a
// climberforsuccess@gmail.com. Los correos de retención, lead magnet,
// relanzamiento y semanal consultan esta lista antes de enviar; si la
// consulta falla, NO se envía (fail-closed: mejor silencio que spam).
import { supabase } from '../lib/supabase.js'

/** Correos dados de baja, o null si la consulta falló. */
export async function getOptedOutEmails(): Promise<Set<string> | null> {
  const { data, error } = await supabase.from('email_opt_outs').select('email')
  if (error) return null
  return new Set((data || []).map((r: any) => String(r.email || '').toLowerCase()))
}

export async function registerOptOut(email: string): Promise<boolean> {
  const clean = email.trim().toLowerCase()
  if (!clean || !clean.includes('@')) return false
  const { error } = await supabase
    .from('email_opt_outs')
    .upsert({ email: clean }, { onConflict: 'email' })
  return !error
}
