import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App.tsx'
import { LanguageProvider } from './context/LanguageContext'
import './index.css'
import { useAuthStore } from './stores/authStore'
import { installGlobalErrorReporting } from './lib/reportError'

// Avisos de validación en el idioma elegido (el navegador los pone en el suyo)
const validationMessage = (el: HTMLInputElement) => {
  const es = (localStorage.getItem('language') || 'es') === 'es'
  if (el.validity.valueMissing && el.type === 'checkbox') return es ? 'Debes aceptar los Términos y la Política de privacidad' : 'You must accept the Terms and Privacy policy'
  if (el.validity.valueMissing) return es ? 'Completa este campo' : 'Please fill out this field'
  if (el.validity.typeMismatch && el.type === 'email') return es ? 'Escribe un correo válido' : 'Enter a valid email'
  if (el.validity.rangeUnderflow) return es ? `El valor mínimo es ${el.min}` : `Minimum value is ${el.min}`
  if (el.validity.rangeOverflow) return es ? `El valor máximo es ${el.max}` : `Maximum value is ${el.max}`
  if (el.validity.tooShort) return es ? `Usa al menos ${el.minLength} caracteres` : `Use at least ${el.minLength} characters`
  return es ? 'Revisa este campo' : 'Check this field'
}
document.addEventListener('invalid', (e) => {
  const el = e.target as HTMLInputElement
  if (el && 'setCustomValidity' in el) el.setCustomValidity(validationMessage(el))
}, true)
document.addEventListener('change', (e) => { const el = e.target as HTMLInputElement; if (el && 'setCustomValidity' in el) el.setCustomValidity('') }, true)
document.addEventListener('input', (e) => {
  const el = e.target as HTMLInputElement
  if (el && 'setCustomValidity' in el) el.setCustomValidity('')
}, true)

installGlobalErrorReporting()

// Inicializar auth cuando la app carga
useAuthStore.getState().initAuth()

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <LanguageProvider>
      <App />
    </LanguageProvider>
  </React.StrictMode>,
)
