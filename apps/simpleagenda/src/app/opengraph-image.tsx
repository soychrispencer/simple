import { createAppOgImage } from '@simple/ui/og-image';

export const alt = 'SimpleAgenda: Tu agenda online, siempre al día.';
export const size = { width: 1200, height: 630 };
export const contentType = 'image/png';

export default function HomeOgImage() {
    return createAppOgImage('simpleagenda', {
        headline: 'Tu agenda online, siempre al día.',
        detail: 'Reservas, recordatorios, clientes y pagos para profesionales y negocios.',
    });
}
