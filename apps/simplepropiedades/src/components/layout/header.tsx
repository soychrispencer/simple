import { MarketplaceSiteHeader, type MarketplacePublicLink } from '@simple/marketplace-header';

const publicLinks: MarketplacePublicLink[] = [
    {
        href: '/ventas',
        label: 'Propiedades',
        items: [
            { href: '/ventas', label: 'Comprar', description: 'Casas, deptos y terrenos en venta' },
            { href: '/arriendos', label: 'Arrendar', description: 'Arriendos disponibles' },
            { href: '/proyectos', label: 'Proyectos', description: 'Inversión desde plano' },
            { href: '/alianzas-inmobiliarias', label: 'Para inmobiliarias', description: 'Publicación y comercialización en alianza' },
        ],
    },
    { href: '/servicios', label: 'Servicios' },
    { href: '/productos', label: 'Productos' },
    {
        href: '/simulador-hipotecario',
        label: 'Herramientas',
        items: [
            {
                href: '/simulador-hipotecario',
                label: 'Simulador de crédito hipotecario',
                description: 'Estima dividendo, CAE referencial y capacidad de pago',
            },
            {
                href: '/servicios/venta-asistida',
                label: 'Gestión para propietarios',
                description: 'Publicación, atención de interesados y apoyo al cierre',
            },
        ],
    },
    { href: '/descubre', label: 'Descubre', isNew: true },
];

export function Header() {
    return <MarketplaceSiteHeader vertical="propiedades" publicLinks={publicLinks} desktopNavigationAt="xl" />;
}
