import { buildSimplePageMetadata } from '@simple/config';

export const metadata = buildSimplePageMetadata('simplepropiedades', {
    title: 'Venta y arriendo asistido',
    description: 'Te ayudamos a vender o arrendar tu propiedad: publicación, contactos y coordinación de visitas.',
});

export default function PageLayout({ children }: { children: React.ReactNode }) {
    return children;
}
