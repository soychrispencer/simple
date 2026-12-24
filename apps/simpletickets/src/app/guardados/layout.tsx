import type { ReactNode } from 'react';
import { buildSimplePageMetadata } from '@simple/config';

export const metadata = buildSimplePageMetadata('simpletickets', {
    title: 'Eventos guardados',
    description: 'Los eventos que guardaste para después.',
    index: false,
});

export default function GuardadosLayout({ children }: { children: ReactNode }) {
    return children;
}
