import { supabase } from '../lib/supabase.js'

// Correos de retención día 3 / día 7 (texto aprobado por Orledis 14-dic-2026).
// Señal de actividad: last_sign_in_at de auth (service role) + conteo de
// debts/cards. Solo usuarios creados después de la activación
// (RETENTION_ACTIVATED_AT o la fecha de despliegue de este sistema).
const ACTIVATED_AT = process.env.RETENTION_ACTIVATED_AT || '2026-12-14T12:00:00Z'
const EXCLUDED = new Set([
  'climberforsuccess@gmail.com',
  'orledisyuma@gmail.com',
  'orledis.oliveros@gmail.com',
  'demo@prueba.com',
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
  day3: {
    subject: 'Tu fecha libre de deuda te espera / Your debt-free date is waiting',
    html: shell(
      'Tu fecha libre de deuda te espera',
      p('Hace 3 días creaste tu cuenta en FinanceAI Pro y todavía no viste lo más útil: tu fecha libre de deuda.') +
        p('Toma 2 minutos: registra una deuda o tarjeta —solo el saldo y el pago mínimo— y el Dashboard te dice cuándo sales y qué pagar primero.') +
        p('Sin conectar tu banco. Sin compromiso.') +
        btn('Entrar a FinanceAI Pro') +
        p('¿Te trabó algo al registrarte? Responde a este correo y te ayudo directo.'),
      p("You created your FinanceAI Pro account 3 days ago and haven't seen the most useful part yet: your debt-free date.") +
        p('It takes 2 minutes: add one debt or card —just the balance and minimum payment— and the Dashboard tells you when you\'ll be out and what to pay first.') +
        p('No bank connection. No commitment.') +
        btn('Open FinanceAI Pro') +
        p("Did something block you at signup? Reply to this email and I'll help you directly."),
    ),
  },
  day7: {
    subject: 'Una deuda registrada cambia todo el plan / One debt entered changes the whole plan',
    html: shell(
      'Una deuda registrada cambia todo el plan',
      p('Ya entraste a FinanceAI Pro, pero sin una deuda registrada la app no puede trabajar para ti: no hay fecha libre de deuda, ni orden de pago, ni alerta de utilización.') +
        p('Empieza por la tarjeta que más te preocupa. Saldo, límite y pago mínimo. Nada más. En cuanto la guardes verás tu fecha y cuánto interés te cuesta al mes.') +
        btn('Registrar mi primera deuda') +
        p('PS: si prefieres empezar por gastos, escanea un recibo con el botón de cámara. Foto y listo.'),
      p("You've been inside FinanceAI Pro, but without a debt entered the app can't work for you: no debt-free date, no payoff order, no utilization alert.") +
        p("Start with the card that worries you most. Balance, limit and minimum payment. That's it. As soon as you save it you'll see your date and what interest costs you each month.") +
        btn('Add my first debt') +
        p('PS: if you\'d rather start with spending, scan a receipt with the camera button. Snap and done.'),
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
  if (!apiKey) return { configured: false, day3: 0, day7: 0 }
  const now = Date.now()
  const activated = new Date(ACTIVATED_AT).getTime()
  let day3 = 0
  let day7 = 0

  for (let page = 1; page <= 20; page++) {
    const { data, error } = await supabase.auth.admin.listUsers({ page, perPage: 100 })
    if (error || !data?.users?.length) break
    for (const u of data.users) {
      if (!u.email || !u.email_confirmed_at || EXCLUDED.has(u.email.toLowerCase())) continue
      const created = new Date(u.created_at).getTime()
      if (created < activated) continue
      const age = now - created
      const lastSignIn = u.last_sign_in_at ? new Date(u.last_sign_in_at).getTime() : created
      const returned = lastSignIn > created + DAY

      // Día 3: ventana 3–4 días, sin segunda sesión.
      if (age >= 3 * DAY && age < 4 * DAY && !returned) {
        if (await send('day3', u.id, u.email, apiKey)) day3++
        continue
      }
      // Día 7: ventana 7–8 días, volvió, cero deudas y cero tarjetas.
      // Si recibió día 3 y nunca volvió, no recibe día 7 (returned lo cubre);
      // máximo uno por semana: si hay envío en 7 días, se salta.
      if (age >= 7 * DAY && age < 8 * DAY && returned) {
        const [{ count: debts }, { count: cards }, { data: prior }] = await Promise.all([
          supabase.from('debts').select('id', { count: 'exact', head: true }).eq('profile_id', u.id),
          supabase.from('cards').select('id', { count: 'exact', head: true }).eq('profile_id', u.id),
          supabase.from('retention_emails').select('sent_at').eq('profile_id', u.id),
        ])
        if ((debts ?? 0) > 0 || (cards ?? 0) > 0) continue
        const recent = (prior ?? []).some(
          (r: any) => now - new Date(r.sent_at).getTime() < 7 * DAY,
        )
        if (recent) continue
        if (await send('day7', u.id, u.email, apiKey)) day7++
      }
    }
    if (data.users.length < 100) break
  }
  return { configured: true, day3, day7 }
}
