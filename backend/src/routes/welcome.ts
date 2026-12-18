import { Router, Response } from 'express'
import { supabase } from '../lib/supabase.js'
import { AuthRequest } from '../middleware/auth.js'

const router = Router()

const SUBJECT =
  'Bienvenido a FinanceAI Pro — empieza en 2 minutos / Welcome to FinanceAI Pro — start in 2 minutes'

function welcomeHtml() {
  return `<!doctype html>
<html lang="es"><body style="margin:0;padding:24px;background:#081426;font-family:Arial,Helvetica,sans-serif;color:#e2e8f0">
<div style="max-width:560px;margin:0 auto;background:#0e2140;border-radius:12px;padding:32px">
<h1 style="color:#22d3ee;font-size:24px;margin:0 0 16px">Bienvenido a FinanceAI Pro</h1>
<p style="line-height:1.6"><strong>Felicidades por dar el primer paso, que es el más difícil.</strong></p>
<p style="line-height:1.6">Seamos claros desde el principio: nosotros no vamos a resolver tu deuda por ti. Nadie puede hacerlo, y quien te lo prometa te está vendiendo humo.</p>
<p style="line-height:1.6">Lo que sí hacemos es acompañarte en el proceso hasta que salgas de ella. FinanceAI Pro pone tus tarjetas y deudas en orden de ataque, vigila tus fechas para que ningún pago se te pase, y te da consejos claros guiados por inteligencia artificial, basados en tu realidad específica: tus saldos, tus tasas, tus ingresos. No consejos genéricos de internet: tu próximo paso, con tus números, en tu idioma.</p>
<p style="line-height:1.6"><strong>Tú pones la decisión. Nosotros ponemos el mapa.</strong></p>
<p style="line-height:1.6">Empieza en 2 minutos:</p>
<ol style="line-height:1.8">
<li>Registra tu primera deuda o tarjeta.</li>
<li>Escanea un recibo con el botón de cámara.</li>
<li>Mira tu fecha libre de deuda en el Dashboard.</li>
</ol>
<p style="line-height:1.6">Tu fecha libre de deuda se actualiza con cada pago que registres; entra cada semana y mira cómo se acerca.</p>
<p style="line-height:1.6"><strong>Mini-compromiso de 7 días:</strong> registra tus gastos 7 días seguidos. Una semana basta para ver a dónde se va tu dinero.</p>
<p style="margin:24px 0"><a href="https://climberforsuccess.online" style="background:#22d3ee;color:#081426;padding:12px 20px;border-radius:8px;text-decoration:none;font-weight:bold">Entrar a FinanceAI Pro</a></p>
<p style="line-height:1.6;color:#94a3b8">¿Algo no te cuadra o te falta una función? Responde a este correo y cuéntanos qué te falta. Lo leemos todo.</p>
<p style="line-height:1.6;color:#94a3b8">PS: el escáner de recibos es tu atajo diario — foto al recibo y el gasto queda registrado en segundos.</p>
<hr style="border:none;border-top:1px solid #1e3a5f;margin:32px 0">
<h1 style="color:#22d3ee;font-size:24px;margin:0 0 16px">Welcome to FinanceAI Pro</h1>
<p style="line-height:1.6"><strong>Congratulations on taking the first step, which is the hardest one.</strong></p>
<p style="line-height:1.6">Let's be clear from the start: we are not going to pay off your debt for you. Nobody can do that, and anyone who promises you otherwise is selling you smoke.</p>
<p style="line-height:1.6">What we do is walk with you through the process until you are out of it. FinanceAI Pro puts your cards and debts in attack order, watches your dates so no payment slips by, and gives you clear AI-guided advice based on your specific reality: your balances, your rates, your income. Not generic advice from the internet: your next step, with your numbers, in your language.</p>
<p style="line-height:1.6"><strong>You bring the decision. We bring the map.</strong></p>
<p style="line-height:1.6">Start in 2 minutes:</p>
<ol style="line-height:1.8">
<li>Add your first debt or card.</li>
<li>Scan a receipt with the camera button.</li>
<li>See your debt-free date on the Dashboard.</li>
</ol>
<p style="line-height:1.6">Your debt-free date updates with every payment you record; check in each week and watch it get closer.</p>
<p style="line-height:1.6"><strong>7-day mini-commitment:</strong> record your spending 7 days in a row. One week is enough to see where your money goes.</p>
<p style="margin:24px 0"><a href="https://climberforsuccess.online" style="background:#22d3ee;color:#081426;padding:12px 20px;border-radius:8px;text-decoration:none;font-weight:bold">Open FinanceAI Pro</a></p>
<p style="line-height:1.6;color:#94a3b8">Something missing or not working for you? Reply to this email and tell us what you need. We read every reply.</p>
<p style="line-height:1.6;color:#94a3b8">PS: the receipt scanner is your daily shortcut — snap the receipt and the expense is recorded in seconds.</p>
<p style="color:#94a3b8;margin-top:32px">FinanceAI Pro by Climberforsuccess</p>
</div></body></html>`
}

// Correo de bienvenida de una sola vez por usuario.
// La marca vive en public.welcome_emails (solo service role); el reclamo
// se inserta antes de enviar para que dos llamadas simultáneas no dupliquen.
router.post('/', async (req: AuthRequest, res: Response) => {
  try {
    if (!req.user?.id || !req.user.email) return res.status(401).json({ error: 'Unauthorized' })
    const profileId = req.user.profile_id

    // Cuentas anteriores a la activación de correos: no reciben
    // bienvenida de «gracias por unirte» meses después; a ellas les
    // toca el correo de relanzamiento. Misma fecha que retención.
    const activatedAt = process.env.RETENTION_ACTIVATED_AT || '2026-12-14T12:00:00Z'
    if (
      req.user.created_at &&
      new Date(req.user.created_at).getTime() < new Date(activatedAt).getTime()
    ) {
      return res.json({ sent: false, reason: 'pre-activation-account' })
    }

    const { data: existing, error: checkError } = await supabase
      .from('welcome_emails')
      .select('profile_id')
      .eq('profile_id', profileId)
      .maybeSingle()
    if (checkError) {
      // Tabla aún no creada (migración pendiente): no romper nada.
      if (checkError.code === 'PGRST205' || checkError.code === '42P01') {
        return res.json({ sent: false, reason: 'not-configured' })
      }
      throw checkError
    }
    if (existing) return res.json({ sent: false })

    const apiKey = process.env.RESEND_API_KEY
    if (!apiKey) return res.json({ sent: false, reason: 'not-configured' })

    const { error: claimError } = await supabase
      .from('welcome_emails')
      .insert({ profile_id: profileId })
    if (claimError) {
      // Conflicto de PK: otra llamada ganó el reclamo.
      if (claimError.code === '23505') return res.json({ sent: false })
      throw claimError
    }

    const response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: 'FinanceAI Pro <hola@climberforsuccess.online>',
        reply_to: 'climberforsuccess@gmail.com',
        to: [req.user.email],
        subject: SUBJECT,
        html: welcomeHtml(),
      }),
    })

    if (!response.ok) {
      // Liberar el reclamo para reintentar en la próxima sesión.
      await supabase.from('welcome_emails').delete().eq('profile_id', profileId)
      console.error('❌ Welcome email failed:', response.status)
      return res.json({ sent: false, reason: 'send-failed' })
    }

    return res.json({ sent: true })
  } catch (error: any) {
    console.error('❌ Welcome error:', error)
    return res.status(500).json({ error: 'Welcome failed' })
  }
})

export default router
