// Etiquetas ES/EN compartidas para valores guardados en la base de datos.
// Nunca mostrar la clave cruda (groceries, bank_transfer...): datos viejos
// de la versión 1 usan claves que el formulario actual ya no ofrece.

type Pair = [es: string, en: string]

const CATEGORIES: Record<string, Pair> = {
  food: ['Comida', 'Food'],
  groceries: ['Supermercado', 'Groceries'],
  dining: ['Restaurantes', 'Dining out'],
  restaurant: ['Restaurantes', 'Dining out'],
  transport: ['Transporte', 'Transport'],
  transportation: ['Transporte', 'Transport'],
  gas: ['Gasolina', 'Gas'],
  utilities: ['Servicios', 'Utilities'],
  housing: ['Vivienda', 'Housing'],
  rent: ['Alquiler', 'Rent'],
  entertainment: ['Entretenimiento', 'Entertainment'],
  health: ['Salud', 'Health'],
  healthcare: ['Salud', 'Healthcare'],
  medical: ['Salud', 'Medical'],
  shopping: ['Compras', 'Shopping'],
  education: ['Educación', 'Education'],
  subscriptions: ['Suscripciones', 'Subscriptions'],
  salary: ['Salario', 'Salary'],
  income: ['Ingreso', 'Income'],
  debt: ['Pago de deuda', 'Debt payment'],
  card_payment: ['Pago de tarjeta', 'Card payment'],
  investment: ['Inversión', 'Investment'],
  transfer: ['Transferencia', 'Transfer'],
  insurance: ['Seguros', 'Insurance'],
  fitness: ['Ejercicio', 'Fitness'],
  travel: ['Viajes', 'Travel'],
  personal: ['Personal', 'Personal'],
  gifts: ['Regalos', 'Gifts'],
  other: ['Otro', 'Other'],
}

const PAYMENT_METHODS: Record<string, Pair> = {
  credit_card: ['Tarjeta de crédito', 'Credit card'],
  debit_card: ['Tarjeta de débito', 'Debit card'],
  cash: ['Efectivo', 'Cash'],
  transfer: ['Transferencia bancaria', 'Bank transfer'],
  bank_transfer: ['Transferencia bancaria', 'Bank transfer'],
  wire: ['Transferencia bancaria', 'Bank transfer'],
  ach: ['Transferencia bancaria', 'Bank transfer'],
  check: ['Cheque', 'Check'],
  card_payment: ['Pago a tarjeta', 'Card payment'],
  zelle: ['Zelle', 'Zelle'],
  paypal: ['PayPal', 'PayPal'],
  apple_pay: ['Apple Pay', 'Apple Pay'],
  google_pay: ['Google Pay', 'Google Pay'],
  other: ['Otro', 'Other'],
}

// Clave desconocida: humanizar, nunca mostrar snake_case crudo.
const humanize = (key: string) => {
  const clean = String(key || '').replace(/[_-]+/g, ' ').trim()
  return clean ? clean.charAt(0).toUpperCase() + clean.slice(1) : ''
}

export const categoryLabel = (cat: string | null | undefined, es: boolean): string => {
  const key = String(cat || 'other').toLowerCase()
  const pair = CATEGORIES[key]
  return pair ? pair[es ? 0 : 1] : humanize(key)
}

export const paymentMethodLabel = (method: string | null | undefined, es: boolean): string => {
  const key = String(method || 'other').toLowerCase()
  const pair = PAYMENT_METHODS[key]
  return pair ? pair[es ? 0 : 1] : humanize(key)
}

const GENERIC_NAMES = new Set(['user', 'usuario', 'test user', 'new user', 'demo', ''])

// Nombre para saludar: nunca «User». Si el perfil no tiene nombre real,
// usa la parte del correo antes de @ (sin el +alias), capitalizada.
export const displayName = (
  fullName: string | null | undefined,
  email: string | null | undefined,
): string => {
  const name = String(fullName || '').trim()
  if (name && !GENERIC_NAMES.has(name.toLowerCase())) return name
  const local = String(email || '').split('@')[0].split('+')[0].replace(/[._-]+/g, ' ').trim()
  if (!local) return ''
  return local
    .split(' ')
    .filter(Boolean)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(' ')
}
