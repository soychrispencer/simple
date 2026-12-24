import type { ReactNode } from 'react';
import Link from 'next/link';
import { getSimpleBrandArtwork } from '@simple/config';
import { ThemeSwitch } from './theme-switch';

const LINKS = [
    { href: '/terminos', label: 'Términos' },
    { href: '/privacidad', label: 'Privacidad' },
    { href: '/eliminacion-de-datos', label: 'Eliminación de datos' },
];

/** Encabezado y pie de Simple: los mismos en la portada y en las páginas legales. */
export function SiteFrame({ action, children }: { action: ReactNode; children: ReactNode }) {
    return (
        <div className="site-wrap">
            <header className="site-header">
                <Link href="/" className="site-mark" aria-label="Simple, ir al inicio">
                    <svg aria-hidden="true" viewBox="8 8 50 46" dangerouslySetInnerHTML={{ __html: getSimpleBrandArtwork('simpleplataforma').full }} />
                </Link>
                {action}
            </header>

            {children}

            <footer className="site-footer">
                <p>
                    © {new Date().getFullYear()} Simple. Desarrollado por{' '}
                    <a href="https://www.artestudio.cl" target="_blank" rel="noopener noreferrer">Artestudio</a>
                </p>
                <nav aria-label="Información legal">
                    {LINKS.map((link) => <Link key={link.href} href={link.href}>{link.label}</Link>)}
                    <a href="https://admin.simpleplataforma.app" rel="nofollow">Administración</a>
                </nav>
                <ThemeSwitch />
            </footer>
        </div>
    );
}
