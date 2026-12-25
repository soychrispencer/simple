import { MarketplaceSiteHeader, type MarketplacePublicLink } from '@simple/marketplace-header';

const publicLinks: MarketplacePublicLink[] = [
    {
        href: '/ventas',
        label: 'Vehículos',
        items: [
            { href: '/ventas', label: 'Explorar todo', description: 'Publicaciones con fotos y videos' },
            { href: '/ventas?section=sale', label: 'Comprar', description: 'Autos, motos y más en venta' },
            { href: '/arriendos', label: 'Arrendar', description: 'Arriendo de vehículos' },
            { href: '/subastas', label: 'Subastas', description: 'Subastas activas' },
        ],
    },
    { href: '/servicios', label: 'Servicios' },
    { href: '/productos', label: 'Productos' },
    {
        href: '/simulador-credito-automotriz',
        label: 'Herramientas',
        items: [
            {
                href: '/simulador-credito-automotriz',
                label: 'Simulador de crédito automotriz',
                description: 'Estima cuota, CAE referencial y capacidad de pago',
            },
            {
                href: '/servicios/venta-asistida',
                label: 'Venta asistida',
                description: 'Publicamos y gestionamos la venta por ti',
            },
        ],
    },
];

export function Header() {
    return <MarketplaceSiteHeader vertical="autos" publicLinks={publicLinks} desktopNavigationAt="lg" />;
}
