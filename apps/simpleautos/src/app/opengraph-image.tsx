import { createAppOgImage } from '@simple/ui/og-image';

export const alt = 'SimpleAutos: Compra y vende autos en Chile.';
export const size = { width: 1200, height: 630 };
export const contentType = 'image/png';

export default function HomeOgImage() {
    return createAppOgImage('simpleautos', {
        headline: 'Compra y vende autos en Chile.',
        detail: 'Venta, arriendo y subastas de vehículos, con contacto directo.',
    });
}
