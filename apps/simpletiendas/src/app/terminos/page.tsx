import { buildSimplePageMetadata } from '@simple/config';
import { Header } from '@/components/layout/header';
import { Footer } from '@/components/layout/footer';

export const metadata = buildSimplePageMetadata('simpletiendas', {
    title: 'Términos y condiciones',
    description: 'Condiciones de uso de SimpleTiendas para compradores y vendedores.',
});

export default function TerminosPage() {
    return (
        <>
            <Header />
            <main className="mx-auto w-full max-w-3xl flex-1 px-4 py-12">
                <p className="mb-2 text-xs font-semibold tracking-wider text-(--accent-ink) uppercase">
                    SimpleTiendas · Ecosistema Simple
                </p>
                <h1 className="mb-2 text-3xl font-bold tracking-tight">Términos y Condiciones</h1>
                <p className="mb-8 text-xs text-(--fg-muted)">Última actualización: diciembre de 2026</p>

                <div className="space-y-6 text-sm leading-6 text-(--fg-muted)">
                    <section>
                        <h2 className="mb-1.5 text-base font-bold text-(--fg)">1. Modelo 0% Comisión y Cero Custodia</h2>
                        <p>
                            SimpleTiendas opera bajo un modelo de suscripción mensual fija para vendedores (planes Gratis, Pro y Negocios). Simple no cobra comisiones por venta ni intermedia ni retiene fondos de compradores: cada pago se procesa directamente hacia la cuenta Mercado Pago o cuenta bancaria del vendedor verificado.
                        </p>
                    </section>

                    <section>
                        <h2 className="mb-1.5 text-base font-bold text-(--fg)">2. Cuenta Verificada Obligatoria (Política Antifraude)</h2>
                        <p>
                            Para reducir estafas y proteger tanto a compradores como a tiendas, toda compra, pregunta, reseña, favorito, reporte o publicación exige iniciar sesión con una Cuenta Simple con correo verificado. Los cobros por transferencia bancaria directa solo están habilitados para vitrinas que han completado la verificación de RUT (<strong>Sello Tienda Verificada</strong>).
                        </p>
                    </section>

                    <section>
                        <h2 className="mb-1.5 text-base font-bold text-(--fg)">3. Responsabilidad Comercial, Garantías y SERNAC</h2>
                        <p>
                            Cada tienda publicada actúa como proveedor independiente frente al comprador y es responsable de la veracidad de la publicación, stock real, plazos de despacho, derecho a retracto cuando aplique, garantía legal conforme a la Ley N° 19.496 sobre Protección de los Derechos de los Consumidores y emisión de boleta o factura electrónica (SII).
                        </p>
                    </section>

                    <section>
                        <h2 className="mb-1.5 text-base font-bold text-(--fg)">4. Planes, Renovaciones y Cancelación</h2>
                        <p>
                            Las suscripciones de SimpleTiendas pueden contratarse desde el panel de la tienda y se pagan a través de Mercado Pago. Puedes dejar de renovar tu plan en cualquier momento antes del próximo ciclo sin multas ni costos ocultos.
                        </p>
                    </section>

                    <section>
                        <h2 className="mb-1.5 text-base font-bold text-(--fg)">5. Moderación, Reportes y Suspensión</h2>
                        <p>
                            SimpleTiendas podrá ocultar publicaciones o suspender de forma inmediata cualquier cuenta o vitrina que incurra en fraude, suplantación de identidad, solicitud de pagos fuera de los canales registrados o publicación de artículos prohibidos por la ley chilena.
                        </p>
                    </section>

                    <section>
                        <h2 className="mb-1.5 text-base font-bold text-(--fg)">6. Contacto y Reclamos</h2>
                        <p>
                            Para reportar incidencias, disputas entre usuarios o consultas legales, escríbenos a{' '}
                            <a href="mailto:hola@simpleplataforma.app" className="font-semibold text-(--accent-ink) hover:underline">
                                hola@simpleplataforma.app
                            </a>
                            .
                        </p>
                    </section>
                </div>
            </main>
            <Footer />
        </>
    );
}
