import { createAppOgImage } from '@simple/ui/og-image';

export const alt = 'SimpleSerenatas: Una serenata, sin vueltas.';
export const size = { width: 1200, height: 630 };
export const contentType = 'image/png';

export default function HomeOgImage() {
    return createAppOgImage('simpleserenatas', {
        headline: 'Una serenata, sin vueltas.',
        detail: 'Compara mariachis por comuna y fecha, y reserva en línea.',
    });
}
