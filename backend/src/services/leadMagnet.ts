import { supabase } from '../lib/supabase.js'
import { getOptedOutEmails } from './emailOptOut.js'

// Lead magnet de deuda (aprobado por Orledis 16-dic-2026): hoja gratuita
// «Tu orden de pago por avalancha en 10 minutos» + secuencia de 3 correos.
// Dos puertas, no un peaje: la hoja es opcional y el registro sigue libre.
// Cada correo una sola vez por persona (claim atómico sobre *_sent_at).
// NOTA baja: cada correo dice «responde salir y no te escribimos más»;
// la baja se registra en email_opt_outs desde Admin cuando alguien
// responde salir a climberforsuccess@gmail.com; esta secuencia la respeta.

export const LEAD_EXCLUDED = new Set([
  'climberforsuccess@gmail.com',
  'orledisyuma@gmail.com',
  'orledis.oliveros@gmail.com',
  'orledisyuma+demo@gmail.com',
  'demo@prueba.com',
  'yula87ramos@gmail.com',
])

type Lang = 'es' | 'en'
type Kind = 'day0' | 'day2' | 'day4'
const COLUMN: Record<Kind, string> = {
  day0: 'day0_sent_at',
  day2: 'day2_sent_at',
  day4: 'day4_sent_at',
}
const DAY = 24 * 60 * 60 * 1000

const p = (t: string) => `<p style="line-height:1.6">${t}</p>`
const h = (t: string) => `<h2 style="color:#22d3ee;font-size:19px;margin:26px 0 8px">${t}</h2>`
const btn = (t: string) =>
  `<p style="margin:24px 0"><a href="https://climberforsuccess.online" style="background:#22d3ee;color:#081426;padding:12px 20px;border-radius:8px;text-decoration:none;font-weight:bold">${t}</a></p>`
const li = (items: string[]) =>
  `<ul style="line-height:1.6;padding-left:20px">${items.map((i) => `<li>${i}</li>`).join('')}</ul>`
const ol = (items: string[]) =>
  `<ol style="line-height:1.6;padding-left:20px">${items.map((i) => `<li>${i}</li>`).join('')}</ol>`

function shell(title: string, body: string, lang: Lang) {
  const optOut =
    lang === 'es'
      ? 'Si no quieres más correos, responde «salir» y no te escribimos más.'
      : 'If you don\'t want more emails, reply "unsubscribe" and we won\'t write again.'
  return `<!doctype html>
<html lang="${lang}"><body style="margin:0;padding:24px;background:#081426;font-family:Arial,Helvetica,sans-serif;color:#e2e8f0">
<div style="max-width:560px;margin:0 auto;background:#0e2140;border-radius:12px;padding:32px">
<h1 style="color:#22d3ee;font-size:24px;margin:0 0 16px">${title}</h1>
${body}
<hr style="border:none;border-top:1px solid #1e3a5f;margin:32px 0">
<p style="color:#94a3b8;font-size:13px;line-height:1.6">${optOut}</p>
<p style="color:#94a3b8">FinanceAI Pro by Climberforsuccess</p>
</div></body></html>`
}

const tableEs = `<table style="width:100%;border-collapse:collapse;margin:12px 0" border="1" cellpadding="8">
<tr style="background:#132c4f"><th align="left">Tarjeta</th><th align="left">Saldo</th><th align="left">APR %</th><th align="left">Pago mínimo</th></tr>
${'<tr><td>&nbsp;</td><td>$</td><td>%</td><td>$</td></tr>'.repeat(4)}
</table>`
const tableEn = `<table style="width:100%;border-collapse:collapse;margin:12px 0" border="1" cellpadding="8">
<tr style="background:#132c4f"><th align="left">Card</th><th align="left">Balance</th><th align="left">APR %</th><th align="left">Minimum payment</th></tr>
${'<tr><td>&nbsp;</td><td>$</td><td>%</td><td>$</td></tr>'.repeat(4)}
</table>`

const SHEET_ES =
  h('Paso 1 — Lista tus tarjetas (5 minutos)') +
  tableEs +
  p('El APR está en tu estado de cuenta, en la sección de intereses. Si no lo encuentras, usa la tasa de compras.') +
  h('Paso 2 — Ordénalas por APR, de mayor a menor') +
  p('La de APR más alto es tu tarjeta #1. No importa si es la de saldo más grande o más chico: el interés se cobra por tasa, no por tamaño.') +
  p('Ejemplo: una tarjeta de $1,500 al 28% te cuesta ~$35/mes en interés. Una de $9,000 al 16% te cuesta ~$120/mes en total, pero cada dólar extra que pongas en la del 28% te ahorra casi el doble que el mismo dólar en la del 16%.') +
  h('Paso 3 — El orden de pago') +
  ol([
    'Paga el mínimo en TODAS, siempre a tiempo. Un atraso daña tu crédito más de lo que ahorra cualquier estrategia.',
    'Todo dólar extra va a la tarjeta #1 (APR más alto) hasta saldarla.',
    'Al saldarla, ese pago completo — mínimo + extra — pasa a la siguiente. Eso es la avalancha: el pago crece solo.',
    'No cargues compras nuevas a la tarjeta que estás atacando. Si la usas, págala completa en el mismo ciclo.',
  ]) +
  h('Errores que salen caros') +
  li([
    'Pagar primero la de saldo más chico "para sentir avance" cuando otra cobra 12 puntos más de interés.',
    'Repartir el extra entre todas: ninguna baja rápido y el interés sigue corriendo en todas.',
    'Sacar otra tarjeta para "resolver" sin plan de no recargar las viejas.',
  ]) +
  h('¿Y si una tarjeta está al 0% promocional?') +
  p('Va última mientras dure el 0%… pero anota la fecha en que vence la promoción. Si no la saldas antes, el interés puede aplicar sobre el saldo completo según el contrato. Esa fecha manda sobre el orden.') +
  p('<em>Esta hoja es educación financiera general, no asesoría personalizada. FinanceAI Pro te ayuda a llevar saldos, fechas y orden de pago en un solo lugar, en español. Nunca guarda ni mueve tu dinero.</em>')

const SHEET_EN =
  h('Step 1 — List your cards (5 minutes)') +
  tableEn +
  p('The APR is on your statement, in the interest section. If you can\'t find it, use the purchase rate.') +
  h('Step 2 — Sort them by APR, highest to lowest') +
  p('The highest-APR card is your #1. It doesn\'t matter if its balance is the biggest or the smallest: interest is charged by rate, not by size.') +
  p('Example: a $1,500 card at 28% costs you ~$35/mo in interest. A $9,000 card at 16% costs ~$120/mo in total, but every extra dollar you put on the 28% card saves you almost double what the same dollar saves on the 16% one.') +
  h('Step 3 — The payment order') +
  ol([
    'Pay the minimum on ALL of them, always on time. A late payment hurts your credit more than any strategy saves.',
    'Every extra dollar goes to card #1 (highest APR) until it\'s paid off.',
    'When it\'s gone, that whole payment — minimum + extra — moves to the next one. That\'s the avalanche: the payment grows by itself.',
    'Don\'t charge new purchases to the card you\'re attacking. If you use it, pay it in full in the same cycle.',
  ]) +
  h('Mistakes that cost real money') +
  li([
    'Paying the smallest balance first "to feel progress" while another card charges 12 points more in interest.',
    'Splitting the extra across all of them: none drops fast and interest keeps running on all.',
    'Opening another card to "solve it" with no plan to stop reloading the old ones.',
  ]) +
  h('What if a card is at 0% promotional?') +
  p('It goes last while the 0% lasts… but write down the date the promotion ends. If you don\'t pay it off before then, interest may apply to the full balance depending on the contract. That date outranks the order.') +
  p('<em>This sheet is general financial education, not personalized advice. FinanceAI Pro helps you track balances, dates and payment order in one place, in Spanish and English. It never holds or moves your money.</em>')

const EMAILS: Record<Kind, Record<Lang, { subject: string; html: string }>> = {
  day0: {
    es: {
      subject: 'Tu orden de pago por avalancha en 10 minutos',
      html: shell(
        'Tu orden de pago por avalancha en 10 minutos',
        p('Aquí está tu hoja gratuita, completa en este correo. Qué tarjeta pagar primero para dejar de regalarle interés al banco — sin hojas de cálculo.') +
          SHEET_ES +
          p('Un favor rápido: mueve este correo a Principal o márcanos como VIP para que los próximos no se pierdan en promociones.') +
          p('<strong>¿Cuántas tarjetas pusiste en la tabla?</strong> Respóndeme con el número y te digo cuál atacaría primero.'),
        'es',
      ),
    },
    en: {
      subject: 'Your avalanche payment order in 10 minutes',
      html: shell(
        'Your avalanche payment order in 10 minutes',
        p('Here\'s your free sheet, complete in this email. Which card to pay first so you stop giving interest away to the bank — no spreadsheets.') +
          SHEET_EN +
          p('One quick favor: move this email to Primary or mark us as VIP so the next ones don\'t get lost in promotions.') +
          p('<strong>How many cards did you put in the table?</strong> Reply with the number and I\'ll tell you which one I\'d attack first.'),
        'en',
      ),
    },
  },
  day2: {
    es: {
      subject: 'El número que tu crédito mira: la utilización',
      html: shell(
        'El número que tu crédito mira: la utilización',
        p('Ya tienes tu orden por avalancha. Hoy un número más: la utilización de cada tarjeta, que es saldo ÷ límite.') +
          p('Ejemplo: saldo $4,320 con límite $4,900 = 88% de utilización. Por encima del 50% tu crédito lo siente; por debajo del 30% respira. Por eso, si tu tarjeta #1 por APR también pasa del 50%, bajarla ataca dos frentes a la vez: interés y crédito.') +
          p('En FinanceAI Pro cada tarjeta muestra su utilización en color: verde bajo 30%, amarillo 30–50%, rojo sobre 50%. Regístrate gratis, carga tu tarjeta #1 y escanea un recibo con la cámara para ver cómo se lleva la cuenta sola.') +
          btn('Registrarme gratis'),
        'es',
      ),
    },
    en: {
      subject: 'The number your credit watches: utilization',
      html: shell(
        'The number your credit watches: utilization',
        p('You already have your avalanche order. Today, one more number: each card\'s utilization, which is balance ÷ limit.') +
          p('Example: a $4,320 balance with a $4,900 limit = 88% utilization. Above 50% your credit feels it; below 30% it breathes. So if your #1 card by APR is also above 50%, paying it down attacks two fronts at once: interest and credit.') +
          p('In FinanceAI Pro every card shows its utilization in color: green under 30%, yellow 30–50%, red over 50%. Sign up free, add your #1 card, and scan a receipt with the camera to see the tracking take care of itself.') +
          btn('Sign up free'),
        'en',
      ),
    },
  },
  day4: {
    es: {
      subject: 'Fundadores: $4.99/mes de por vida, primeros 100',
      html: shell(
        'Fundadores: $4.99/mes de por vida',
        p('La hoja te da el orden. La app lleva la cuenta: saldos, vencimientos que avisan, escáner de recibos e IA que responde con tus números, en español.') +
          p('El plan Pro cuesta $7.99/mes. Pero los primeros 100 —o hasta el 31 de enero de 2027, lo que llegue primero— entran como Fundadores a <strong>$4.99/mes de por vida</strong>, mientras su suscripción siga activa. Fecha y cupo reales: cuando se cumpla uno de los dos, el precio de fundador cierra.') +
          p('Sin conectar tu banco. Nunca guardamos ni movemos tu dinero.') +
          btn('Quiero el precio de fundador'),
        'es',
      ),
    },
    en: {
      subject: 'Founders: $4.99/mo for life, first 100',
      html: shell(
        'Founders: $4.99/mo for life',
        p('The sheet gives you the order. The app keeps track: balances, due dates that warn you, a receipt scanner, and AI that answers with your numbers, in Spanish and English.') +
          p('Pro costs $7.99/mo. But the first 100 —or until January 31, 2027, whichever comes first— join as Founders at <strong>$4.99/mo for life</strong>, as long as their subscription stays active. A real date and a real cap: when either is reached, the founder price closes.') +
          p('No bank connection. We never hold or move your money.') +
          btn('I want the founder price'),
        'en',
      ),
    },
  },
}

async function sendEmail(kind: Kind, email: string, lang: Lang, apiKey: string) {
  const r = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      from: 'FinanceAI Pro <hola@climberforsuccess.online>',
      reply_to: 'climberforsuccess@gmail.com',
      to: [email],
      subject: EMAILS[kind][lang].subject,
      html: EMAILS[kind][lang].html,
    }),
  })
  return r.ok
}

// Claim atómico + envío; si Resend falla, libera el claim para reintentar.
export async function sendLeadEmail(kind: Kind, id: string, email: string, lang: Lang) {
  const apiKey = process.env.RESEND_API_KEY
  if (!apiKey || LEAD_EXCLUDED.has(email)) return false
  const optedOut = await getOptedOutEmails()
  if (!optedOut || optedOut.has(email.toLowerCase())) return false
  const column = COLUMN[kind]
  const { data, error } = await supabase
    .from('lead_magnets')
    .update({ [column]: new Date().toISOString() })
    .eq('id', id)
    .is(column, null)
    .select('id')
  if (error || !data || data.length === 0) return false // ya enviado
  const ok = await sendEmail(kind, email, lang, apiKey)
  if (!ok) {
    await supabase.from('lead_magnets').update({ [column]: null }).eq('id', id)
    return false
  }
  return true
}

export async function processLeadMagnetEmails() {
  const apiKey = process.env.RESEND_API_KEY
  if (!apiKey) return { configured: false, day0: 0, day2: 0, day4: 0 }
  const now = Date.now()
  const counts = { configured: true, day0: 0, day2: 0, day4: 0 }
  const { data, error } = await supabase
    .from('lead_magnets')
    .select('id, email, lang, created_at, day0_sent_at, day2_sent_at, day4_sent_at')
    .or('day0_sent_at.is.null,day2_sent_at.is.null,day4_sent_at.is.null')
    .limit(500)
  if (error || !data) return counts
  for (const row of data) {
    const email = String(row.email || '').toLowerCase()
    if (!email || LEAD_EXCLUDED.has(email)) continue
    const lang: Lang = row.lang === 'en' ? 'en' : 'es'
    const age = now - new Date(row.created_at).getTime()
    // Día 0 pendiente (falló el envío inmediato): reintentar.
    if (!row.day0_sent_at) {
      if (await sendLeadEmail('day0', row.id, email, lang)) counts.day0++
      continue
    }
    if (!row.day2_sent_at && age >= 2 * DAY) {
      if (await sendLeadEmail('day2', row.id, email, lang)) counts.day2++
      continue
    }
    if (!row.day4_sent_at && age >= 4 * DAY) {
      if (await sendLeadEmail('day4', row.id, email, lang)) counts.day4++
    }
  }
  return counts
}
