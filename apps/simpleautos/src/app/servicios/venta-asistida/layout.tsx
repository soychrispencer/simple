import { buildSimplePageMetadata } from '@simple/config';

export const metadata = buildSimplePageMetadata('simpleautos', {
    title: 'Venta asistida de autos',
    description: 'Vendemos tu auto por ti: fotos, publicación, contactos y coordinación de visitas.',
});

export default function PageLayout({ children }: { children: React.ReactNode }) {
    return children;
}
