import type { Metadata } from 'next';
import type { ReactNode } from 'react';

export const metadata: Metadata = {
    title: 'Mensajes automáticos',
    robots: { index: false, follow: false },
};

export default function AvisosLayout({ children }: { children: ReactNode }) {
    return children;
}
