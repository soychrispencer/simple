import type { ReactNode } from 'react';
import { buildSimplePageMetadata } from '@simple/config';

export const metadata = buildSimplePageMetadata('simpletiendas', {
    title: 'Carrito',
    description: 'Los productos que elegiste, agrupados por tienda.',
    index: false,
});

export default function CarritoLayout({ children }: { children: ReactNode }) {
    return children;
}
