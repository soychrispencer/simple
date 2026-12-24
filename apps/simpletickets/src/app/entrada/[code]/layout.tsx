import type { ReactNode } from 'react';
import { buildSimplePageMetadata } from '@simple/config';

export const metadata = buildSimplePageMetadata('simpletickets', {
    title: 'Tu entrada',
    description: 'Entrada digital con código QR.',
    index: false,
});

export default function EntradaLayout({ children }: { children: ReactNode }) {
    return children;
}
