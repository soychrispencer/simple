import type { ReactNode } from 'react';
import { buildSimplePageMetadata } from '@simple/config';

export const metadata = buildSimplePageMetadata('simplefans', {
    title: 'Agencia',
    description: 'Administra los creadores de tu agencia.',
    index: false,
});

export default function AgenciaLayout({ children }: { children: ReactNode }) {
    return children;
}
