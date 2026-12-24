import { buildSimplePageMetadata } from '@simple/config';
import { StoreFrame } from '@/components/layout/store-frame';

export const metadata = buildSimplePageMetadata('simpletiendas', {
    title: 'Términos y condiciones',
    description: 'Condiciones de uso de SimpleTiendas para compradores y vendedores.',
});

export default function TerminosPage() {
    return (
        <StoreFrame>
            <div className="mx-auto w-full max-w-3xl px-5 pt-3 pb-12 lg:pt-8">
                <h1 className="type-page-title mb-2">Términos y Condiciones</h1>
                <p className="mb-8 text-sm text-(--fg-muted)">Última actualización: diciembre de 2026</p>

                <div className="space-y-8 leading-7 text-(--fg-muted)">
                    <section>
                        <h2 className="mb-2 text-xl font-semibold tracking-tight text-(--fg)">1. Modelo 0% Comisión y Cero Custodia</h2>
                        <p>
                            SimpleTiendas opera bajo un modelo de suscripción mensual fija para vendedores (planes Gratis, Pro y Negocios). Simple no cobra comisiones por venta ni intermedia ni retiene fondos de compradores: cada pago se procesa directamente hacia la cuenta Mercado Pago o cuenta bancaria del vendedor verificado.
                        </p>
                    </section>

                    <section>
                        <h2 className="mb-2 text-xl font-semibold tracking-tight text-(--fg)">2. Cuenta Verificada Obligatoria (Política Antifraude)</h2>
                        <p>
                            Para reducir estafas y proteger tanto a compradores como a tiendas, toda compra, pregunta, reseña, favorito, reporte o publicación exige iniciar sesión con una Cuenta Simple con correo verificado. Los cobros por transferencia bancaria directa solo están habilitados para tiendas que han completado la verificación de RUT (<strong>Sello Tienda Verificada</strong>).
                        </p>
                    </section>

                    <section>
                        <h2 className="mb-2 text-xl font-semibold tracking-tight text-(--fg)">3. Responsabilidad Comercial, Garantías y SERNAC</h2>
                        <p>
                            Cada tienda publicada actúa como proveedor independiente frente al comprador y es responsable de la veracidad de la publicación, stock real, plazos de despacho, derecho a retracto cuando aplique, garantía legal conforme a la Ley N° 19.496 sobre Protección de los Derechos de los Consumidores y emisión de boleta o factura electrónica (SII).
                        </p>
                    </section>

                    <section>
                        <h2 className="mb-2 text-xl font-semibold tracking-tight text-(--fg)">4. Planes, Renovaciones y Cancelación</h2>
                        <p>
                            Las suscripciones de SimpleTiendas pueden contratarse desde el panel de la tienda y se pagan a través de Mercado Pago. Puedes dejar de renovar tu plan en cualquier momento antes del próximo ciclo sin multas ni costos ocultos.
                        </p>
                    </section>

                    <section>
                        <h2 className="mb-2 text-xl font-semibold tracking-tight text-(--fg)">5. Moderación, Reportes y Suspensión</h2>
                        <p>
                            SimpleTiendas podrá ocultar publicaciones o suspender de forma inmediata cualquier cuenta o tienda que incurra en fraude, suplantación de identidad, solicitud de pagos fuera de los canales registrados o publicación de artículos prohibidos por la ley chilena.
                        </p>
                    </section>

                    <section>
                        <h2 className="mb-2 text-xl font-semibold tracking-tight text-(--fg)">6. Contacto y Reclamos</h2>
                        <p>
                            Para reportar incidencias, disputas entre usuarios o consultas legales, escríbenos a{' '}
                            <a href="mailto:hola@simpleplataforma.app" className="font-semibold text-(--accent-ink) hover:underline">
                                hola@simpleplataforma.app
                            </a>
                            .
                        </p>
                    </section>
                </div>
            </div>
        </StoreFrame>
    );
}
