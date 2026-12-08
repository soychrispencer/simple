'use client';

import { useEffect, useState } from 'react';
import { IconCopy, IconGift } from '@tabler/icons-react';
import { PanelBlockHeader, PanelButton, PanelCard } from '@simple/ui/panel';
import { fetchAgendaProfile } from '@/lib/agenda-api';

function resolveAppOrigin(): string {
    if (typeof window !== 'undefined' && window.location.origin) return window.location.origin;
    return process.env.NEXT_PUBLIC_APP_URL ?? 'https://simpleagenda.app';
}

function platformReferralUrl(slug: string | null): string {
    const url = new URL(resolveAppOrigin());
    url.searchParams.set('utm_source', 'simpleagenda_panel');
    url.searchParams.set('utm_medium', 'referral');
    url.searchParams.set('utm_campaign', 'professional_recommendation');
    if (slug) url.searchParams.set('ref', slug);
    return url.toString();
}

/** Link para invitar colegas a SimpleAgenda. */
export function AgendaColleagueInviteCard() {
    const [slug, setSlug] = useState<string | null>(null);
    const [copied, setCopied] = useState(false);
    const [copyError, setCopyError] = useState(false);

    useEffect(() => {
        void fetchAgendaProfile().then((profile) => setSlug(profile?.slug ?? null)).catch(() => undefined);
    }, []);

    const url = platformReferralUrl(slug);

    const copy = async () => {
        try {
            await navigator.clipboard.writeText(url);
            setCopyError(false);
            setCopied(true);
            window.setTimeout(() => setCopied(false), 1800);
        } catch {
            setCopyError(true);
        }
    };

    return (
        <PanelCard size="lg" className="space-y-4">
            <div className="flex items-start gap-3">
                <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-(--accent-subtle) text-accent-ink">
                    <IconGift size={20} aria-hidden />
                </span>
                <PanelBlockHeader
                    title="Invita colegas a SimpleAgenda"
                    description="Comparte tu link. Si un colega se registra con él, sabremos que llegó por ti."
                    className="mb-0"
                />
            </div>
            <p className="truncate rounded-xl border border-(--border) bg-(--bg-subtle) px-3 py-2 text-xs text-fg-muted">{url}</p>
            <div className="flex flex-wrap items-center gap-3">
                <PanelButton variant="accent" size="sm" onClick={() => void copy()}>
                    <IconCopy size={14} />
                    {copied ? 'Copiado' : 'Copiar link'}
                </PanelButton>
                {copyError ? <span className="text-xs text-fg-muted">No pudimos copiar. Selecciona el link y cópialo a mano.</span> : null}
            </div>
        </PanelCard>
    );
}
