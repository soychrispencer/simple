import type { ReactNode } from 'react';
import { buildSimplePageMetadata } from '@simple/config';

export const metadata = buildSimplePageMetadata('simpletickets', {
    title: 'Preferencias de correo',
    description: 'Elige qué correos quieres recibir.',
    index: false,
});

export default function PreferenciasLayout({ children }: { children: ReactNode }) {
    return children;
}
