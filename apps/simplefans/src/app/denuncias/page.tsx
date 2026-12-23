import type { Metadata } from 'next';
import Link from 'next/link';
import { LEGAL_CONTACT_EMAIL, LegalLayout, LegalList, LegalMail, LegalSection } from '@/components/legal-layout';

export const metadata: Metadata = {
    title: 'Denuncias y derechos de autor | SimpleFans',
    description: 'Cómo denunciar contenido en SimpleFans y pedir que se retire contenido que te pertenece.',
};

const COPYRIGHT_SUBJECT = encodeURIComponent('Retiro de contenido por derechos de autor');
const URGENT_SUBJECT = encodeURIComponent('URGENTE: menor de edad o contenido sin consentimiento');

export default function DenunciasPage() {
    return (
        <LegalLayout
            title="Denuncias y derechos de autor"
            intro={
                <p>
                    Si algo en SimpleFans te parece ilegal, te involucra sin tu permiso o usa contenido que te pertenece, avísanos. Revisamos
                    todas las denuncias y no le contamos a la persona denunciada quién la hizo.
                </p>
            }
        >
            <LegalSection id="urgente" title="1. Menores de edad o contenido sin consentimiento">
                <p>
                    Es nuestra prioridad. Cuando se denuncia un posible menor o falta de consentimiento desde la plataforma, la publicación se
                    oculta de inmediato mientras la revisamos.
                </p>
                <LegalList>
                    <li>Con cuenta: toca «Denunciar» en la publicación o el perfil y elige el motivo.</li>
                    <li>
                        Sin cuenta, o si eres la persona que aparece: escribe a{' '}
                        <a href={`mailto:${LEGAL_CONTACT_EMAIL}?subject=${URGENT_SUBJECT}`} className="font-semibold underline" style={{ color: 'var(--accent-ink)' }}>
                            {LEGAL_CONTACT_EMAIL}
                        </a>{' '}
                        con el enlace al perfil o la publicación. No adjuntes el contenido.
                    </li>
                    <li>Si un menor está en peligro, avisa también a la policía de tu país.</li>
                </LegalList>
            </LegalSection>

            <LegalSection id="derechos-de-autor" title="2. Contenido que te pertenece">
                <p>
                    Si alguien publicó fotos, videos u otro material tuyo sin permiso, escríbenos a{' '}
                    <a href={`mailto:${LEGAL_CONTACT_EMAIL}?subject=${COPYRIGHT_SUBJECT}`} className="font-semibold underline" style={{ color: 'var(--accent-ink)' }}>
                        {LEGAL_CONTACT_EMAIL}
                    </a>{' '}
                    con:
                </p>
                <LegalList>
                    <li>Tu nombre completo y un correo de contacto.</li>
                    <li>Qué contenido es tuyo y, si existe, dónde lo publicaste originalmente.</li>
                    <li>El enlace exacto al perfil o la publicación en SimpleFans.</li>
                    <li>
                        Una declaración de que eres el titular de los derechos o actúas en su nombre, y de que la información que entregas es
                        verdadera.
                    </li>
                </LegalList>
                <p>
                    Si la solicitud está completa, retiramos el contenido y avisamos al creador. Si el creador cree que se trata de un error,
                    puede responder con la prueba de sus derechos; si es así, podemos volver a publicar el contenido. Las cuentas que publican
                    contenido ajeno de forma reiterada se cierran.
                </p>
            </LegalSection>

            <LegalSection id="otros" title="3. Otros problemas">
                <LegalList>
                    <li>Perfiles falsos o suplantación de identidad.</li>
                    <li>Perfiles de IA que no lo indican.</li>
                    <li>Estafas, cobros por contenido que no se entrega o pagos no reconocidos.</li>
                    <li>Acoso, amenazas o publicación de datos personales.</li>
                </LegalList>
                <p>
                    Usa «Denunciar» en el perfil o la publicación, o escríbenos a <LegalMail />.
                </p>
            </LegalSection>

            <LegalSection id="que-pasa" title="4. Qué pasa después">
                <LegalList>
                    <li>Si escribiste por correo, te respondemos a esa misma dirección.</li>
                    <li>Revisamos el contenido y la cuenta según la <Link href="/contenido" className="underline">Política de contenido</Link>.</li>
                    <li>Podemos ocultar el contenido, advertir, suspender o cerrar la cuenta, y entregar la información a las autoridades cuando corresponda.</li>
                    <li>Las denuncias falsas o hechas para perjudicar a alguien pueden terminar en el cierre de la cuenta de quien las hace.</li>
                </LegalList>
            </LegalSection>
        </LegalLayout>
    );
}
