import { supabase } from '../lib/supabase.js'
import { DEFAULT_TIMEZONE, getUserTimezones, todayInTimezone } from './timezone.js'
import { nextDueDate } from './cardDueAlerts.js'
import { getOptedOutEmails } from './emailOptOut.js'

// Correo semanal a usuarios ACTIVOS (aprobado por Orledis 17-dic-2026):
// una vez a la semana, valor primero con SUS números reales calculados
// (determinista, sin IA) y cierre pidiendo compartir con amigos/conocidos.
// Elegibles: correo confirmado, datos reales (tarjeta o deuda), actividad
// en los últimos 30 días y cuenta con 7+ días (los nuevos están en la
// secuencia día 0/2/4; no duplicar presión). Una vez por semana por
// usuario: reclamo atómico en weekly_emails (PK profile_id+week_key).
// Sin sistema de referidos: solo compartir la hoja gratuita.
const EXCLUDED = new Set([
  'climberforsuccess@gmail.com',
  'orledisyuma@gmail.com',
  'orledis.oliveros@gmail.com',
  'demo@prueba.com',
  'orledisyuma+demo@gmail.com',
  'yula87ramos@gmail.com',
])
const DAY = 24 * 60 * 60 * 1000

const num = (v: any) => (Number.isFinite(Number(v)) ? Number(v) : 0)
const money = (n: number) => `$${n.toFixed(2)}`
const esc = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

/** Clave ISO de semana, p. ej. 2026-W51. */
export function weekKey(now = new Date()): { key: string; week: number } {
  const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()))
  const dayNum = d.getUTCDay() || 7
  d.setUTCDate(d.getUTCDate() + 4 - dayNum)
  const yearStart = Date.UTC(d.getUTCFullYear(), 0, 1)
  const week = Math.ceil(((d.getTime() - yearStart) / DAY + 1) / 7)
  return { key: `${d.getUTCFullYear()}-W${String(week).padStart(2, '0')}`, week }
}

// Consejos rotativos por semana, ligados a funciones reales de la app.
const TIPS = [
  {
    es: 'Consejo de la semana: tu orden de ataque va por tasa, no por tamaño. Todo dólar extra a la deuda de mayor APR primero; los mínimos en todas, siempre a tiempo.',
    en: 'Tip of the week: your attack order goes by rate, not by size. Every extra dollar to the highest-APR debt first; minimums on all of them, always on time.',
  },
  {
    es: 'Consejo de la semana: mantener cada tarjeta por debajo del 30% de su límite ayuda a tu crédito. En Tarjetas ves tu utilización con colores: verde, amarillo, rojo.',
    en: 'Tip of the week: keeping each card under 30% of its limit helps your credit. In Cards you can see your utilization in color: green, yellow, red.',
  },
  {
    es: 'Consejo de la semana: escanea tus recibos con la cámara en vez de teclearlos. Diez segundos por recibo y tu mes queda registrado solo.',
    en: 'Tip of the week: scan your receipts with the camera instead of typing them. Ten seconds per receipt and your month records itself.',
  },
  {
    es: 'Consejo de la semana: pon un presupuesto por categoría en Movimientos. La app te avisa al 75% y al 100%, antes de que el mes se te escape.',
    en: 'Tip of the week: set a budget per category in Transactions. The app warns you at 75% and at 100%, before the month gets away from you.',
  },
  {
    es: 'Consejo de la semana: revisa tus suscripciones. La que no usas este mes se puede pausar en la app y reactivar cuando vuelva a hacer falta.',
    en: 'Tip of the week: review your subscriptions. One you are not using this month can be paused in the app and reactivated when you need it again.',
  },
  {
    es: 'Consejo de la semana: pregúntale a la IA con tus números. En cualquier sección toca «Preguntar IA»: ¿cuál pago primero?, ¿cuándo salgo de deudas?',
    en: 'Tip of the week: ask the AI with your own numbers. In any section tap "Ask AI": which one do I pay first? When will I be debt-free?',
  },
]

const p = (t: string) => `<p style="line-height:1.6">${t}</p>`
const btn = (t: string) =>
  `<p style="margin:24px 0"><a href="https://climberforsuccess.online" style="background:#22d3ee;color:#081426;padding:12px 20px;border-radius:8px;text-decoration:none;font-weight:bold">${t}</a></p>`

interface Summary {
  totalDebt: number
  monthlyInterest: number
  nextDue: { name: string; date: Date; daysLeft: number; minimum: number } | null
}

function emailHtml(s: Summary, tip: (typeof TIPS)[number]) {
  const dueEs = s.nextDue
    ? p(
        `Próximo vencimiento: <b>${esc(s.nextDue.name)}</b>, ${s.nextDue.date.toLocaleDateString('es-US', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' })}${s.nextDue.daysLeft === 0 ? ' (hoy)' : ` (en ${s.nextDue.daysLeft} días)`}${s.nextDue.minimum > 0 ? `, mínimo <b>${money(s.nextDue.minimum)}</b>` : ''}.`,
      )
    : ''
  const dueEn = s.nextDue
    ? p(
        `Next due date: <b>${esc(s.nextDue.name)}</b>, ${s.nextDue.date.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', timeZone: 'UTC' })}${s.nextDue.daysLeft === 0 ? ' (today)' : ` (in ${s.nextDue.daysLeft} days)`}${s.nextDue.minimum > 0 ? `, minimum <b>${money(s.nextDue.minimum)}</b>` : ''}.`,
      )
    : ''
  return `<!doctype html>
<html lang="es"><body style="margin:0;padding:24px;background:#081426;font-family:Arial,Helvetica,sans-serif;color:#e2e8f0">
<div style="max-width:560px;margin:0 auto;background:#0e2140;border-radius:12px;padding:32px">
<h1 style="color:#22d3ee;font-size:24px;margin:0 0 16px">Tu semana en FinanceAI Pro</h1>
${p(`Tu deuda total hoy: <b>${money(s.totalDebt)}</b>. El interés estimado que te cuesta al mes: <b>${money(s.monthlyInterest)}</b>.`)}
${dueEs}
${p(tip.es)}
${btn('Ver mi mapa')}
${p('¿Conoces a alguien ahogado en tarjetas? Cuéntale de FinanceAI Pro: la hoja gratuita «Tu orden de pago por avalancha en 10 minutos» está en climberforsuccess.online y es gratis para él también.')}
${p('Si no quieres estos correos, responde «salir» y no te escribimos más.')}
<hr style="border:none;border-top:1px solid #1e3a5f;margin:32px 0">
${p(`Your total debt today: <b>${money(s.totalDebt)}</b>. The estimated interest it costs you each month: <b>${money(s.monthlyInterest)}</b>.`)}
${dueEn}
${p(tip.en)}
${btn('See my map')}
${p('Know someone drowning in credit cards? Tell them about FinanceAI Pro: the free sheet "Your avalanche payoff order in 10 minutes" is at climberforsuccess.online and it is free for them too.')}
${p('If you don\'t want these emails, reply "unsubscribe" and we won\'t write again.')}
<p style="color:#94a3b8;margin-top:32px">FinanceAI Pro by Climberforsuccess</p>
</div></body></html>`
}

export async function processWeeklyActiveEmails() {
  const apiKey = process.env.RESEND_API_KEY
  if (!apiKey) return { configured: false, sent: 0 }
  const now = Date.now()
  const optedOut = await getOptedOutEmails()
  if (!optedOut) return { configured: true, sent: 0, error: 'opt-out-check-failed' }
  const { key, week } = weekKey()
  const tip = TIPS[week % TIPS.length]
  let sent = 0

  for (let page = 1; page <= 20; page++) {
    const { data, error } = await supabase.auth.admin.listUsers({ page, perPage: 100 })
    if (error || !data?.users?.length) break
    for (const u of data.users) {
      if (!u.email || !u.email_confirmed_at) continue
      const email = u.email.toLowerCase()
      if (EXCLUDED.has(email) || email.includes('+demo@') || optedOut.has(email)) continue
      const created = new Date(u.created_at).getTime()
      if (now - created < 7 * DAY) continue // en secuencia día 0/2/4
      const lastSignIn = u.last_sign_in_at ? new Date(u.last_sign_in_at).getTime() : 0
      if (now - lastSignIn > 30 * DAY) continue // solo activos

      const [debtsRes, cardsRes] = await Promise.all([
        supabase
          .from('debts')
          .select('name,current_balance,interest_rate,card_id')
          .eq('profile_id', u.id),
        supabase
          .from('cards')
          .select('name,bank,balance,apr,minimum_payment,due_day,card_type')
          .eq('profile_id', u.id),
      ])
      const cards = (cardsRes.data || []).filter((c: any) => num(c.balance) > 0)
      // Deudas ligadas a tarjeta no se cuentan dos veces.
      const debts = (debtsRes.data || []).filter(
        (d: any) => num(d.current_balance) > 0 && !d.card_id,
      )
      if (!cards.length && !debts.length) continue // sin datos reales

      const totalDebt =
        cards.reduce((s: number, c: any) => s + num(c.balance), 0) +
        debts.reduce((s: number, d: any) => s + num(d.current_balance), 0)
      const monthlyInterest =
        cards.reduce((s: number, c: any) => s + (num(c.balance) * num(c.apr)) / 1200, 0) +
        debts.reduce(
          (s: number, d: any) => s + (num(d.current_balance) * num(d.interest_rate)) / 1200,
          0,
        )

      let nextDue: Summary['nextDue'] = null
      const dueCards = cards.filter(
        (c: any) => (c.card_type || 'credit') === 'credit' && c.due_day,
      )
      if (dueCards.length) {
        const timezones = await getUserTimezones([u.id])
        const today = todayInTimezone(timezones.get(u.id) || DEFAULT_TIMEZONE)
        for (const c of dueCards) {
          const d = nextDueDate(Number(c.due_day), today)
          if (!nextDue || d.daysLeft < nextDue.daysLeft) {
            nextDue = {
              name: c.name || c.bank || 'Tarjeta',
              date: d.date,
              daysLeft: d.daysLeft,
              minimum: num(c.minimum_payment),
            }
          }
        }
      }

      // Reclamo atómico antes de enviar: PK (profile_id, week_key).
      const { error: claimError } = await supabase
        .from('weekly_emails')
        .insert({ profile_id: u.id, week_key: key })
      if (claimError) continue // ya enviado esta semana o tabla ausente

      const r = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          from: 'FinanceAI Pro <hola@climberforsuccess.online>',
          reply_to: 'climberforsuccess@gmail.com',
          to: [u.email],
          subject: 'Tu semana en FinanceAI Pro / Your week in FinanceAI Pro',
          html: emailHtml({ totalDebt, monthlyInterest, nextDue }, tip),
        }),
      })
      if (!r.ok) {
        await supabase
          .from('weekly_emails')
          .delete()
          .eq('profile_id', u.id)
          .eq('week_key', key)
        continue
      }
      sent++
    }
    if (data.users.length < 100) break
  }
  return { configured: true, sent, week: key }
}
