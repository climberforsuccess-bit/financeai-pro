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
