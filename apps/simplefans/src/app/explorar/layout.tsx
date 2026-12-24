import type { ReactNode } from 'react';
import { buildSimplePageMetadata } from '@simple/config';

export const metadata = buildSimplePageMetadata('simplefans', {
    title: 'Explorar creadores',
    description: 'Descubre creadores y suscríbete a su contenido en SimpleFans.',
});

export default function ExplorarLayout({ children }: { children: ReactNode }) {
    return children;
}
