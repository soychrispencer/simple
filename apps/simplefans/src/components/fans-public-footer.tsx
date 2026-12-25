import { BrandLogo } from '@simple/ui/brand';
import { MarketplaceFooter } from '@simple/ui/layout';

/**
 * Pie de las páginas públicas: el mismo MarketplaceFooter de SimpleAgenda.
 * Sin "Ecosistema", sin contacto del ecosistema y sin la firma de Artestudio: SimpleFans se presenta por sí sola.
 */
export function FansPublicFooter() {
    return (
        <MarketplaceFooter
            logo={<BrandLogo appId="simplefans" size="lg" wordmark="app" className="header-app-logo" />}
            description="Suscripciones, contenido exclusivo y sesiones 1 a 1. Tus fans te pagan a ti."
            legalNotice="Solo para mayores de 18 años. SimpleFans no retiene tu dinero: cada pago va directo al creador. Fotos ilustrativas de Unsplash."
            copyrightName="SimpleFans"
            platformLinks={[]}
            showContact={false}
            showEcosystemAttribution={false}
            sections={[
                {
                    title: 'Descubre',
                    links: [
                        { label: 'Explorar creadores', href: '/explorar' },
                        { label: 'En vivo', href: '/live' },
                        { label: 'Cuánto ganas', href: '/#creadores' },
                        { label: 'Preguntas', href: '/#faq' },
                    ],
                },
                {
                    title: 'Normas',
                    links: [
                        { label: 'Política de contenido', href: '/contenido' },
                        { label: 'Denuncias y derechos de autor', href: '/denuncias' },
                    ],
                },
            ]}
            legalLinks={[
                { label: 'Términos', href: '/terminos' },
                { label: 'Privacidad', href: '/privacidad' },
            ]}
        />
    );
}
