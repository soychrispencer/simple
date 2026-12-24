import { buildSimplePageMetadata } from '@simple/config';

export const metadata = buildSimplePageMetadata('simpletickets', {
    title: 'Organiza tu evento',
    description: 'Vende entradas sin comisión, cobra directo en tu cuenta y controla la puerta desde el celular.',
});

export default function Layout({ children }: { children: React.ReactNode }) {
    return children;
}
