import { supabase } from '../lib/supabase.js'
import { DEFAULT_TIMEZONE, getUserTimezones, todayInTimezone } from './timezone.js'

// Avisos de vencimiento de tarjeta: correo bilingüe 3 días antes y el
// mismo día si no se envió. Una vez por tarjeta por ciclo (reclamo
// atómico en card_due_alerts). Sin RESEND_API_KEY no envía ni rompe.
const EXCLUDED = new Set(['demo@prueba.com'])

export function clampedDue(year: number, month: number, day: number): Date {
  const last = new Date(Date.UTC(year, month + 1, 0)).getUTCDate()
  return new Date(Date.UTC(year, month, Math.min(day, last)))
}

/** Próximo vencimiento (hoy o futuro) para un due_day, meses cortos ok. */
export function nextDueDate(dueDay: number, today: Date): { date: Date; daysLeft: number } {
  const t = Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate())
  let due = clampedDue(today.getUTCFullYear(), today.getUTCMonth(), dueDay)
  if (due.getTime() < t) due = clampedDue(today.getUTCFullYear(), today.getUTCMonth() + 1, dueDay)
  return { date: due, daysLeft: Math.round((due.getTime() - t) / 86400000) }
}

/** Hoy en la zona del cliente como fecha UTC-medianoche (defecto ET). */
export function todayET(now = new Date()): Date {
  return todayInTimezone(DEFAULT_TIMEZONE, now)
}

const money = (n: number) => `$${Number(n || 0).toFixed(2)}`

function emailHtml(card: any, due: Date, daysLeft: number) {
  const fecha = due.toLocaleDateString('es-US', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' })
  const dateEn = due.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', timeZone: 'UTC' })
  const cuando = daysLeft === 0 ? 'vence HOY' : `vence en ${daysLeft} días`
  const when = daysLeft === 0 ? 'is due TODAY' : `is due in ${daysLeft} days`
  const p = (t: string) => `<p style="line-height:1.6">${t}</p>`
  return `<!doctype html>
<html lang="es"><body style="margin:0;padding:24px;background:#081426;font-family:Arial,Helvetica,sans-serif;color:#e2e8f0">
<div style="max-width:560px;margin:0 auto;background:#0e2140;border-radius:12px;padding:32px">
<h1 style="color:#22d3ee;font-size:22px;margin:0 0 16px">Tu tarjeta ${card.name} ${cuando}</h1>
${p(`Fecha de vencimiento: <b>${fecha}</b>. Pago mínimo: <b>${money(card.minimum_payment)}</b>. Saldo actual: <b>${money(card.balance)}</b>.`)}
${p('Pagar al menos el mínimo a tiempo evita el cargo por pago tarde y protege tu crédito.')}
<p style="margin:24px 0"><a href="https://climberforsuccess.online/cards" style="background:#22d3ee;color:#081426;padding:12px 20px;border-radius:8px;text-decoration:none;font-weight:bold">Ver mis tarjetas</a></p>
<hr style="border:none;border-top:1px solid #1e3a5f;margin:32px 0">
${p(`Your ${card.name} card ${when}. Due date: <b>${dateEn}</b>. Minimum payment: <b>${money(card.minimum_payment)}</b>. Current balance: <b>${money(card.balance)}</b>.`)}
${p('Paying at least the minimum on time avoids the late fee and protects your credit.')}
<p style="color:#94a3b8;margin-top:32px">FinanceAI Pro by Climberforsuccess</p>
</div></body></html>`
}

export async function processCardDueAlerts() {
  const apiKey = process.env.RESEND_API_KEY
  if (!apiKey) return { configured: false, sent: 0 }

  const { data: cards, error } = await supabase
    .from('cards')
    .select('id,profile_id,name,balance,minimum_payment,due_day,card_type')
    .gt('balance', 0)
    .not('due_day', 'is', null)
  if (error || !cards?.length) return { configured: true, sent: 0 } // columnas ausentes: no romper

  const timezones = await getUserTimezones(cards.map((c: any) => c.profile_id))
  const due = cards
    .filter((c: any) => (c.card_type || 'credit') === 'credit')
    .map((card: any) => ({
      card,
      ...nextDueDate(Number(card.due_day), todayInTimezone(timezones.get(card.profile_id) || DEFAULT_TIMEZONE)),
    }))
    .filter((x) => x.daysLeft === 3 || x.daysLeft === 0)
  if (!due.length) return { configured: true, sent: 0 }

  // Correo por perfil vía auth (service role).
  const emails = new Map<string, string>()
  for (let page = 1; page <= 20; page++) {
    const { data, error: e } = await supabase.auth.admin.listUsers({ page, perPage: 100 })
    if (e || !data?.users?.length) break
    for (const u of data.users) if (u.email && u.email_confirmed_at) emails.set(u.id, u.email)
    if (data.users.length < 100) break
  }

  let sent = 0
  for (const { card, date, daysLeft } of due) {
    const email = emails.get(card.profile_id)
    if (!email || EXCLUDED.has(email.toLowerCase())) continue
    const dueDate = date.toISOString().slice(0, 10)
    const { error: claimError } = await supabase
      .from('card_due_alerts')
      .insert({ profile_id: card.profile_id, card_id: card.id, due_date: dueDate })
    if (claimError) continue // ya avisado este ciclo o tabla ausente
    const r = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        from: 'FinanceAI Pro <hola@climberforsuccess.online>',
        reply_to: 'climberforsuccess@gmail.com',
        to: [email],
        subject: daysLeft === 0
          ? `Tu tarjeta ${card.name} vence hoy / Your ${card.name} card is due today`
          : `Tu tarjeta ${card.name} vence en 3 días / Your ${card.name} card is due in 3 days`,
        html: emailHtml(card, date, daysLeft),
      }),
    })
    if (!r.ok) {
      await supabase.from('card_due_alerts').delete()
        .eq('profile_id', card.profile_id).eq('card_id', card.id).eq('due_date', dueDate)
      continue
    }
    sent++
  }
  return { configured: true, sent }
}
