import type { ReactNode } from 'react';
import { buildSimplePageMetadata } from '@simple/config';

export const metadata = buildSimplePageMetadata('simplefans', {
    title: 'En vivo',
    description: 'Transmisiones de creadores en SimpleFans.',
    index: false,
});

export default function LiveLayout({ children }: { children: ReactNode }) {
    return children;
}
