import { createAppOgImage } from '@simple/ui/og-image';

export const alt = 'Hazlo simple.';
export const size = { width: 1200, height: 630 };
export const contentType = 'image/png';

export default function HomeOgImage() {
    return createAppOgImage('simpleplataforma', {
        headline: 'Hazlo simple.',
        detail: 'Agenda, autos, propiedades, tiendas y serenatas. Con una sola cuenta.',
    });
}
