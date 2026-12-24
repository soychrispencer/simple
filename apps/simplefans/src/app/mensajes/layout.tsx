import type { ReactNode } from 'react';
import { buildSimplePageMetadata } from '@simple/config';

export const metadata = buildSimplePageMetadata('simplefans', {
    title: 'Mensajes',
    description: 'Tus conversaciones con creadores.',
    index: false,
});

export default function MensajesLayout({ children }: { children: ReactNode }) {
    return children;
}
