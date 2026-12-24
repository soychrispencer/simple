import { createAppOgImage } from '@simple/ui/og-image';

export const alt = 'SimpleFans: Tus fans, tu contenido, 0% de comisión.';
export const size = { width: 1200, height: 630 };
export const contentType = 'image/png';

export default function HomeOgImage() {
    return createAppOgImage('simplefans', {
        headline: 'Tus fans, tu contenido, 0% de comisión.',
        detail: 'Cobras directo a tu cuenta y pagas un plan fijo desde US$9 al mes.',
    });
}
