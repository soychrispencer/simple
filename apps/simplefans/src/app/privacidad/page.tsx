import type { Metadata } from 'next';
import { LegalLayout, LegalList, LegalMail, LegalSection } from '@/components/legal-layout';

export const metadata: Metadata = {
    title: 'Política de privacidad | SimpleFans',
    description: 'Qué datos guarda SimpleFans, para qué los usa y cómo ejercer tus derechos.',
};

export default function PrivacidadPage() {
    return (
        <LegalLayout
            title="Política de privacidad"
            intro={
                <p>
                    Aquí explicamos qué datos guarda <strong>SimpleFans</strong>, para qué los usamos, con quién los compartimos y cómo puedes
                    pedir que los corrijamos o borremos. No vendemos tus datos.
                </p>
            }
        >
            <LegalSection title="1. Responsable">
                <p>
                    El responsable de tus datos es el titular del proyecto Simple Plataforma, con operación en Chile. Para cualquier consulta o
                    solicitud de privacidad, escríbenos a <LegalMail />.
                </p>
            </LegalSection>

            <LegalSection title="2. Qué datos guardamos">
                <LegalList>
                    <li><strong>Cuenta:</strong> nombre, correo, teléfono si lo agregas, contraseña cifrada o el acceso con Google.</li>
                    <li>
                        <strong>Verificación de creadores:</strong> fecha de nacimiento, foto de tu documento de identidad y una selfie. Solo
                        las revisa el equipo de verificación; nunca se muestran en tu perfil.
                    </li>
                    <li><strong>Contenido:</strong> publicaciones, fotos, videos, audios, historias y lo que guardas en tu bóveda.</li>
                    <li><strong>Mensajes:</strong> las conversaciones entre fans y creadores, incluidos los mensajes enviados por un equipo o una agencia.</li>
                    <li>
                        <strong>Pagos:</strong> pedidos, montos y estados. Si eres creador, los datos de cobro que tú ingresas (datos bancarios,
                        link de pago, billetera USDC, conexión con Mercado Pago). Si pagas por transferencia, el comprobante que subes. No
                        guardamos números de tarjeta: los maneja Mercado Pago.
                    </li>
                    <li><strong>Uso:</strong> visitas, reproducciones y métricas de tus publicaciones, y datos técnicos como el navegador y la dirección IP, para seguridad.</li>
                    <li><strong>Agencias:</strong> quién gestiona cada perfil, el equipo, sus roles y comisiones, y el registro de acciones del equipo.</li>
                </LegalList>
            </LegalSection>

            <LegalSection title="3. Para qué los usamos">
                <LegalList>
                    <li>Crear y mantener tu cuenta y mostrar el contenido a quien tiene acceso.</li>
                    <li>Verificar que los creadores sean mayores de edad y sean quienes dicen ser.</li>
                    <li>Registrar pagos, activar suscripciones y mostrar a cada creador sus ventas.</li>
                    <li>Enviarte avisos de la cuenta, como confirmaciones, pagos pendientes o mensajes nuevos.</li>
                    <li>Prevenir fraudes, filtraciones de contenido y abusos, y atender denuncias.</li>
                    <li>Cumplir obligaciones legales y responder a requerimientos de autoridades.</li>
                </LegalList>
                <p>No usamos tu contenido ni tus mensajes para publicidad ni los vendemos a terceros.</p>
            </LegalSection>

            <LegalSection title="4. Quién puede ver tus datos">
                <LegalList>
                    <li><strong>Otros usuarios:</strong> lo que publicas en tu perfil público. El contenido pagado solo lo ve quien tiene acceso.</li>
                    <li><strong>Creadores:</strong> ven el nombre de usuario de sus fans, lo que compraron y los mensajes que les envían.</li>
                    <li>
                        <strong>Agencias y equipos:</strong> si un creador autoriza a una agencia, las personas de su equipo pueden ver los mensajes
                        y datos del perfil según el rol que tengan.
                    </li>
                    <li>
                        <strong>Proveedores:</strong> usamos servicios externos para operar: alojamiento de servidores, almacenamiento privado de
                        archivos (Cloudflare R2), pagos (Mercado Pago), inicio de sesión con Google y envío de correos. Solo reciben lo necesario
                        para prestar su servicio. Algunos están fuera de Chile; en esos casos exigimos medidas de seguridad equivalentes.
                    </li>
                    <li><strong>Autoridades:</strong> cuando la ley lo exige o ante contenido que involucre a menores o falta de consentimiento.</li>
                </LegalList>
            </LegalSection>

            <LegalSection title="5. Cuánto tiempo los guardamos">
                <LegalList>
                    <li>Mientras tu cuenta esté activa.</li>
                    <li>Al cerrar tu cuenta, borramos tu contenido y tus datos personales, salvo lo que debamos conservar por ley (por ejemplo, registros de pagos) o por una denuncia o investigación en curso.</li>
                    <li>Los documentos de verificación se guardan mientras seas creador y, después, solo el tiempo necesario para responder a denuncias o requerimientos legales.</li>
                </LegalList>
            </LegalSection>

            <LegalSection title="6. Seguridad">
                <p>
                    El contenido se guarda en almacenamiento privado y solo se entrega a quien tiene permiso, mediante enlaces firmados que
                    vencen. Las contraseñas se guardan cifradas. Ningún sistema es infalible: si detectamos un incidente que afecte tus datos, te
                    avisaremos.
                </p>
            </LegalSection>

            <LegalSection title="7. Cookies y almacenamiento del navegador">
                <p>
                    Usamos cookies necesarias para mantener tu sesión iniciada y guardamos en tu navegador preferencias como el tema, la moneda
                    y la confirmación de que eres mayor de edad. No usamos cookies de publicidad.
                </p>
            </LegalSection>

            <LegalSection title="8. Tus derechos">
                <p>
                    Puedes pedir acceso a tus datos, su corrección, su eliminación, una copia para llevarlos a otro servicio, o oponerte a un
                    uso determinado. Escríbenos a <LegalMail /> desde el correo de tu cuenta y te responderemos dentro de los plazos legales.
                    Estos derechos se rigen por la Ley N° 19.628 sobre protección de la vida privada y sus modificaciones, incluida la Ley
                    N° 21.719.
                </p>
            </LegalSection>

            <LegalSection title="9. Menores de edad">
                <p>
                    SimpleFans es solo para mayores de 18 años. No recopilamos datos de menores a sabiendas. Si crees que un menor tiene una
                    cuenta o aparece en algún contenido, denúncialo de inmediato.
                </p>
            </LegalSection>

            <LegalSection title="10. Cambios">
                <p>
                    Si cambiamos esta política, publicaremos la nueva versión con su fecha. Si el cambio es importante, te avisaremos antes.
                </p>
            </LegalSection>
        </LegalLayout>
    );
}
