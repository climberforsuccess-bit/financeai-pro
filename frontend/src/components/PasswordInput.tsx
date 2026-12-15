import { useState, type InputHTMLAttributes } from 'react'
import { useLanguage } from '../context/LanguageContext'

// Campo de contraseña con botón ojo para mostrar/ocultar (14-dic-2026,
// pedido de Orledis). El botón es type="button": nunca envía el
// formulario, y no toca la validación del campo.
export default function PasswordInput(
  props: Omit<InputHTMLAttributes<HTMLInputElement>, 'type'>,
) {
  const [show, setShow] = useState(false)
  const { language } = useLanguage()
  const es = language === 'es'
  const label = show
    ? es
      ? 'Ocultar contraseña'
      : 'Hide password'
    : es
      ? 'Mostrar contraseña'
      : 'Show password'

  return (
    <div className="relative flex-1 min-w-0 w-full">
      <input
        {...props}
        type={show ? 'text' : 'password'}
        className={`${props.className ?? ''} w-full pr-11`}
      />
      <button
        type="button"
        onClick={() => setShow((v) => !v)}
        aria-label={label}
        aria-pressed={show}
        title={label}
        className="absolute right-1 top-1/2 -translate-y-1/2 p-2 text-slate-400 hover:text-cyan-300 focus:text-cyan-300 focus:outline-none"
      >
        {show ? (
          <svg
            width="20"
            height="20"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d="M9.88 9.88a3 3 0 1 0 4.24 4.24" />
            <path d="M10.73 5.08A10.43 10.43 0 0 1 12 5c7 0 10 7 10 7a13.16 13.16 0 0 1-1.67 2.68" />
            <path d="M6.61 6.61A13.526 13.526 0 0 0 2 12s3 7 10 7a9.74 9.74 0 0 0 5.39-1.61" />
            <line x1="2" x2="22" y1="2" y2="22" />
          </svg>
        ) : (
          <svg
            width="20"
            height="20"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d="M2 12s3-7 10-7 10 7 10 7-3 7-10 7-10-7-10-7Z" />
            <circle cx="12" cy="12" r="3" />
          </svg>
        )}
      </button>
    </div>
  )
}
