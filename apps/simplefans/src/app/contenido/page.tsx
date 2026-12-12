import type { Metadata } from 'next';
import Link from 'next/link';
import { LegalLayout, LegalList, LegalMail, LegalSection } from '@/components/legal-layout';

export const metadata: Metadata = {
    title: 'Política de contenido | SimpleFans',
    description: 'Qué se puede publicar en SimpleFans, qué está prohibido y cómo moderamos.',
};

export default function ContenidoPage() {
    return (
        <LegalLayout
            title="Política de contenido"
            intro={
                <p>
                    SimpleFans permite contenido para adultos entre personas adultas que dan su consentimiento. Estas reglas existen para
                    proteger a creadores, fans y a cualquier persona que aparezca en el contenido. Incumplirlas puede terminar en el cierre de
                    la cuenta y, en los casos graves, en una denuncia a las autoridades.
                </p>
            }
        >
            <LegalSection title="1. Tolerancia cero">
                <p>Lo siguiente está prohibido siempre. Lo eliminamos, cerramos la cuenta sin aviso y lo informamos a las autoridades:</p>
                <LegalList>
                    <li>
                        <strong>Cualquier contenido sexual o sugerente con menores de 18 años</strong>, o que lo aparente (por vestuario,
                        escenografía, lenguaje o edición), aunque sea dibujado o generado con inteligencia artificial.
                    </li>
                    <li>
                        <strong>Contenido sin consentimiento:</strong> grabaciones ocultas, material filtrado o compartido por venganza, o
                        imágenes de alguien que no autorizó su publicación.
                    </li>
                    <li>
                        <strong>Imitaciones de personas reales</strong> con contenido sexual sin su consentimiento, incluidos los montajes y
                        deepfakes.
                    </li>
                    <li>Violencia sexual real o simulada, incesto, zoofilia, o personas inconscientes o bajo los efectos de drogas.</li>
                    <li>Trata de personas, explotación o cualquier forma de coacción.</li>
                </LegalList>
            </LegalSection>

            <LegalSection title="2. También está prohibido">
                <LegalList>
                    <li>Ofrecer o coordinar encuentros presenciales, servicios sexuales o acompañamiento pagado.</li>
                    <li>Vender o promover drogas, armas u otros productos ilegales.</li>
                    <li>Discursos de odio, acoso, amenazas o la publicación de datos personales de otras personas.</li>
                    <li>Publicar contenido del que no tienes los derechos, incluido el de otros creadores.</li>
                    <li>Engañar a los fans: cobrar por contenido que no se entrega, suplantar identidades o crear perfiles falsos.</li>
                    <li>Spam, enlaces maliciosos o intentos de sacar a los fans de la plataforma para estafarlos.</li>
                </LegalList>
            </LegalSection>

            <LegalSection title="3. Contenido para adultos">
                <LegalList>
                    <li>Solo pueden publicarlo creadores con la identidad verificada.</li>
                    <li>Debe marcarse como +18. Lo que no está marcado debe ser apto para todo público.</li>
                    <li>Antes de ver un perfil o una sección +18, pedimos confirmar que eres mayor de edad.</li>
                    <li>Mercado Pago solo se puede usar para cobrar contenido apto para todo público.</li>
                </LegalList>
            </LegalSection>

            <LegalSection title="4. Otras personas en tu contenido">
                <p>
                    Si en tu contenido aparece otra persona, debe ser mayor de 18 años y haber dado su consentimiento por escrito para aparecer y
                    para que el contenido se publique y venda. Debes guardar una copia de su documento de identidad y de ese consentimiento, y
                    entregárnosla si te la pedimos. Cuando etiquetas a un colaborador en SimpleFans, la publicación queda pendiente hasta que esa
                    persona la apruebe.
                </p>
            </LegalSection>

            <LegalSection title="5. Perfiles con inteligencia artificial">
                <LegalList>
                    <li>Deben identificarse como perfiles de IA. No pueden afirmar que son una persona real.</li>
                    <li>No pueden usar la cara, el cuerpo o la voz de una persona real sin su consentimiento.</li>
                    <li>Las reglas de tolerancia cero también aplican al contenido generado con IA.</li>
                </LegalList>
            </LegalSection>

            <LegalSection title="6. Cómo moderamos">
                <LegalList>
                    <li>Revisamos la identidad de cada creador antes de que pueda publicar contenido +18.</li>
                    <li>Podemos revisar contenido antes o después de publicarse, y retenerlo mientras lo revisamos.</li>
                    <li>
                        Cuando alguien denuncia un posible menor o falta de consentimiento, la publicación se oculta de inmediato hasta que la
                        revisemos.
                    </li>
                    <li>
                        Según la gravedad, podemos ocultar el contenido, advertir, suspender o cerrar la cuenta. Si no estás de acuerdo con una
                        decisión, escríbenos a <LegalMail /> y la revisaremos.
                    </li>
                </LegalList>
            </LegalSection>

            <LegalSection title="7. Cómo denunciar">
                <p>
                    Usa la opción «Denunciar» en la publicación o el perfil, o sigue los pasos de{' '}
                    <Link href="/denuncias" className="underline">Denuncias y derechos de autor</Link>. Si hay un menor en peligro, avisa
                    también a la policía de tu país.
                </p>
            </LegalSection>
        </LegalLayout>
    );
}
