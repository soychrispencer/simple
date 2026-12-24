import type { ReactNode } from 'react';
import { buildSimplePageMetadata } from '@simple/config';

export const metadata = buildSimplePageMetadata('simplepropiedades', {
    title: 'Acceso a tu cuenta',
    description: 'Confirma tu correo o cambia tu contraseña.',
    index: false,
});

export default function AuthLayout({ children }: { children: ReactNode }) {
    return children;
}
