// Destino del mínimo liberado (14-dic-2026): principio de Orledis —
// la aplicación no asume; la persona decide qué hacer con ese dinero
// cuando muere una deuda. Sin elección previa, el defecto es
// «Decidirlo luego» y las proyecciones NO reciclan mínimos liberados.
//
// Se guarda en el dispositivo (localStorage), igual que la zona
// horaria local. No hay campo en profiles para esto; si algún día se
// quiere sincronizar entre dispositivos, sería una columna nueva
// (p. ej. profiles.freed_minimum_choice) — hoy local basta.
import { useEffect, useState } from 'react'

export type FreedMinimumChoice = 'next-debt' | 'goal' | 'later'

export const FREED_MINIMUM_STORAGE_KEY = 'financeai-freed-minimum-choice'
const EVENT = 'financeai-freed-minimum-choice-changed'

export function getFreedMinimumChoice(): FreedMinimumChoice {
  try {
    const raw = localStorage.getItem(FREED_MINIMUM_STORAGE_KEY)
    if (raw === 'next-debt' || raw === 'goal' || raw === 'later') return raw
  } catch { /* sin localStorage: defecto */ }
  return 'later'
}

export function setFreedMinimumChoice(choice: FreedMinimumChoice) {
  try { localStorage.setItem(FREED_MINIMUM_STORAGE_KEY, choice) } catch { /* noop */ }
  try { window.dispatchEvent(new CustomEvent(EVENT, { detail: choice })) } catch { /* noop */ }
}

// Hook compartido por Deudas, Metas y Dashboard: cambiar la elección
// en una superficie se refleja en las demás sin recargar.
export function useFreedMinimumChoice(): [FreedMinimumChoice, (c: FreedMinimumChoice) => void] {
  const [choice, setChoice] = useState<FreedMinimumChoice>(() => getFreedMinimumChoice())
  useEffect(() => {
    const onChange = () => setChoice(getFreedMinimumChoice())
    window.addEventListener(EVENT, onChange)
    window.addEventListener('storage', onChange)
    return () => {
      window.removeEventListener(EVENT, onChange)
      window.removeEventListener('storage', onChange)
    }
  }, [])
  const update = (c: FreedMinimumChoice) => {
    setChoice(c)
    setFreedMinimumChoice(c)
  }
  return [choice, update]
}
