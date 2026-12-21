import { Link } from 'react-router-dom'

const CONTACT = 'climberforsuccess@gmail.com'
const UPDATED = '16 de diciembre de 2026'

function Shell({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="min-h-screen bg-[#081426] text-slate-200">
      <div className="max-w-3xl mx-auto px-6 py-12">
        <Link to="/" className="text-cyan-300 hover:text-cyan-200 text-sm">← FinanceAI Pro</Link>
        <h1 className="text-3xl font-bold text-white mt-6 mb-2">{title}</h1>
        <p className="text-slate-400 text-sm mb-8">Última actualización: {UPDATED}</p>
        <div className="space-y-6 leading-relaxed">{children}</div>
        <div className="mt-12 pt-6 border-t border-white/10 text-sm text-slate-400 flex gap-6">
          <Link to="/privacy" className="hover:text-cyan-300">Política de Privacidad</Link>
          <Link to="/terms" className="hover:text-cyan-300">Términos de Servicio</Link>
        </div>
      </div>
    </div>
  )
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section>
      <h2 className="text-xl font-semibold text-white mb-2">{title}</h2>
      {children}
    </section>
  )
}

export function Privacy() {
  return (
    <Shell title="Política de Privacidad">
      <p>
        FinanceAI Pro es una herramienta de organización financiera personal operada por
        Climberforsuccess. Esta política explica qué datos recogemos, para qué los usamos
        y qué control tienes sobre ellos. Está escrita en lenguaje claro a propósito.
      </p>

      <Section title="Qué datos recogemos">
        <ul className="list-disc pl-6 space-y-1">
          <li><strong>Tu correo electrónico</strong>, para crear tu cuenta e iniciar sesión.</li>
          <li><strong>Los datos financieros que tú escribes</strong>: deudas, tarjetas, transacciones, suscripciones y metas. Solo lo que tú introduces manualmente.</li>
          <li><strong>Datos técnicos mínimos</strong> de funcionamiento (por ejemplo, registros de errores del servidor).</li>
        </ul>
        <p className="mt-2">
          No nos conectamos a tu banco, no pedimos credenciales bancarias, no recogemos tu
          número de Seguro Social ni datos de tarjetas de pago. FinanceAI Pro nunca guarda
          ni mueve tu dinero: es una herramienta de seguimiento y cálculo.
        </p>
      </Section>

      <Section title="Para qué los usamos">
        <ul className="list-disc pl-6 space-y-1">
          <li>Mostrarte tu panel, tus cálculos de deuda y tus reportes.</li>
          <li>Generar recomendaciones: el asistente de IA recibe cifras ya calculadas por nuestro servidor (totales, tasas, intereses) para redactar la explicación. No le enviamos tu correo ni tu identidad.</li>
          <li>Comunicarnos contigo sobre tu cuenta, tu suscripción y avisos que actives (por ejemplo, vencimientos de tarjetas), si hace falta.</li>
        </ul>
        <p className="mt-2">No vendemos tus datos. No los usamos para publicidad.</p>
      </Section>

      <Section title="Quién procesa tus datos">
        <p>
          Usamos proveedores de infraestructura que actúan solo por cuenta nuestra:
          Supabase (base de datos y autenticación), Vercel (alojamiento de la aplicación),
          OpenAI (redacción de recomendaciones y lectura de fotos de recibos que tú subes;
          la foto no se guarda), Resend (envío de correos de la aplicación), Google (solo
          si eliges iniciar sesión con tu cuenta de Google) y Stripe (procesamiento de
          pagos: tu tarjeta la recibe Stripe directamente, nosotros nunca la vemos ni la
          guardamos). Cada
          usuario solo puede ver sus propios datos: el acceso está restringido por
          políticas de seguridad a nivel de fila en la base de datos.
        </p>
      </Section>

      <Section title="Tu control">
        <ul className="list-disc pl-6 space-y-1">
          <li>Puedes ver, corregir y borrar tus datos dentro de la aplicación.</li>
          <li>Puedes exportar todos tus datos en un archivo desde Configuración, en cualquier plan, sin costo.</li>
          <li>Puedes borrar tu cuenta y tus datos tú mismo desde Configuración, en cualquier momento y en cualquier plan. Si tienes una suscripción activa, cancélala antes de borrar la cuenta para que no se renueve.</li>
        </ul>
      </Section>

      <Section title="Seguridad y límites honestos">
        <p>
          Las contraseñas se guardan cifradas por nuestro proveedor de autenticación;
          nosotros nunca las vemos. Aun así, ningún sistema es perfecto: usa una
          contraseña única para FinanceAI Pro y no introduzcas datos que no necesites
          para organizarte (por ejemplo, números completos de tarjeta).
        </p>
      </Section>

      <Section title="Cookies y almacenamiento local">
        <p>
          Solo usamos cookies y almacenamiento local esenciales: mantener tu sesión
          iniciada y recordar tus preferencias (idioma, zona horaria). No usamos
          rastreo publicitario ni herramientas de analítica de terceros.
        </p>
        <p className="mt-2 text-slate-400">
          We only use essential cookies and local storage: keeping you signed in and
          remembering your preferences (language, time zone). We do not use
          advertising tracking or third-party analytics.
        </p>
      </Section>

      <Section title="Menores">
        <p>FinanceAI Pro está dirigido a personas adultas. No recogemos datos de menores de 18 años a sabiendas.</p>
      </Section>

      <Section title="Cambios y contacto">
        <p>
          Si esta política cambia de forma importante, lo avisaremos dentro de la
          aplicación o por correo antes de que el cambio aplique. Preguntas:{' '}
          <a className="text-cyan-300" href={`mailto:${CONTACT}`}>{CONTACT}</a>.
        </p>
      </Section>
    </Shell>
  )
}

export function Terms() {
  return (
    <Shell title="Términos de Servicio">
      <p>
        Al crear una cuenta o usar FinanceAI Pro aceptas estos términos. Si no estás de
        acuerdo, no uses la aplicación.
      </p>

      <Section title="Qué es FinanceAI Pro">
        <p>
          Una herramienta de organización y cálculo financiero personal: registras tus
          deudas, tarjetas, transacciones, suscripciones y metas, y la aplicación calcula
          totales, intereses y escenarios de pago. El servicio está en crecimiento: las
          funciones pueden mejorar, cambiar o retirarse, y puede haber interrupciones
          ocasionales de mantenimiento o de nuestros proveedores.
        </p>
      </Section>

      <Section title="Lo que no es">
        <ul className="list-disc pl-6 space-y-1">
          <li>No es asesoría financiera, legal ni fiscal personalizada, y no sustituye a un profesional licenciado.</li>
          <li>No es un banco ni un servicio de pagos: no guarda, mueve ni invierte tu dinero.</li>
          <li>Las recomendaciones del asistente de IA son información general basada en los datos que introduces; la decisión final es tuya.</li>
        </ul>
      </Section>

      <Section title="Tu cuenta y tus datos">
        <ul className="list-disc pl-6 space-y-1">
          <li>Eres responsable de la exactitud de los datos que introduces y de mantener tu contraseña en secreto.</li>
          <li>Debes ser mayor de 18 años para usar el servicio.</li>
          <li>No uses la aplicación para fines ilegales ni intentes acceder a datos de otros usuarios.</li>
        </ul>
      </Section>

      <Section title="Planes y precios">
        <ul className="list-disc pl-6 space-y-1">
          <li><strong>Gratis:</strong> registro completo de tus finanzas con límites mensuales en funciones de IA (escáner de recibos e insights). Exportar y borrar tu cuenta nunca tienen costo.</li>
          <li><strong>Pro:</strong> $7.99 al mes o $59 al año. Elimina los límites del plan gratis y añade chat con IA y reportes en PDF.</li>
          <li><strong>Fundador:</strong> $4.99 al mes de por vida, solo para los primeros 100 suscriptores o hasta el 31 de enero de 2027, lo que ocurra primero. «De por vida» significa mientras mantengas tu suscripción activa sin interrupción y el servicio siga operando; si cancelas y vuelves después, aplica el precio vigente en ese momento.</li>
        </ul>
        <p className="mt-2">
          Los precios están en dólares estadounidenses y pueden no incluir impuestos
          aplicables según tu ubicación. Nunca se te cobrará sin tu autorización expresa:
          el pago solo ocurre cuando tú lo confirmas en la pantalla de pago de Stripe.
        </p>
      </Section>

      <Section title="Suscripción, renovación y cancelación">
        <ul className="list-disc pl-6 space-y-1">
          <li>Las suscripciones se renuevan automáticamente al final de cada período (mensual o anual) con el método de pago que registraste, hasta que canceles.</li>
          <li>Puedes cancelar en cualquier momento desde Configuración → Mi plan → Gestionar suscripción. La cancelación detiene la próxima renovación; conservas el acceso Pro hasta el final del período ya pagado.</li>
          <li>Si un cobro falla, Stripe reintentará según su política y tu plan puede volver a Gratis hasta que el pago se complete.</li>
          <li>Los códigos promocionales otorgan meses Pro sin tarjeta; al vencer el código, tu plan vuelve a Gratis salvo que te suscribas. Un código no se puede canjear dos veces por la misma cuenta.</li>
        </ul>
      </Section>

      <Section title="Reembolsos">
        <p>
          Como el acceso Pro se activa de inmediato, no ofrecemos reembolsos por períodos
          parciales ya disfrutados. Sí reembolsamos cobros duplicados o errores de
          facturación nuestros: escríbenos a {CONTACT} dentro de los 14 días siguientes
          al cobro y lo corregimos. Nada en esta sección limita los derechos que te dé
          la ley aplicable.
        </p>
      </Section>

      <Section title="Cambios de precio">
        <p>
          Podemos cambiar los precios del plan Pro con aviso previo de al menos 30 días
          por correo o dentro de la aplicación. El precio Fundador de quienes ya lo
          tengan no cambia mientras su suscripción siga activa sin interrupción.
        </p>
      </Section>

      <Section title="Disponibilidad y responsabilidad">
        <p>
          El servicio se ofrece «tal cual», sin garantías de disponibilidad continua ni de
          resultados financieros. Los cálculos dependen de los datos introducidos y de las
          fórmulas mostradas; verifica siempre las cifras importantes con tu entidad
          financiera. En la medida que permita la ley, Climberforsuccess no será
          responsable de pérdidas derivadas del uso de la aplicación o de decisiones
          tomadas a partir de sus cálculos.
        </p>
      </Section>

      <Section title="Terminación">
        <p>
          Puedes dejar de usar el servicio, cancelar tu suscripción y borrar tu cuenta
          en cualquier momento. Podemos suspender o cerrar cuentas que abusen del
          servicio, intenten acceder a datos ajenos o violen estos términos. Estos
          términos se rigen por las leyes del estado de Florida, Estados Unidos.
        </p>
      </Section>

      <Section title="Cambios y contacto">
        <p>
          Podemos actualizar estos términos; los cambios importantes se avisarán dentro de
          la aplicación o por correo. Preguntas:{' '}
          <a className="text-cyan-300" href={`mailto:${CONTACT}`}>{CONTACT}</a>.
        </p>
      </Section>
    </Shell>
  )
}
