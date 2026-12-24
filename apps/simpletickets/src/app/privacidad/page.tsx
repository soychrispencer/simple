import { buildSimplePageMetadata } from '@simple/config';
import { Header } from '@/components/layout/header';
import { Footer } from '@/components/layout/footer';

export const metadata = buildSimplePageMetadata('simpletickets', {
    title: 'Política de privacidad',
    description: 'Qué datos usa SimpleTickets para emitir tus entradas y cómo los protege.',
});

export default function PrivacyPage() {
    return (
        <>
            <Header variant="site" />
            <main className="mx-auto max-w-3xl flex-1 px-4 py-12 sm:px-6">
                <h1 className="text-2xl font-semibold text-(--fg)">Política de Privacidad y Protección de Datos</h1>
                <p className="mt-2 text-xs text-(--fg-muted)">Conforme a la Ley N° 21.719 de Protección de Datos Personales (Chile)</p>
                <div className="mt-6 space-y-4 text-sm leading-relaxed text-(--fg-secondary)">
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
            </main>
            <Footer />
        </>
    );
}
