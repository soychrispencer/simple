import type { ReactNode } from 'react';
import Link from 'next/link';
import { SiteFrame } from './site-frame';

const LAST_UPDATED = '21 de mayo de 2026';
const CONTACT_EMAIL = 'hola@simpleplataforma.app';

export function legalContactEmail() {
    return CONTACT_EMAIL;
}

export function LegalDocumentLayout({ title, children }: { title: string; children: ReactNode }) {
    return (
        <SiteFrame action={<Link href="/" className="simple-chip">Volver al inicio</Link>}>
            <main className="legal">
                <h1 className="type-page-title">{title}</h1>
                <p className="legal__date">Última actualización: {LAST_UPDATED}</p>
                <article className="simple-card legal__text">{children}</article>
            </main>
        </SiteFrame>
    );
}
