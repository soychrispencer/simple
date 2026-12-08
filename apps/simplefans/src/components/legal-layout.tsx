import type { ReactNode } from 'react';
import Link from 'next/link';
import { BrandLogo } from '@simple/ui/brand';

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
        <a href={`mailto:${LEGAL_CONTACT_EMAIL}`} className="font-semibold underline" style={{ color: 'var(--accent)' }}>
            {LEGAL_CONTACT_EMAIL}
        </a>
    );
}

/** Marco común de las páginas legales: logo, índice entre documentos y fecha de vigencia. */
export function LegalLayout({ title, intro, children }: { title: string; intro?: ReactNode; children: ReactNode }) {
    return (
        <div className="min-h-screen" style={{ background: 'var(--bg)', color: 'var(--fg)' }}>
            <header className="border-b" style={{ borderColor: 'var(--border)', background: 'var(--surface)' }}>
                <div className="mx-auto max-w-3xl px-4 h-14 flex items-center justify-between gap-3">
                    <Link href="/" aria-label="Ir al inicio de SimpleFans">
                        <BrandLogo appId="simplefans" variant="default" size="sm" />
                    </Link>
                    <Link href="/" className="text-xs font-semibold" style={{ color: 'var(--fg-muted)' }}>
                        Volver a SimpleFans
                    </Link>
                </div>
            </header>

            <main className="mx-auto max-w-3xl px-4 py-8 space-y-6">
                <nav aria-label="Documentos legales" className="no-scrollbar flex gap-1.5 overflow-x-auto">
                    {LEGAL_LINKS.map((l) => (
                        <Link
                            key={l.href}
                            href={l.href}
                            className="h-8 shrink-0 rounded-full border px-3 text-[11px] font-bold inline-flex items-center"
                            style={{ borderColor: 'var(--border)', background: 'var(--surface)' }}
                        >
                            {l.label}
                        </Link>
                    ))}
                </nav>

                <div className="space-y-1.5">
                    <h1 className="text-2xl font-extrabold tracking-tight">{title}</h1>
                    <p className="text-xs" style={{ color: 'var(--fg-muted)' }}>Vigente desde el {LEGAL_LAST_UPDATED}</p>
                    {intro ? <div className="text-sm leading-relaxed pt-1">{intro}</div> : null}
                </div>

                <article className="legal-doc text-sm leading-relaxed space-y-4">{children}</article>
            </main>

            <footer className="border-t py-6 text-xs" style={{ borderColor: 'var(--border)', color: 'var(--fg-muted)' }}>
                <div className="mx-auto max-w-3xl px-4 flex flex-wrap gap-x-4 gap-y-2">
                    {LEGAL_LINKS.map((l) => (
                        <Link key={l.href} href={l.href} className="hover:underline">{l.label}</Link>
                    ))}
                    <span>Contacto: {LEGAL_CONTACT_EMAIL}</span>
                </div>
            </footer>
        </div>
    );
}

export function LegalSection({ id, title, children }: { id?: string; title: string; children: ReactNode }) {
    return (
        <section id={id} className="space-y-2 scroll-mt-6">
            <h2 className="text-base font-extrabold pt-2">{title}</h2>
            {children}
        </section>
    );
}

export function LegalList({ children }: { children: ReactNode }) {
    return <ul className="list-disc pl-5 space-y-1.5">{children}</ul>;
}
