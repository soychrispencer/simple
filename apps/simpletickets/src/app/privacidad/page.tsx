import { buildSimplePageMetadata } from '@simple/config';
import { TicketsPage } from '@/components/layout/tickets-page';

export const metadata = buildSimplePageMetadata('simpletickets', {
    title: 'Política de privacidad',
    description: 'Qué datos usa SimpleTickets para emitir tus entradas y cómo los protege.',
});

export default function PrivacyPage() {
    return (
        <TicketsPage>
            <div className="mx-auto w-full max-w-3xl px-5 pt-3 pb-12 lg:pt-8">
                <h1 className="type-page-title">Política de Privacidad y Protección de Datos</h1>
                <p className="mt-2 text-sm text-(--fg-muted)">Conforme a la Ley N° 21.719 de Protección de Datos Personales (Chile)</p>
                <div className="mt-8 space-y-6 leading-7 text-(--fg-muted)">
                    <p>
                        <strong>1. Datos recolectados:</strong> Para emitir tus entradas digitales, SimpleTickets solicita únicamente nombre, apellido, correo electrónico y teléfono opcional. Los códigos QR no almacenan información personal ni financiera.
                    </p>
                    <p>
                        <strong>2. Finalidad y separación de consentimientos:</strong> Tus datos transaccionales se usan exclusivamente para emitir tus entradas, gestionar el acceso al evento y comunicar cambios o cancelaciones. Solo recibirás comunicaciones promocionales si marcas expresamente la autorización opcional.
                    </p>
                    <p>
                        <strong>3. Responsables del tratamiento:</strong> SimpleTickets actúa como proveedor tecnológico para el organizador del evento. Nunca almacenamos números de tarjetas de crédito o débito; los pagos son procesados directamente por la pasarela externa conectada por el organizador.
                    </p>
                    <p>
                        <strong>4. Derechos ARCOP:</strong> Puedes solicitar acceso, rectificación, cancelación, oposición o portabilidad de tus datos escribiendo a <strong>hola@simpleplataforma.app</strong> o directamente al correo de soporte informado en cada evento.
                    </p>
                </div>
            </div>
        </TicketsPage>
    );
}
