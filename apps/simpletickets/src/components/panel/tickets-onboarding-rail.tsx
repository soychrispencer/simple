'use client';

import { useState } from 'react';
import Link from 'next/link';
import { IconCheck, IconCopy, IconExternalLink } from '@tabler/icons-react';
import { PanelBusinessSetupCard, PanelButton, PanelCard, PanelNotice } from '@simple/ui/panel';
import { useTicketsSetup } from '@/hooks/use-tickets-setup';

export function TicketsOnboardingRail({ className = '' }: { className?: string }) {
    const {
        steps,
        billing,
        loading,
        setupComplete,
        publicPath,
        error,
        reload,
    } = useTicketsSetup();
    const [copied, setCopied] = useState(false);

    if (error) {
        return (
            <PanelNotice tone="info" className={className}>
                <div className="flex flex-wrap items-center justify-between gap-2">
                    <p>{error}</p>
                    <PanelButton size="sm" variant="secondary" onClick={() => void reload()}>
                        Reintentar
                    </PanelButton>
                </div>
            </PanelNotice>
        );
    }

    if (loading) return null;

    if (!setupComplete) {
        return (
            <div className={className}>
                <PanelBusinessSetupCard
                    steps={steps}
                    billing={billing}
                    title="Pon en marcha tu productora"
                />
            </div>
        );
    }

    if (!publicPath) return null;

    const fullUrl = typeof window !== 'undefined' ? `${window.location.origin}${publicPath}` : publicPath;

    async function handleCopy() {
        try {
            await navigator.clipboard.writeText(fullUrl);
            setCopied(true);
            window.setTimeout(() => setCopied(false), 2000);
        } catch {
            // ignore clipboard failure
        }
    }

    return (
        <div className={className}>
            <PanelCard size="md">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                    <div className="min-w-0 flex-1 space-y-1.5">
                        <div className="flex items-center gap-2">
                            <span
                                className="inline-flex h-6 w-6 items-center justify-center rounded-full"
                                style={{ background: 'var(--accent-subtle)', color: 'var(--accent-ink)' }}
                            >
                                <IconCheck size={14} />
                            </span>
                            <h2 className="text-base font-semibold text-(--fg)">
                                Tu cartelera ya está lista para vender
                            </h2>
                        </div>
                        <p className="text-sm text-(--fg-muted)">
                            Comparte tu perfil público con todos tus eventos activos y 0% comisión SimpleTickets.
                        </p>
                        <p
                            className="truncate rounded-lg border px-3 py-1.5 font-mono text-xs text-(--fg)"
                            style={{ borderColor: 'var(--border)', background: 'var(--bg-subtle)' }}
                        >
                            {fullUrl}
                        </p>
                    </div>
                    <div className="flex shrink-0 flex-wrap gap-2">
                        <PanelButton type="button" variant="secondary" size="sm" onClick={() => void handleCopy()}>
                            {copied ? <IconCheck size={14} /> : <IconCopy size={14} />}
                            {copied ? 'Copiado' : 'Copiar link'}
                        </PanelButton>
                        <Link href={publicPath} target="_blank">
                            <PanelButton type="button" variant="primary" size="sm">
                                <IconExternalLink size={14} />
                                Ver cartelera
                            </PanelButton>
                        </Link>
                    </div>
                </div>
            </PanelCard>
        </div>
    );
}
