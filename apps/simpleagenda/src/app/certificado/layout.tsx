import type { Metadata } from 'next';
import type { ReactNode } from 'react';

export const metadata: Metadata = {
    title: 'Certificado de atención',
    robots: { index: false, follow: false },
};

export default function CertificateLayout({ children }: { children: ReactNode }) {
    return children;
}
