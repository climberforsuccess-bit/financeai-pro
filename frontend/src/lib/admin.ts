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
