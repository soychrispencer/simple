import { createAppOgImage } from '@simple/ui/og-image';

export const alt = 'SimplePropiedades: Compra y arrienda propiedades en Chile.';
export const size = { width: 1200, height: 630 };
export const contentType = 'image/png';

export default function HomeOgImage() {
    return createAppOgImage('simplepropiedades', {
        headline: 'Compra y arrienda propiedades en Chile.',
        detail: 'Casas, departamentos y proyectos, con contacto directo.',
    });
}
