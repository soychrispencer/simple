import { createAppOgImage } from '@simple/ui/og-image';

export const alt = 'SimpleTickets: Vende entradas sin comisión.';
export const size = { width: 1200, height: 630 };
export const contentType = 'image/png';

export default function HomeOgImage() {
    return createAppOgImage('simpletickets', {
        headline: 'Vende entradas sin comisión.',
        detail: 'Crea tu evento, cobra directo en tu Mercado Pago y valida en la puerta.',
    });
}
