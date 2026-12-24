import type { ReactNode } from 'react';
import { buildSimplePageMetadata } from '@simple/config';

export const metadata = buildSimplePageMetadata('simpletickets', {
    title: 'Mis entradas',
    description: 'Tus entradas compradas y sus códigos QR.',
    index: false,
});

export default function MisEntradasLayout({ children }: { children: ReactNode }) {
    return children;
}
