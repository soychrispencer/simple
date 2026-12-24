import type { ReactNode } from 'react';
import { buildSimplePageMetadata } from '@simple/config';

export const metadata = buildSimplePageMetadata('simplefans', {
    title: 'Tu cuenta',
    description: 'Tus datos, suscripciones y pagos.',
    index: false,
});

export default function CuentaLayout({ children }: { children: ReactNode }) {
    return children;
}
