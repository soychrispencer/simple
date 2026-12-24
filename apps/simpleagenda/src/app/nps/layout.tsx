import type { ReactNode } from 'react';
import { buildSimplePageMetadata } from '@simple/config';

export const metadata = buildSimplePageMetadata('simpleagenda', {
    title: 'Califica tu atención',
    description: 'Cuéntale a tu profesional cómo fue tu experiencia.',
    index: false,
});

export default function NpsLayout({ children }: { children: ReactNode }) {
    return children;
}
