import type { ReactNode } from 'react';
import { buildSimplePageMetadata } from '@simple/config';

export const metadata = buildSimplePageMetadata('simpletiendas', {
    title: 'Tiendas',
    description: 'Conoce las tiendas publicadas en SimpleTiendas y compra directo a quien vende.',
});

export default function TiendasLayout({ children }: { children: ReactNode }) {
    return children;
}
