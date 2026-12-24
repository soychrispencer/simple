import { buildSimplePageMetadata } from '@simple/config';
import { StoreFrame } from '@/components/layout/store-frame';

export const metadata = buildSimplePageMetadata('simpletiendas', {
    title: 'Política de privacidad',
    description: 'Qué datos usa SimpleTiendas y cómo los protege.',
});

export default function PrivacidadPage() {
    return (
        <StoreFrame>
            <div className="mx-auto w-full max-w-3xl px-5 pt-3 pb-12 lg:pt-8">
                <h1 className="type-page-title mb-2">Política de Privacidad y Datos Personales</h1>
                <p className="mb-8 text-sm text-(--fg-muted)">Última actualización: diciembre de 2026</p>

                <div className="space-y-8 leading-7 text-(--fg-muted)">
                    <section>
                        <h2 className="mb-2 text-xl font-semibold tracking-tight text-(--fg)">1. Datos que recopilamos y finalidad</h2>
                        <p>
                            En cumplimiento con la normativa chilena de protección de datos personales (Ley N° 21.719), SimpleTiendas recopila únicamente la información necesaria para autenticar cuentas, prevenir fraudes, gestionar compras/despachos y enviarte alertas operativas o de favoritos que tú actives.
                        </p>
                    </section>

                    <section>
                        <h2 className="mb-2 text-xl font-semibold tracking-tight text-(--fg)">2. Pagos e integración con Mercado Pago</h2>
                        <p>
                            Las credenciales de cobro de cada tienda se vinculan mediante OAuth oficial de Mercado Pago y pueden revocarse en cualquier momento desde el panel. Simple nunca almacena números de tarjeta ni códigos de seguridad de los compradores.
                        </p>
                    </section>

                    <section>
                        <h2 className="mb-2 text-xl font-semibold tracking-tight text-(--fg)">3. Cookies y analítica</h2>
                        <p>
                            Utilizamos cookies esenciales para mantener tu sesión verificada, tu bolsa de compras y tu comuna de despacho. Cuando el servicio tiene analítica de campañas habilitada, medimos eventos agregados de navegación y conversión para mejorar la experiencia y el descubrimiento de tiendas.
                        </p>
                    </section>

                    <section>
                        <h2 className="mb-2 text-xl font-semibold tracking-tight text-(--fg)">4. Compartición estrictamente necesaria</h2>
                        <p>
                            Al confirmar un pedido, compartimos tus datos de contacto y dirección únicamente con la tienda elegida para que pueda coordinar el despacho, el retiro y emitir tu boleta o factura electrónica. No vendemos bases de datos a terceros.
                        </p>
                    </section>

                    <section>
                        <h2 className="mb-2 text-xl font-semibold tracking-tight text-(--fg)">5. Tus derechos (Acceso, Rectificación, Supresión y Oposición)</h2>
                        <p>
                            Puedes actualizar tus datos directamente en <strong>Mi cuenta</strong> dentro del panel, o solicitar la exportación o eliminación de tu cuenta y datos personales escribiendo a{' '}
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
