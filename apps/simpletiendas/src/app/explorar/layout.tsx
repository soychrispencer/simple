import type { ReactNode } from 'react';
import { buildSimplePageMetadata } from '@simple/config';

export const metadata = buildSimplePageMetadata('simpletiendas', {
    title: 'Explorar productos',
    description: 'Busca productos de tiendas chilenas por categoría, precio y región, y compra directo a quien vende.',
});

export default function ExplorarLayout({ children }: { children: ReactNode }) {
    return children;
}
