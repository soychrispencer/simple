import { buildSimplePageMetadata } from '@simple/config';

export const metadata = buildSimplePageMetadata('simplepropiedades', {
    title: 'Descubre propiedades en video',
    description: 'Recorre casas, departamentos y proyectos en video, y guarda los que te gusten.',
});

export default function PageLayout({ children }: { children: React.ReactNode }) {
    return children;
}
