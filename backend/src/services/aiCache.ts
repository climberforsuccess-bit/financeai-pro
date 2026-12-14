import { createHash } from 'crypto'
import { getSupabase } from '../utils/supabase.js'

// Caché de respuestas de IA (idea de Orledis, 14-dic-2026): si el cliente
// pide lo mismo y sus datos no cambiaron, se sirve la respuesta guardada
// sin llamar de nuevo al modelo y sin consumir su cuota diaria.
//
// La clave incluye una huella (SHA-256) de los hechos calculados por el
// Context Builder y de las acciones: si cambia cualquier saldo, deuda,
// tarjeta, suscripción o transacción reciente, la huella cambia y la
// respuesta se genera de nuevo. Solo se cachea lo que ya pasó el candado
// Validation; un fallback determinista o una respuesta rechazada nunca
// entran al caché. Vence a las 24 horas aunque nada cambie.
//
// Persistencia: tabla ai_response_cache en Supabase (migración
// 20261214050000_ai_response_cache.sql), solo accesible por el backend.
// Si la tabla aún no existe, cae a un caché en memoria de la instancia:
// publicar el código antes de aplicar la migración no rompe nada.

export type AiCacheKind = 'insights' | 'chat'

const TTL_MS = 24 * 60 * 60 * 1000
const MEMORY_MAX_ENTRIES = 500

interface MemoryEntry {
  response: unknown
  expiresAt: number
}

const memoryCache = new Map<string, MemoryEntry>()

// Serialización estable: mismas claves en distinto orden = misma huella.
function stableStringify(value: unknown): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value) ?? 'null'
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(',')}]`
  const entries = Object.entries(value as Record<string, unknown>)
    .filter(([, v]) => v !== undefined)
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
  return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${stableStringify(v)}`).join(',')}}`
}

// "¿Qué deuda pago primero?" y "que deuda pago primero" son la misma
// pregunta: minúsculas, sin acentos ni signos, espacios colapsados.
export function normalizeQuestion(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9 ]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

export function aiCacheKey(input: {
  kind: AiCacheKind
  language: 'en' | 'es'
  facts: unknown
  actions: unknown
  question?: string
  history?: Array<{ role: string; content: string }>
}): string {
  const material = stableStringify({
    kind: input.kind,
    language: input.language,
    facts: input.facts,
    actions: input.actions,
    question: input.question ? normalizeQuestion(input.question) : '',
    history: (input.history || []).map((h) => ({
      role: h.role,
      content: normalizeQuestion(h.content),
    })),
  })
  return createHash('sha256').update(material).digest('hex')
}

function memoryGet(key: string): unknown | null {
  const entry = memoryCache.get(key)
  if (!entry) return null
  if (entry.expiresAt <= Date.now()) {
    memoryCache.delete(key)
    return null
  }
  return entry.response
}

function memorySet(key: string, response: unknown): void {
  if (memoryCache.size >= MEMORY_MAX_ENTRIES) {
    // Fuera la entrada más vieja (Map conserva orden de inserción).
    const oldest = memoryCache.keys().next().value
    if (oldest) memoryCache.delete(oldest)
  }
  memoryCache.set(key, { response, expiresAt: Date.now() + TTL_MS })
}

export async function getCachedAiResponse<T>(
  profileId: string,
  kind: AiCacheKind,
  key: string,
): Promise<T | null> {
  const memKey = `${profileId}:${kind}:${key}`
  const fromMemory = memoryGet(memKey)
  if (fromMemory !== null) return fromMemory as T

  try {
    const supabase = getSupabase()
    const { data, error } = await supabase
      .from('ai_response_cache')
      .select('response, expires_at')
      .eq('profile_id', profileId)
      .eq('cache_key', key)
      .maybeSingle()
    if (error || !data) return null
    if (new Date(data.expires_at).getTime() <= Date.now()) return null
    memorySet(memKey, data.response)
    return data.response as T
  } catch {
    return null
  }
}

export async function setCachedAiResponse(
  profileId: string,
  kind: AiCacheKind,
  key: string,
  response: unknown,
): Promise<void> {
  memorySet(`${profileId}:${kind}:${key}`, response)
  try {
    const supabase = getSupabase()
    await supabase.from('ai_response_cache').upsert(
      {
        profile_id: profileId,
        cache_key: key,
        kind,
        response,
        expires_at: new Date(Date.now() + TTL_MS).toISOString(),
      },
      { onConflict: 'profile_id,cache_key' },
    )
  } catch {
    // Sin tabla todavía: el caché en memoria ya quedó; no es un error
    // que deba tumbar la respuesta al usuario.
  }
}
