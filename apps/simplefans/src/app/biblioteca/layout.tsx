import type { ReactNode } from 'react';
import { buildSimplePageMetadata } from '@simple/config';

export const metadata = buildSimplePageMetadata('simplefans', {
    title: 'Biblioteca',
    description: 'El contenido que desbloqueaste.',
    index: false,
});

export default function BibliotecaLayout({ children }: { children: ReactNode }) {
    return children;
}
