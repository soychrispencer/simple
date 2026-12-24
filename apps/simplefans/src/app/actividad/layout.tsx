import type { ReactNode } from 'react';
import { buildSimplePageMetadata } from '@simple/config';

export const metadata = buildSimplePageMetadata('simplefans', {
    title: 'Actividad',
    description: 'Tus avisos y novedades.',
    index: false,
});

export default function ActividadLayout({ children }: { children: ReactNode }) {
    return children;
}
