// Precios DECIDIDOS por Orledis el 14-dic-2026.
// Pro $7.99/mes o $59/año. Fundadores $4.99/mes de por vida para los
// primeros 100 o hasta el 31-ene-2027, lo que llegue primero.
//
// Contador de fundadores: REAL, desde GET /api/billing/founders-count
// (cuenta suscripciones de fundador en user_plans). Si el backend no
// responde o la migración aún no se aplicó, devuelve null y la banda
// muestra «primeros 100» sin número inventado. Nada de contador falso.

import { useEffect, useState } from 'react'

export const PRO_MONTHLY = 7.99
export const PRO_YEARLY = 59
export const FOUNDER_MONTHLY = 4.99
export const FOUNDER_LIMIT = 100
export const FOUNDER_DEADLINE = '2027-01-31'

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:3001'

export async function fetchFoundersLeft(): Promise<number | null> {
  try {
    const res = await fetch(`${API_URL}/api/billing/founders-count`)
    if (!res.ok) return null
    const data = await res.json()
    return typeof data.left === 'number' ? data.left : null
  } catch {
    return null
  }
}

export function useFoundersLeft(): number | null {
  const [left, setLeft] = useState<number | null>(null)
  useEffect(() => {
    let alive = true
    fetchFoundersLeft().then((v) => { if (alive) setLeft(v) })
    return () => { alive = false }
  }, [])
  return left
}
