import type { Metadata } from 'next';
import Link from 'next/link';
import { LegalLayout, LegalList, LegalMail, LegalSection } from '@/components/legal-layout';

export const metadata: Metadata = {
    title: 'Términos y condiciones | SimpleFans',
    description: 'Condiciones de uso de SimpleFans para creadores, agencias y fans.',
};

export default function TerminosPage() {
    return (
        <LegalLayout
            title="Términos y condiciones"
            intro={
                <p>
                    Estas condiciones regulan el uso de <strong>SimpleFans</strong>, la plataforma del ecosistema Simple para que creadores
                    publiquen contenido y cobren directamente a sus fans. Al crear una cuenta o usar el sitio, aceptas estos términos, la{' '}
                    <Link href="/privacidad" className="underline">Política de privacidad</Link> y la{' '}
                    <Link href="/contenido" className="underline">Política de contenido</Link>.
                </p>
            }
        >
            <LegalSection title="1. Quién presta el servicio">
                <p>
                    SimpleFans es operado por el titular del proyecto Simple Plataforma, con operación en Chile. Puedes escribirnos a <LegalMail />.
                </p>
            </LegalSection>

            <LegalSection title="2. Edad mínima">
                <p>
                    Para usar SimpleFans debes tener <strong>18 años o más</strong> y la edad legal de tu país para ver o publicar contenido
                    para adultos. Si detectamos que una cuenta pertenece a una persona menor de edad, la cerramos de inmediato.
                </p>
            </LegalSection>

            <LegalSection title="3. Cuentas">
                <LegalList>
                    <li>Los datos de tu cuenta deben ser verdaderos y tuyos. Eres responsable de lo que se haga con ella.</li>
                    <li>No puedes vender, prestar ni transferir tu cuenta. Las agencias acceden a un perfil solo con la autorización de su titular.</li>
                    <li>Puedes pedir el cierre de tu cuenta cuando quieras escribiéndonos desde el correo de tu cuenta.</li>
                </LegalList>
            </LegalSection>

            <LegalSection title="4. Creadores">
                <LegalList>
                    <li>
                        Para publicar contenido para adultos debes verificar tu identidad con un documento y una selfie. Hasta que la
                        verificación sea aprobada, solo puedes publicar contenido apto para todo público.
                    </li>
                    <li>
                        Eres responsable de lo que publicas. Declaras que tienes los derechos sobre ese contenido y el consentimiento escrito
                        de todas las personas que aparecen, y que todas son mayores de 18 años. Debes poder acreditarlo si te lo pedimos.
                    </li>
                    <li>
                        Los perfiles creados o asistidos con inteligencia artificial deben indicarlo y no pueden hacerse pasar por una persona
                        real ni ofrecer encuentros presenciales.
                    </li>
                    <li>Debes cumplir la <Link href="/contenido" className="underline">Política de contenido</Link>.</li>
                </LegalList>
            </LegalSection>

            <LegalSection title="5. Planes y cobro a creadores">
                <p>
                    SimpleFans no cobra comisión sobre lo que vendes. El creador paga un plan mensual de software, en dólares
                    estadounidenses: <strong>Starter (US$9)</strong>, <strong>Creator (US$19)</strong> o <strong>Estudio (US$79)</strong>,
                    este último con hasta 5 perfiles. Los precios vigentes son los que se muestran al contratar.
                </p>
                <LegalList>
                    <li>Cada pago activa el plan por 30 días. No hacemos cobros automáticos: para seguir, pagas el periodo siguiente.</li>
                    <li>Los periodos ya pagados no se reembolsan, salvo que la ley aplicable disponga otra cosa.</li>
                    <li>Al vencer el plan tienes unos días de gracia. Si no lo renuevas, el perfil queda pausado hasta que vuelvas a pagar.</li>
                    <li>Te avisaremos con anticipación cualquier cambio de precio.</li>
                </LegalList>
            </LegalSection>

            <LegalSection title="6. Pagos de los fans">
                <p>
                    Los pagos de los fans (suscripciones, propinas, contenido pagado y pedidos especiales) van <strong>directo a las cuentas
                    de cobro del creador</strong>: su cuenta de Mercado Pago, su cuenta bancaria por transferencia, su propio link de pago o
                    su billetera USDC. SimpleFans no recibe ni retiene ese dinero.
                </p>
                <LegalList>
                    <li>Mercado Pago solo está disponible para contenido apto para todo público.</li>
                    <li>
                        En los pagos por transferencia o link, el acceso se activa cuando el creador confirma el pago. Si el creador da acceso
                        provisional y luego rechaza el comprobante, el acceso se retira.
                    </li>
                    <li>
                        Las devoluciones, reclamos y obligaciones tributarias por esas ventas corresponden al creador. Si tienes un problema con
                        un pago, escríbele primero al creador; si no se resuelve, cuéntanos y revisaremos la cuenta.
                    </li>
                    <li>Los pagos en USDC son irreversibles. Revisa la red y la dirección antes de enviar.</li>
                </LegalList>
            </LegalSection>

            <LegalSection title="7. Agencias y equipos">
                <p>
                    Una agencia solo puede gestionar el perfil de un creador si este la autoriza desde su Estudio, y el creador puede quitar ese
                    acceso cuando quiera. La agencia responde por lo que hagan las personas de su equipo. Los acuerdos de comisión entre agencias,
                    creadores y equipos son entre ellos; SimpleFans solo ofrece herramientas para registrarlos.
                </p>
            </LegalSection>

            <LegalSection title="8. Fans">
                <LegalList>
                    <li>El contenido que compras o al que te suscribes es para tu uso personal.</li>
                    <li>
                        Está prohibido descargar, grabar, capturar o compartir contenido pagado sin autorización del creador. El contenido puede
                        llevar una marca de agua que identifica tu cuenta.
                    </li>
                    <li>Trata a los creadores con respeto. El acoso o las amenazas terminan en el cierre de la cuenta.</li>
                </LegalList>
            </LegalSection>

            <LegalSection title="9. Propiedad del contenido">
                <p>
                    El creador conserva la propiedad de su contenido. Al publicarlo, nos da un permiso no exclusivo, gratuito y limitado para
                    guardarlo, procesarlo (por ejemplo, comprimirlo o generar vistas previas difuminadas) y mostrarlo a quienes tienen acceso, solo
                    para prestar el servicio. Ese permiso termina cuando el contenido se elimina, salvo las copias que debamos conservar por ley o
                    por una denuncia en curso. La marca, el diseño y el software de SimpleFans son nuestros.
                </p>
            </LegalSection>

            <LegalSection title="10. Moderación, suspensión y cierre">
                <p>
                    Podemos revisar, ocultar o eliminar contenido y suspender o cerrar cuentas que incumplan estos términos o la Política de
                    contenido, o que pongan en riesgo a otras personas. En casos graves, como contenido con menores o sin consentimiento,
                    actuamos sin aviso previo, conservamos la información necesaria y la entregamos a las autoridades. Si no estás de acuerdo con
                    una decisión, puedes pedir que la revisemos escribiendo a <LegalMail />.
                </p>
            </LegalSection>

            <LegalSection title="11. Responsabilidad">
                <p>
                    SimpleFans es una herramienta para que creadores y fans se relacionen directamente. No somos parte de las ventas entre ellos
                    ni respondemos por el contenido que publican. Trabajamos para que el servicio funcione bien y de forma continua, pero puede
                    tener interrupciones o errores. En lo que la ley permita, nuestra responsabilidad se limita al monto que nos hayas pagado
                    por tu plan en los últimos tres meses.
                </p>
            </LegalSection>

            <LegalSection title="12. Cambios en estos términos">
                <p>
                    Si cambiamos estos términos, publicaremos la nueva versión con su fecha. Si el cambio es importante, te avisaremos antes por
                    correo o dentro de la plataforma. Si sigues usando SimpleFans después, se entiende que lo aceptas.
                </p>
            </LegalSection>

            <LegalSection title="13. Ley aplicable">
                <p>
                    Estos términos se rigen por las leyes de la República de Chile, sin perjuicio de los derechos que te otorgue la ley de
                    protección al consumidor de tu país.
                </p>
            </LegalSection>
        </LegalLayout>
    );
}
