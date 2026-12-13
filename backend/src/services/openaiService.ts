import OpenAI from 'openai'
import { AIInsight, FinancialAction, FinancialFacts } from './financialContext.js'

// Engine 6: el modelo EXPLICA hechos ya calculados por la capa determinista.
// No calcula, no estima y no introduce cifras nuevas; el candado Validation
// (financialContext.validateInsights) rechaza cualquier número inventado.

let openaiInstance: OpenAI | null = null

function getOpenAI(): OpenAI {
  if (!openaiInstance) {
    openaiInstance = new OpenAI({ apiKey: process.env.OPENAI_API_KEY })
  }
  return openaiInstance
}

export function aiConfigured(): boolean {
  const key = process.env.OPENAI_API_KEY
  return !!key && key !== 'not-configured-for-this-test'
}

export async function generateInsightsFromFacts(
  facts: FinancialFacts,
  actions: FinancialAction[],
  language: 'en' | 'es' = 'es'
): Promise<AIInsight[]> {
  const openai = getOpenAI()
  const factsJson = JSON.stringify({ facts, actions }, null, 2)

  const prompt = language === 'es'
    ? `Eres el asesor financiero de FinanceAI Pro. Abajo tienes hechos YA CALCULADOS y acciones priorizadas por impacto en dólares.

Reglas duras:
- Usa SOLO las cifras que aparecen en los hechos y acciones. Copia cada número exactamente como está.
- No calcules, no estimes, no redondees a cifras nuevas, no inventes montos, plazos ni porcentajes.
- Si un dato no está, no lo menciones.
- Exactamente 3 insights breves y accionables, en español claro para un latino en EE.UU.
- La decisión final es del usuario: sugiere, no ordenes mover dinero.

Hechos y acciones:
${factsJson}

Devuelve SOLO un JSON válido, sin markdown:
[{"title":"...","message":"máximo 2 líneas","priority":"high|medium|low"}]`
    : `You are the FinanceAI Pro financial advisor. Below are PRE-CALCULATED facts and actions prioritized by dollar impact.

Hard rules:
- Use ONLY the figures in the facts and actions. Copy every number exactly as given.
- Do not calculate, estimate, round into new figures, or invent amounts, timelines or percentages.
- If a data point is not there, do not mention it.
- Exactly 3 brief, actionable insights.
- The final decision is the user's: suggest, never order money moved.

Facts and actions:
${factsJson}

Return ONLY valid JSON, no markdown:
[{"title":"...","message":"max 2 lines","priority":"high|medium|low"}]`

  const response = await openai.chat.completions.create({
    model: process.env.OPENAI_MODEL || 'gpt-4o-mini',
    messages: [{ role: 'user', content: prompt }],
    temperature: 0.3,
    max_tokens: 500,
  })

  const textContent = response.choices[0]?.message?.content
  if (!textContent) throw new Error('No text content in response')

  const jsonMatch = textContent.match(/\[[\s\S]*\]/)
  if (!jsonMatch) throw new Error('Invalid JSON format in AI response')

  const insights = JSON.parse(jsonMatch[0])
  if (!Array.isArray(insights) || insights.length === 0) {
    throw new Error('Invalid insights format')
  }

  return insights.slice(0, 3).map((i: any) => ({
    title: String(i.title || ''),
    message: String(i.message || ''),
    priority: ['high', 'medium', 'low'].includes(i.priority) ? i.priority : 'medium',
  }))
}

// Engine 5: escáner de recibos. Extrae SOLO lo visible; si el monto no se
// lee con claridad devuelve amount null — nunca inventa una cifra.
export interface ReceiptData {
  merchant: string | null
  amount: number | null
  date: string | null
  category: string
  description: string | null
  is_receipt: boolean
}

export async function scanReceiptImage(
  imageBase64: string,
  mimeType: string
): Promise<ReceiptData> {
  const openai = getOpenAI()
  const response = await openai.chat.completions.create({
    model: process.env.OPENAI_MODEL || 'gpt-4o-mini',
    temperature: 0,
    max_tokens: 300,
    messages: [
      {
        role: 'user',
        content: [
          {
            type: 'text',
            text: `Analiza esta imagen. Si es un recibo/factura de compra, extrae los datos visibles. Reglas duras:
- amount: el TOTAL pagado, solo si se lee con claridad. Si hay duda, borroso o no aparece: null. NUNCA estimes ni inventes un monto.
- merchant: nombre del comercio visible o null.
- date: fecha del recibo en YYYY-MM-DD o null si no se lee.
- category: una de food, transport, utilities, entertainment, health, shopping, education, subscriptions, other.
- description: resumen breve de la compra o null.
- is_receipt: false si la imagen no es un recibo/factura.
Devuelve SOLO JSON válido, sin markdown:
{"merchant":null,"amount":null,"date":null,"category":"other","description":null,"is_receipt":false}`,
          },
          {
            type: 'image_url',
            image_url: { url: `data:${mimeType};base64,${imageBase64}` },
          },
        ],
      },
    ],
  })
  const text = response.choices[0]?.message?.content
  if (!text) throw new Error('No text content in response')
  const match = text.match(/\{[\s\S]*\}/)
  if (!match) throw new Error('Invalid JSON format in AI response')
  const raw = JSON.parse(match[0])
  const categories = ['food','transport','utilities','entertainment','health','shopping','education','subscriptions','other']
  const amount = typeof raw.amount === 'number' && raw.amount > 0 ? raw.amount : null
  const date = typeof raw.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(raw.date) ? raw.date : null
  return {
    merchant: typeof raw.merchant === 'string' && raw.merchant.trim() ? raw.merchant.trim() : null,
    amount,
    date,
    category: categories.includes(raw.category) ? raw.category : 'other',
    description: typeof raw.description === 'string' && raw.description.trim() ? raw.description.trim() : null,
    is_receipt: raw.is_receipt === true,
  }
}
