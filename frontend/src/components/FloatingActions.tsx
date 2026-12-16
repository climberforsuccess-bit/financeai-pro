import { useEffect, useRef, useState } from 'react'
import type { CSSProperties, MouseEvent as ReactMouseEvent, PointerEvent as ReactPointerEvent } from 'react'
import { useLanguage } from '../context/LanguageContext'
import ReceiptScanner from './ReceiptScanner'
import FloatingAIChat from './FloatingAIChat'

// Grupo flotante arrastrable: «Preguntar IA» + cámara del escáner.
// Tap (sin moverse) abre como siempre; arrastrar mueve el grupo y al
// soltar se pega al borde lateral más cercano, a la altura elegida.
// La posición se guarda en el dispositivo y se restaura al volver.

type Side = 'left' | 'right'
interface Placed { side: Side; top: number }

const STORAGE_KEY = 'financeai-floating-actions-pos'
const DRAG_THRESHOLD = 6 // px: por debajo es tap, por encima arrastre
const TOP_MIN = 8

function sideOffset() {
  return window.innerWidth >= 1024 ? 24 : 16
}

// Reserva inferior: en móvil la barra de navegación (con safe-area del
// iPhone) ocupa ~64px + inset; el grupo nunca queda debajo de ella.
function bottomReserve() {
  return window.innerWidth < 1024 ? 96 : 16
}

function clampTop(top: number, height: number) {
  const max = window.innerHeight - height - bottomReserve()
  return Math.min(Math.max(TOP_MIN, top), Math.max(TOP_MIN, max))
}

function loadStored(): Placed | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw)
    if ((parsed?.side === 'left' || parsed?.side === 'right') && typeof parsed?.top === 'number') {
      return { side: parsed.side, top: parsed.top }
    }
  } catch { /* posición corrupta: se usa la de siempre */ }
  return null
}

export default function FloatingActions() {
  const { language } = useLanguage()
  const containerRef = useRef<HTMLDivElement>(null)
  const [placed, setPlaced] = useState<Placed | null>(loadStored)
  const [dragPos, setDragPos] = useState<{ x: number; y: number } | null>(null)
  const [size, setSize] = useState({ w: 0, h: 0 })
  const [viewport, setViewport] = useState({ w: window.innerWidth, h: window.innerHeight })
  const dragRef = useRef<{
    pointerId: number
    startX: number
    startY: number
    originX: number
    originY: number
    moved: boolean
    lastX: number
    lastY: number
  } | null>(null)
  const suppressClickRef = useRef(false)

  // Medir el grupo (su ancho cambia con el idioma) y seguir el viewport
  // para re-pegarlo al borde y no salirse al rotar/redimensionar.
  useEffect(() => {
    const el = containerRef.current
    if (!el) return
    const ro = new ResizeObserver(() => {
      const r = el.getBoundingClientRect()
      setSize((s) => (Math.abs(s.w - r.width) > 0.5 || Math.abs(s.h - r.height) > 0.5
        ? { w: r.width, h: r.height }
        : s))
    })
    ro.observe(el)
    const onResize = () => setViewport({ w: window.innerWidth, h: window.innerHeight })
    window.addEventListener('resize', onResize)
    window.addEventListener('orientationchange', onResize)
    return () => {
      ro.disconnect()
      window.removeEventListener('resize', onResize)
      window.removeEventListener('orientationchange', onResize)
    }
  }, [])

  // Sin posición guardada: el sitio de siempre (abajo a la derecha,
  // sobre la barra móvil), ya como posición explícita para poder moverlo.
  useEffect(() => {
    if (!placed && size.h > 0) {
      const bottom = window.innerWidth < 1024 ? 96 : 24
      setPlaced({ side: 'right', top: clampTop(window.innerHeight - size.h - bottom, size.h) })
    }
  }, [placed, size.h])

  const onPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return
    // Solo arrastran los dos botones del grupo; los modales del escáner
    // y del chat viven dentro de este contenedor y no deben moverlo.
    if (!(e.target as HTMLElement).closest('[data-floating-dock-button]')) return
    const rect = containerRef.current?.getBoundingClientRect()
    if (!rect) return
    dragRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      originX: rect.left,
      originY: rect.top,
      moved: false,
      lastX: rect.left,
      lastY: rect.top,
    }
    // Sin captura todavía: capturar aquí re-dirigiría el click del tap
    // al contenedor y el botón nunca abriría. Se captura al arrastrar.
  }

  const onPointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current
    if (!drag || e.pointerId !== drag.pointerId) return
    const dx = e.clientX - drag.startX
    const dy = e.clientY - drag.startY
    if (!drag.moved && Math.hypot(dx, dy) <= DRAG_THRESHOLD) return
    if (!drag.moved) {
      drag.moved = true
      try { e.currentTarget.setPointerCapture(e.pointerId) } catch { /* sigue por burbujeo */ }
    }
    const maxX = Math.max(TOP_MIN, window.innerWidth - size.w - TOP_MIN)
    drag.lastX = Math.min(Math.max(TOP_MIN, drag.originX + dx), maxX)
    drag.lastY = clampTop(drag.originY + dy, size.h)
    setDragPos({ x: drag.lastX, y: drag.lastY })
  }

  const endDrag = (e: ReactPointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current
    if (!drag || e.pointerId !== drag.pointerId) return
    dragRef.current = null
    if (!drag.moved) return // fue un tap: el click abre normal
    // Se pega al borde lateral más cercano, a la altura elegida.
    const centerX = drag.lastX + size.w / 2
    const next: Placed = {
      side: centerX < window.innerWidth / 2 ? 'left' : 'right',
      top: clampTop(drag.lastY, size.h),
    }
    setPlaced(next)
    setDragPos(null)
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(next)) } catch { /* sin storage, vale la sesión */ }
    // El click que sigue al arrastre no debe abrir escáner ni chat.
    suppressClickRef.current = true
    window.setTimeout(() => { suppressClickRef.current = false }, 350)
  }

  const onClickCapture = (e: ReactMouseEvent<HTMLDivElement>) => {
    if (!suppressClickRef.current) return
    suppressClickRef.current = false
    e.preventDefault()
    e.stopPropagation()
  }

  const side: Side = dragPos
    ? (dragPos.x + size.w / 2 < viewport.w / 2 ? 'left' : 'right')
    : (placed?.side ?? 'right')

  let style: CSSProperties
  if (dragPos) {
    style = { left: dragPos.x, top: dragPos.y }
  } else if (placed && size.w > 0) {
    style = {
      left: placed.side === 'left' ? sideOffset() : viewport.w - size.w - sideOffset(),
      top: clampTop(placed.top, size.h),
      transition: 'left 0.2s ease, top 0.2s ease',
    }
  } else {
    // Primer instante, antes de medir: posición clásica por CSS.
    style = {}
  }

  return (
    <div
      ref={containerRef}
      role="group"
      aria-label={language === 'es' ? 'Acciones rápidas (arrastra para mover)' : 'Quick actions (drag to move)'}
      title={language === 'es' ? 'Arrastra para mover' : 'Drag to move'}
      style={style}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={endDrag}
      onPointerCancel={endDrag}
      onClickCapture={onClickCapture}
      className={`fixed z-40 flex flex-col gap-3 cursor-grab active:cursor-grabbing ${
        side === 'left' ? 'items-start' : 'items-end'
      } ${dragPos || (placed && size.w > 0) ? '' : 'bottom-24 right-4 lg:bottom-6 lg:right-6'}`}
    >
      <FloatingAIChat inDock />
      <ReceiptScanner inDock />
    </div>
  )
}
