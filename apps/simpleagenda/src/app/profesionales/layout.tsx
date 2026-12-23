import { buildSimplePageMetadata } from '@simple/config';

export const metadata = buildSimplePageMetadata('simpleagenda', {
    title: 'Profesionales con hora disponible',
    description: 'Busca profesionales por rubro, comuna o atención online y reserva tu hora en línea.',
    image: '/hero/reserva-online-confirmada.png',
});

export default function PageLayout({ children }: { children: React.ReactNode }) {
    return children;
}
