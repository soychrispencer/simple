import { createAppOgImage } from '@simple/ui/og-image';

export const alt = 'SimpleTiendas: Compra directo a tiendas chilenas.';
export const size = { width: 1200, height: 630 };
export const contentType = 'image/png';

export default function HomeOgImage() {
    return createAppOgImage('simpletiendas', {
        headline: 'Compra directo a tiendas chilenas.',
        detail: 'Sin comisión por venta: pagas directo a cada tienda.',
    });
}
