import Link from 'next/link';
import { getSimpleBrandArtwork, type SimpleAppId } from '@simple/config';

/** Símbolo de una app. */
export function AppGlyph({ appId, className }: { appId: SimpleAppId; className: string }) {
    return (
        <svg
            aria-hidden="true"
            viewBox="0 0 64 64"
            className={className}
            dangerouslySetInnerHTML={{ __html: getSimpleBrandArtwork(appId).full }}
        />
    );
}

/** Logo de Simple: el mismo en la portada y en las páginas legales. */
export function HomeLogo() {
    return (
        <Link href="/" className="flex shrink-0 items-center gap-2.5" aria-label="Simple, ir al inicio">
            <span className="home-mark flex h-9 w-9 items-center justify-center rounded-button">
                <AppGlyph appId="simpleplataforma" className="h-7 w-7" />
            </span>
            <span className="font-display text-xl font-bold tracking-tight text-fg">Simple</span>
        </Link>
    );
}
