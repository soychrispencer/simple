import type { ReactNode } from 'react';
import Link from 'next/link';
import { BrandLogo } from '@simple/ui/brand';
import { FansPublicFooter } from './fans-public-footer';

export const LEGAL_LAST_UPDATED = '6 de diciembre de 2026';
export const LEGAL_CONTACT_EMAIL = 'hola@simpleplataforma.app';

export const LEGAL_LINKS = [
    { href: '/terminos', label: 'Términos' },
    { href: '/privacidad', label: 'Privacidad' },
    { href: '/contenido', label: 'Política de contenido' },
    { href: '/denuncias', label: 'Denuncias y derechos de autor' },
] as const;

export function LegalMail() {
    return (
        <a href={`mailto:${LEGAL_CONTACT_EMAIL}`} className="font-semibold underline text-(--fg)">
            {LEGAL_CONTACT_EMAIL}
        </a>
    );
}

/** Marco común de las páginas legales: logo, índice entre documentos y fecha de vigencia. */
export function LegalLayout({ title, intro, children }: { title: string; intro?: ReactNode; children: ReactNode }) {
    return (
        <div className="min-h-dvh bg-(--bg) text-(--fg)">
            <header className="marketplace-header">
                <div className="container-app flex min-h-[4.25rem] items-center justify-between gap-3 py-2 md:min-h-[4.5rem]">
                    <Link href="/" aria-label="Ir al inicio de SimpleFans">
                        <BrandLogo appId="simplefans" />
                    </Link>
                    <Link href="/" className="simple-chip">
                        Volver
                    </Link>
                </div>
            </header>

            <main className="container-app grid max-w-3xl grid-cols-[minmax(0,1fr)] gap-6 py-4 lg:py-10">
                <nav aria-label="Otros documentos" className="simple-scroll-row -mx-(--container-pad) px-(--container-pad)">
                    {LEGAL_LINKS.map((link) => <Link key={link.href} href={link.href} className="simple-chip">{link.label}</Link>)}
                </nav>
                <div>
                    <h1 className="type-page-title">{title}</h1>
                    <p className="mt-2 text-(--fg-muted)">Desde el {LEGAL_LAST_UPDATED}</p>
                    {intro ? <div className="mt-4 text-lg leading-relaxed">{intro}</div> : null}
                </div>
                <article className="grid gap-8 leading-relaxed">{children}</article>
            </main>

            <FansPublicFooter />
        </div>
    );
}

export function LegalSection({ id, title, children }: { id?: string; title: string; children: ReactNode }) {
    return (
        <section id={id} className="grid scroll-mt-6 gap-3">
            <h2 className="text-xl font-semibold tracking-tight">{title}</h2>
            {children}
        </section>
    );
}

export function LegalList({ children }: { children: ReactNode }) {
    return <ul className="grid list-disc gap-2 pl-5">{children}</ul>;
}
