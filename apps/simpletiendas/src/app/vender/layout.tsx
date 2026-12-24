import type { ReactNode } from 'react';
import { buildSimplePageMetadata } from '@simple/config';

export const metadata = buildSimplePageMetadata('simpletiendas', {
    title: 'Vende en línea',
    description: 'Crea tu tienda, publica tus productos y recibe los pagos directo en tu cuenta.',
});

export default function VenderLayout({ children }: { children: ReactNode }) {
    return children;
}
