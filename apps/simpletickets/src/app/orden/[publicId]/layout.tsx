import type { ReactNode } from 'react';
import { buildSimplePageMetadata } from '@simple/config';

export const metadata = buildSimplePageMetadata('simpletickets', {
    title: 'Tu compra',
    description: 'Detalle y estado de tu compra.',
    index: false,
});

export default function OrdenLayout({ children }: { children: ReactNode }) {
    return children;
}
