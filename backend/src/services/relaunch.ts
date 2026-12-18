import { supabase } from '../lib/supabase.js'
import { generatePromoCode } from '../routes/promo.js'
import { getOptedOutEmails } from './emailOptOut.js'

// Correo de relanzamiento a usuarios anteriores (texto aprobado por
// Orledis el 14-dic-2026; ver files/correo-relanzamiento-2026-12-14.md).
// Un solo envío por persona: el reclamo en public.relaunch_emails
// (PK profile_id) se inserta ANTES de enviar, igual que bienvenida y
// retención, para que un reintento nunca duplique. Cada destinatario
// recibe su propio código Pro de 1 mes, un solo uso, vence en 7 días
// contados desde el envío (no desde que se preparó el borrador).
const EXCLUDED = new Set([
  'climberforsuccess@gmail.com',
  'orledisyuma@gmail.com',
  'orledis.oliveros@gmail.com',
  'demo@prueba.com',
  'orledisyuma+demo@gmail.com', // demo actual (cambió el 16-dic-2026)
  'test@prueba.com', // cuenta de prueba
  'yula87ramos@gmail.com',
  // Lista revisada por Orledis el 16-dic-2026 (39 cuentas → 23 elegibles):
  'hello@coachreach.online', // cuenta suya
  'test@example.com', // pruebas
  'test@financeai.com',
  'test@financeai.local',
  'newuser@example.com',
  'garmao@hotmail.com', // Mauricio, compañero: le escribe Orledis
  'clase0224@gmail.com', // Kennia, compañera: le escribe Orledis
  'yoenrys@gmail.com', // Yoenry, primo: le escribe Orledis
  'hectorperroperalta47@gmeil.com', // error de dedo; no corregir a ojo
  'cirilolopezus69@gamilcom', // error de dedo; no corregir a ojo
  'ad4668333@gmail.com', // cuentas extra de Leandro; recibe leandrrojas72@gmail.com
  'alejandroduarte@gmail.com.py',
])
// Solo cuentas creadas antes de la activación del sistema de correos:
// quien se registre después recibe bienvenida, no relanzamiento.
const ACTIVATED_AT = process.env.RETENTION_ACTIVATED_AT || '2026-12-14T12:00:00Z'
const SUBJECT =
  'FinanceAI Pro volvió — y tu cuenta sigue ahí / FinanceAI Pro is back — and your account is still here'

const p = (t: string) => `<p style="line-height:1.6">${t}</p>`
const codeBox = (code: string) =>
  `<p style="margin:24px 0;text-align:center"><span style="background:#081426;border:1px solid #22d3ee;color:#22d3ee;padding:12px 20px;border-radius:8px;font-weight:bold;letter-spacing:2px">${code}</span></p>`

function relaunchHtml(code: string) {
  return `<!doctype html>
<html lang="es"><body style="margin:0;padding:24px;background:#081426;font-family:Arial,Helvetica,sans-serif;color:#e2e8f0">
<div style="max-width:560px;margin:0 auto;background:#0e2140;border-radius:12px;padding:32px">
${p('Hola,')}
${p('Soy Orledis, el creador de FinanceAI Pro. Te escribo porque en su momento te registraste, y te debo una explicación breve: la primera versión quedó fuera de línea mientras la reconstruía. No fue un cierre, fue una pausa para hacerla bien. Ya está de vuelta en climberforsuccess.online, y tu cuenta y tus datos siguen ahí.')}
${p('Lo que encontrarás ahora:')}
<ul style="line-height:1.8">
<li>Escáner de recibos: foto, y el gasto queda registrado en segundos.</li>
<li>IA en cada sección: en Tarjetas pregúntale cuál tiene menor interés o cuál te conviene para una compra; en Deudas, qué pagar primero. Responde con tus números reales.</li>
<li>Tu fecha libre de deuda, actualizada con cada pago que registres.</li>
<li>Todo en español e inglés, sin conectar tu banco.</li>
</ul>
${p('Para que la pruebes sin límites, te dejo 1 mes de Pro gratis. Entra, ve a Configuración → Mi plan y redime este código antes de 7 días:')}
${codeBox(code)}
${p('Y una pregunta directa: ¿qué fue lo que te hizo dejar de usarla la primera vez? Responde a este correo y lo leo yo personalmente. Tu respuesta decide qué construyo después.')}
${p('Gracias por haber estado desde el principio.')}
${p('Orledis Oliveros<br>FinanceAI Pro by Climberforsuccess')}
<p style="line-height:1.6;color:#94a3b8">Si no quieres recibir más correos míos, responde «salir» y no te escribo más.</p>
<hr style="border:none;border-top:1px solid #1e3a5f;margin:32px 0">
${p('Hi,')}
${p("I'm Orledis, the creator of FinanceAI Pro. I'm writing because you signed up at some point, and I owe you a brief explanation: the first version went offline while I rebuilt it. It wasn't a shutdown, it was a pause to do it right. It's back at climberforsuccess.online, and your account and your data are still there.")}
${p("What you'll find now:")}
<ul style="line-height:1.8">
<li>Receipt scanner: snap a photo and the expense is logged in seconds.</li>
<li>AI in every section: in Cards, ask which one has the lowest interest or which to use for a purchase; in Debts, which to pay first. It answers with your real numbers.</li>
<li>Your debt-free date, updated with every payment you log.</li>
<li>Everything in Spanish and English, with no bank connection required.</li>
</ul>
${p("To try it without limits, here's 1 month of Pro free. Log in, go to Settings → My plan, and redeem this code within 7 days:")}
${codeBox(code)}
${p("And one direct question: what made you stop using it the first time? Reply to this email and I'll read it personally. Your answer decides what I build next.")}
${p('Thanks for being there from the start.')}
${p('Orledis Oliveros<br>FinanceAI Pro by Climberforsuccess')}
<p style="line-height:1.6;color:#94a3b8">If you don't want more emails from me, reply &quot;unsubscribe&quot; and I won't write again.</p>
</div></body></html>`
}

export interface RelaunchPlan {
  total: number
  excluded: number
  unconfirmed: number
  registeredAfterActivation: number
  alreadySent: number
  eligible: number
  configured: boolean
  migrationPending: boolean
}

async function collect() {
  const users: any[] = []
  for (let page = 1; page <= 20; page++) {
    const { data, error } = await supabase.auth.admin.listUsers({ page, perPage: 200 })
    if (error) throw error
    users.push(...data.users)
    if (data.users.length < 200) break
  }
  const { data: sentRows, error: sentError } = await supabase
    .from('relaunch_emails')
    .select('profile_id')
  const migrationPending =
    !!sentError && (sentError.code === 'PGRST205' || sentError.code === '42P01')
  if (sentError && !migrationPending) throw sentError
  const alreadySent = new Set((sentRows || []).map((r: any) => r.profile_id))
  const optedOut = await getOptedOutEmails()
  if (!optedOut) throw new Error('opt-out-check-failed')

  const activated = new Date(ACTIVATED_AT).getTime()
  const plan: RelaunchPlan = {
    total: users.length,
    excluded: 0,
    unconfirmed: 0,
    registeredAfterActivation: 0,
    alreadySent: 0,
    eligible: 0,
    configured: !!process.env.RESEND_API_KEY,
    migrationPending,
  }
  const eligible: any[] = []
  for (const u of users) {
    const email = (u.email || '').toLowerCase()
    if (!email || EXCLUDED.has(email) || optedOut.has(email)) { plan.excluded++; continue }
    if (!u.email_confirmed_at) { plan.unconfirmed++; continue }
    if (new Date(u.created_at).getTime() >= activated) {
      plan.registeredAfterActivation++; continue
    }
    if (alreadySent.has(u.id)) { plan.alreadySent++; continue }
    plan.eligible++
    eligible.push(u)
  }
  return { plan, eligible }
}

// Dry-run: solo conteos, nunca la lista de correos.
export async function planRelaunch(): Promise<RelaunchPlan> {
  return (await collect()).plan
}

async function createCode(): Promise<{ id: string; code: string }> {
  const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString()
  for (let attempt = 0; attempt < 5; attempt++) {
    const code = generatePromoCode()
    const { data, error } = await supabase
      .from('promo_codes')
      .insert({ code, months: 1, max_uses: 1, expires_at: expiresAt })
      .select('id, code')
      .single()
    if (!error && data) return data
    if (error && error.code !== '23505') throw error
  }
  throw new Error('Could not generate promo code')
}

// Envío real. Falla cerrado: sin clave o sin migración no envía nada.
// Si Resend rechaza un correo, se libera el reclamo y se desactiva su
// código para poder reintentar limpio; el resto sigue.
export async function sendRelaunch() {
  const apiKey = process.env.RESEND_API_KEY
  if (!apiKey) return { configured: false, sent: 0, failed: 0 }
  const { plan, eligible } = await collect()
  if (plan.migrationPending) return { configured: true, migrationPending: true, sent: 0, failed: 0 }

  let sent = 0
  let failed = 0
  for (const u of eligible) {
    const promo = await createCode()
    const { error: claimError } = await supabase
      .from('relaunch_emails')
      .insert({ profile_id: u.id, code_id: promo.id })
    if (claimError) {
      // Otra corrida ganó el reclamo: no duplicar; código sin uso fuera.
      await supabase.from('promo_codes').update({ active: false }).eq('id', promo.id)
      continue
    }
    const r = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        from: 'FinanceAI Pro <hola@climberforsuccess.online>',
        reply_to: 'climberforsuccess@gmail.com',
        to: [u.email],
        subject: SUBJECT,
        html: relaunchHtml(promo.code),
      }),
    })
    if (!r.ok) {
      await supabase.from('relaunch_emails').delete().eq('profile_id', u.id)
      await supabase.from('promo_codes').update({ active: false }).eq('id', promo.id)
      failed++
      continue
    }
    sent++
  }
  return { configured: true, sent, failed, eligible: plan.eligible }
}
