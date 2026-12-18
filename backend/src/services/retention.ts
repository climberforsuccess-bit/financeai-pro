import { supabase } from '../lib/supabase.js'
import { getOptedOutEmails } from './emailOptOut.js'

// Correos de retención día 2 / día 4 (cadencia aprobada por Orledis
// 17-dic-2026: día 0 bienvenida, día 2 y día 4, cada uno SOLO si la
// persona no ha hecho la acción; antes día 3 / día 7).
// Nota: la tabla retention_emails tiene check (kind in ('day3','day7')),
// así que los kinds almacenados se reutilizan como ranuras: 'day3' = correo
// del día 2 y 'day7' = correo del día 4. Renombrarlos exige migración y no
// aporta nada al usuario; si algún día se migra, actualizar KIND_* abajo.
// Señal de actividad: last_sign_in_at de auth (service role) + conteo de
// debts/cards. Solo usuarios creados después de la activación
// (RETENTION_ACTIVATED_AT o la fecha de despliegue de este sistema).
const ACTIVATED_AT = process.env.RETENTION_ACTIVATED_AT || '2026-12-14T12:00:00Z'
const EXCLUDED = new Set([
  'climberforsuccess@gmail.com',
  'orledisyuma@gmail.com',
  'orledis.oliveros@gmail.com',
  'demo@prueba.com',
  'orledisyuma+demo@gmail.com',
  'yula87ramos@gmail.com',
])
const DAY = 24 * 60 * 60 * 1000

function shell(title: string, es: string, en: string) {
  return `<!doctype html>
<html lang="es"><body style="margin:0;padding:24px;background:#081426;font-family:Arial,Helvetica,sans-serif;color:#e2e8f0">
<div style="max-width:560px;margin:0 auto;background:#0e2140;border-radius:12px;padding:32px">
<h1 style="color:#22d3ee;font-size:24px;margin:0 0 16px">${title}</h1>
${es}
<hr style="border:none;border-top:1px solid #1e3a5f;margin:32px 0">
${en}
<p style="color:#94a3b8;margin-top:32px">FinanceAI Pro by Climberforsuccess</p>
</div></body></html>`
}
const p = (t: string) => `<p style="line-height:1.6">${t}</p>`
const btn = (t: string) =>
  `<p style="margin:24px 0"><a href="https://climberforsuccess.online" style="background:#22d3ee;color:#081426;padding:12px 20px;border-radius:8px;text-decoration:none;font-weight:bold">${t}</a></p>`

const EMAILS = {
  // Ranura 'day3' = correo del día 2 (ver nota arriba).
  day3: {
    subject: 'Tu mapa empieza con una tarjeta / Your map starts with one card',
    html: shell(
      'Tu mapa empieza con una tarjeta',
      p('Hace dos días diste el primer paso. Hoy toca el segundo, y toma dos minutos: registra tu tarjeta de mayor interés, o escanea tu último recibo con la cámara.') +
        p('En cuanto la app tenga tu primera tarjeta, te dice cuánto interés te está costando al mes y en qué orden atacarla. Sin conectar tu banco, sin hojas de cálculo.') +
        p('<strong>Tu decisión, nuestro mapa.</strong>') +
        btn('Entrar a FinanceAI Pro') +
        p('¿Te trabó algo? Responde a este correo y te ayudo directo. Si no quieres estos correos, responde «salir» y no te escribimos más.'),
      p('Two days ago you took the first step. Today is step two, and it takes two minutes: add your highest-interest card, or scan your last receipt with the camera.') +
        p('As soon as the app has your first card, it tells you how much interest it is costing you each month and in what order to attack it. No bank connection, no spreadsheets.') +
        p('<strong>Your decision, our map.</strong>') +
        btn('Open FinanceAI Pro') +
        p('Did something block you? Reply to this email and I\'ll help you directly. If you don\'t want these emails, reply "unsubscribe" and we won\'t write again.'),
    ),
  },
  // Ranura 'day7' = correo del día 4 (ver nota arriba).
  day7: {
    subject: 'Pregúntale a tu realidad / Ask your reality',
    html: shell(
      'Pregúntale a tu realidad',
      p('¿Sabías que puedes preguntarle a la IA con tus propios números? Entra a Tarjetas y toca «Preguntar IA»: ¿cuál pago primero?, ¿cuánto me cuesta esta compra?, ¿cuándo salgo de deudas?') +
        p('No te responde con consejos genéricos: te responde con tus saldos, tus tasas y tus fechas. Pruébalo hoy con una pregunta real.') +
        btn('Preguntar a la IA') +
        p('Si no quieres estos correos, responde «salir» y no te escribimos más.'),
      p('Did you know you can ask the AI with your own numbers? Go to Cards and tap "Ask AI": which one do I pay first? What does this purchase cost me? When will I be debt-free?') +
        p('It doesn\'t answer with generic advice: it answers with your balances, your rates and your dates. Try it today with a real question.') +
        btn('Ask the AI') +
        p('If you don\'t want these emails, reply "unsubscribe" and we won\'t write again.'),
    ),
  },
} as const

type Kind = keyof typeof EMAILS

async function send(kind: Kind, profileId: string, email: string, apiKey: string) {
  // Reclamo atómico antes de enviar: PK (profile_id, kind).
  const { error: claimError } = await supabase
    .from('retention_emails')
    .insert({ profile_id: profileId, kind })
  if (claimError) return false // ya enviado o tabla ausente: no duplicar
  const r = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      from: 'FinanceAI Pro <hola@climberforsuccess.online>',
      reply_to: 'climberforsuccess@gmail.com',
      to: [email],
      subject: EMAILS[kind].subject,
      html: EMAILS[kind].html,
    }),
  })
  if (!r.ok) {
    await supabase.from('retention_emails').delete().eq('profile_id', profileId).eq('kind', kind)
    return false
  }
  return true
}

export async function processRetentionEmails() {
  const apiKey = process.env.RESEND_API_KEY
  if (!apiKey) return { configured: false, day2: 0, day4: 0 }
  const optedOut = await getOptedOutEmails()
  if (!optedOut) return { configured: true, day2: 0, day4: 0, error: 'opt-out-check-failed' }
  const now = Date.now()
  const activated = new Date(ACTIVATED_AT).getTime()
  let day2 = 0
  let day4 = 0

  for (let page = 1; page <= 20; page++) {
    const { data, error } = await supabase.auth.admin.listUsers({ page, perPage: 100 })
    if (error || !data?.users?.length) break
    for (const u of data.users) {
      if (!u.email || !u.email_confirmed_at || EXCLUDED.has(u.email.toLowerCase()) || u.email.toLowerCase().includes('+demo@') || optedOut.has(u.email.toLowerCase())) continue
      const created = new Date(u.created_at).getTime()
      if (created < activated) continue
      const age = now - created
      const lastSignIn = u.last_sign_in_at ? new Date(u.last_sign_in_at).getTime() : created
      const returned = lastSignIn > created + DAY

      // Solo cuentan las ventanas día 2 (2–3 días) y día 4 (4–5 días).
      const inDay2 = age >= 2 * DAY && age < 3 * DAY
      const inDay4 = age >= 4 * DAY && age < 5 * DAY
      if (!inDay2 && !inDay4) continue
      const [{ count: debts }, { count: cards }] = await Promise.all([
        supabase.from('debts').select('id', { count: 'exact', head: true }).eq('profile_id', u.id),
        supabase.from('cards').select('id', { count: 'exact', head: true }).eq('profile_id', u.id),
      ])
      const hasData = (debts ?? 0) > 0 || (cards ?? 0) > 0

      // Día 2: solo si aún no registró tarjetas ni deudas (la acción).
      if (inDay2) {
        if (!hasData && (await send('day3', u.id, u.email, apiKey))) day2++
        continue
      }
      // Día 4 (último): solo si no volvió tras el registro O sigue sin
      // datos. Quien volvió Y ya tiene datos está activo: no se le escribe.
      // Si ignoró el día 2 y sigue sin volver, este aún puede salir;
      // después de este, silencio.
      if (inDay4 && (!returned || !hasData)) {
        if (await send('day7', u.id, u.email, apiKey)) day4++
      }
    }
    if (data.users.length < 100) break
  }
  return { configured: true, day2, day4 }
}
