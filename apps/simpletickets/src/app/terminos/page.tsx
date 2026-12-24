import { buildSimplePageMetadata } from '@simple/config';
import { Header } from '@/components/layout/header';
import { Footer } from '@/components/layout/footer';

export const metadata = buildSimplePageMetadata('simpletickets', {
    title: 'Términos y condiciones',
    description: 'Condiciones de uso de SimpleTickets para compradores y organizadores.',
});

export default function TermsPage() {
    return (
        <>
            <Header variant="site" />
            <main className="mx-auto max-w-3xl flex-1 px-4 py-12 sm:px-6">
                <h1 className="text-2xl font-semibold text-(--fg)">Términos y Condiciones de Compra y Uso</h1>
                <p className="mt-2 text-xs text-(--fg-muted)">Información de transparencia al consumidor (Ley N° 19.496)</p>
                <div className="mt-6 space-y-4 text-sm leading-relaxed text-(--fg-secondary)">
                    <p>
                        <strong>1. Rol de SimpleTickets:</strong> SimpleTickets provee la infraestructura tecnológica para que organizadores independientes publiquen eventos, vendan entradas sin comisión de plataforma y validen accesos mediante QR.
                    </p>
                    <p>
                        <strong>2. Responsabilidad del evento:</strong> El organizador identificado en la página de cada evento es responsable de su producción, fecha, recinto, aforo, condiciones de ingreso, cambios de programación y cumplimiento tributario.
                    </p>
                    <p>
                        <strong>3. Precio transparente y pagos directos:</strong> El precio total informado en el checkout incluye 0% de comisión de SimpleTickets. Los fondos pagados ingresan directamente a la cuenta de pasarela del organizador.
                    </p>
                    <p>
                        <strong>4. Cambios, cancelaciones y devoluciones:</strong> Ante cancelaciones o modificaciones sustanciales aplican los derechos legales del consumidor y la política informada por cada organizador antes de comprar.
                    </p>
                </div>
            </main>
            <Footer />
        </>
    );
}
