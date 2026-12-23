import { buildSimplePageMetadata } from '@simple/config';

export const metadata = buildSimplePageMetadata('simpleagenda', {
    title: 'Tu cita',
    description: 'Revisa, cambia o cancela tu cita.',
    image: '/hero/compartir-simpleagenda.jpg',
    index: false,
});

export default function PageLayout({ children }: { children: React.ReactNode }) {
    return children;
}
