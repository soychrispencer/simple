import { createAppOgImage } from '@simple/ui/og-image';

export const alt = 'Simple: Apps para lo de todos los días.';
export const size = { width: 1200, height: 630 };
export const contentType = 'image/png';

export default function HomeOgImage() {
    return createAppOgImage('simpleplataforma', {
        headline: 'Apps para lo de todos los días.',
        detail: 'Agenda, autos, propiedades, serenatas y creadores. Con una sola cuenta.',
    });
}
