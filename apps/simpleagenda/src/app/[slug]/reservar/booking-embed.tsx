'use client';

import { useEffect, useRef } from 'react';
import { OperatorSiteThemeShell } from '@simple/ui/operator-site';
import {
    normalizeOperatorSiteColorMode,
    parseOperatorSiteAccent,
} from '@simple/utils';
import BookingFlow from '../BookingFlow';
import type { AgendaPublicProfile } from '../agenda-public-site';

const AGENDA_ACCENT = {
    light: 'var(--agenda-green, #002E32)',
    dark: 'var(--agenda-lime, #B8DB3A)',
    lightInk: 'var(--agenda-green, #002E32)',
    darkInk: 'var(--agenda-lime, #B8DB3A)',
    lightContrast: 'var(--agenda-white, #FFFFFF)',
    darkContrast: 'var(--agenda-green, #002E32)',
};

/** Solo el flujo de reserva, para insertarlo en la web del profesional. */
export function AgendaBookingEmbed({ profile }: { profile: AgendaPublicProfile }) {
    const rootRef = useRef<HTMLDivElement>(null);
    const accentColor = profile.appearance?.accentColor;
    const preset = parseOperatorSiteAccent(accentColor).preset;
    const hasCustomAccent = preset !== 'auto' && preset !== 'teal';

    // Le avisa a la web que lo inserta cuánto mide, para ajustar el alto del iframe.
    useEffect(() => {
        const node = rootRef.current;
        if (!node || window.parent === window) return;
        const notify = () => window.parent.postMessage({ type: 'simpleagenda:height', height: Math.ceil(node.scrollHeight) }, '*');
        const observer = new ResizeObserver(notify);
        observer.observe(node);
        notify();
        return () => observer.disconnect();
    }, []);

    return (
        <OperatorSiteThemeShell
            slug={profile.slug}
            layout="booking"
            defaultColorMode={normalizeOperatorSiteColorMode(profile.appearance?.colorMode)}
            accentColor={hasCustomAccent ? accentColor : undefined}
            accentFallback={AGENDA_ACCENT}
        >
            <div ref={rootRef} className="mx-auto w-full max-w-xl px-4 py-5">
                <p className="mb-4 text-base font-semibold" style={{ color: 'var(--os-fg, var(--fg))' }}>
                    Reserva con {profile.displayName}
                </p>
                <BookingFlow profile={profile} hasCustomAccent={hasCustomAccent} />
                <p className="mt-5 text-center text-xs" style={{ color: 'var(--os-muted, var(--fg-muted))' }}>
                    <a href={`/${profile.slug}`} target="_blank" rel="noopener" className="underline underline-offset-2">
                        Ver página completa
                    </a>
                    {' · '}Reservas con SimpleAgenda
                </p>
            </div>
        </OperatorSiteThemeShell>
    );
}
