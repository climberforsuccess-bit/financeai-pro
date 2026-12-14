// Precios DECIDIDOS por Orledis el 14-dic-2026.
// Pro $7.99/mes o $59/año. Fundadores $4.99/mes de por vida para los
// primeros 100 o hasta el 31-ene-2027, lo que llegue primero.
//
// Contador de fundadores: debe ser REAL (100 menos fundadores
// registrados). Stripe aún no está conectado y no existe mecanismo de
// conteo, así que foundersRegistered es null y la landing muestra
// «primeros 100» sin número inventado. Al conectar Stripe, alimentar
// este valor desde un endpoint público (p. ej. GET /api/founders/count
// contando suscripciones de fundador activas) y la banda mostrará
// «quedan X de 100» automáticamente. Nada de contador falso que
// decrezca solo.

export const PRO_MONTHLY = 7.99
export const PRO_YEARLY = 59
export const FOUNDER_MONTHLY = 4.99
export const FOUNDER_LIMIT = 100
export const FOUNDER_DEADLINE = '2027-01-31'

export const foundersRegistered: number | null = null

export function foundersLeft(): number | null {
  if (foundersRegistered === null) return null
  return Math.max(0, FOUNDER_LIMIT - foundersRegistered)
}
