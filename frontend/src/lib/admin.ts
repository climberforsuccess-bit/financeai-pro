import apiClient from '../services/apiClient'

// Solo presentación: decide si se muestra el enlace «Admin».
// La autoridad es el backend (ADMIN_EMAILS); si este correo no está
// en su lista, /api/admin responde 403 aunque se vea el enlace.
const ADMIN_EMAILS = [
  'climberforsuccess@gmail.com',
  'orledisyuma@gmail.com',
  'orledis.oliveros@gmail.com',
  'yula87ramos@gmail.com',
]

export function isAdminEmail(email?: string | null): boolean {
  return !!email && ADMIN_EMAILS.includes(email.toLowerCase())
}


export interface RelaunchPlan {
  dryRun: boolean
  total: number
  excluded: number
  unconfirmed: number
  registeredAfterActivation: number
  alreadySent: number
  eligible: number
  configured: boolean
  migrationPending: boolean
}

export interface RelaunchResult {
  dryRun: boolean
  configured: boolean
  sent: number
  failed: number
  eligible?: number
}

// Sin confirm: dry-run, solo conteos. El envío real exige 'ENVIAR'
// y lo dispara Orledis desde su sesión admin.
export async function planRelaunchEmail(): Promise<RelaunchPlan> {
  const r = await apiClient.post('/api/admin/relaunch-email', {})
  return r.data
}

export async function sendRelaunchEmail(): Promise<RelaunchResult> {
  const r = await apiClient.post('/api/admin/relaunch-email', {
    confirm: 'ENVIAR',
  })
  return r.data
}

export async function registerEmailOptOut(email: string): Promise<void> {
  await apiClient.post('/api/admin/email-opt-out', { email })
}
