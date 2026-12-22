'use client';

import { useState } from 'react';
import Link from 'next/link';
import { IconCheck, IconCopy, IconExternalLink } from '@tabler/icons-react';
import { PanelBusinessSetupCard, PanelButton, PanelCard, PanelNotice } from '@simple/ui/panel';
import { WhatsAppClickButton } from '@/components/whatsapp-click-button';
import { useAgendaBusinessSetup } from '@/hooks/use-agenda-business-setup';

type Props = {
    className?: string;
};

export function AgendaOnboardingRail({ className = '' }: Props) {
    const {
        steps,
        billing,
        loading,
        setupComplete,
        isPublished,
        publicUrl,
        displayName,
        error,
        reload,
    } = useAgendaBusinessSetup();
    const [copied, setCopied] = useState(false);

    if (error) {
        return <PanelNotice tone="info" className={className}>
            <p>{error}</p>
            <PanelButton onClick={() => void reload()}>Reintentar</PanelButton>
        </PanelNotice>;
    }

    if (loading || !billing) {
        return null;
    }

    if (!setupComplete) {
        const readyToBookManually = steps
            .filter((step) => step.id === 'servicios' || step.id === 'horarios')
            .every((step) => step.complete);
        return (
            <div className={className}>
                <PanelBusinessSetupCard
                    steps={steps}
                    billing={billing}
                    title={readyToBookManually ? 'Listo para agendar hoy' : 'Pon tu agenda en marcha en 3 pasos'}
                />
                {readyToBookManually && (
                    <div
                        className="mt-2.5 flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5 text-xs"
                        style={{ borderColor: 'var(--border)', background: 'var(--bg-subtle)' }}
                    >
                        <span className="text-fg-secondary">
                            Ya tienes servicio y horario listos: puedes agendar citas manualmente sin esperar a publicar tu página.
                        </span>
                        <Link href="/panel/agenda?new=1">
                            <PanelButton type="button" variant="secondary" size="sm">
                                Ir a agendar
                            </PanelButton>
                        </Link>
                    </div>
                )}
            </div>
        );
    }

    if (!isPublished || !publicUrl) {
        return null;
    }

    const shareMessage = [
        displayName ? `Reserva con ${displayName}` : 'Reserva tu cita',
        publicUrl,
    ].join('\n');

    const handleCopy = async () => {
        try {
            await navigator.clipboard.writeText(publicUrl);
            setCopied(true);
            window.setTimeout(() => setCopied(false), 2000);
        } catch {
            // ignore
        }
    };

    return (
        <div className={className}>
            <PanelCard size="md">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                    <div className="min-w-0 flex-1 space-y-2">
                        <div className="flex flex-wrap items-center gap-2">
                            <span
                                className="inline-flex h-6 w-6 items-center justify-center rounded-full"
                                style={{ background: 'var(--accent-subtle)', color: 'var(--accent-ink)' }}
                            >
                                <IconCheck size={14} />
                            </span>
                            <h2 className="text-base font-semibold text-(--fg)">
                                Tu link ya puede recibir citas
                            </h2>
                        </div>
                        <p className="text-sm text-fg-muted">
                            Compártelo por WhatsApp o redes. Los recordatorios automáticos van por email.
                        </p>
                        <p
                            className="truncate rounded-lg border px-3 py-2 font-mono text-xs text-(--fg)"
                            style={{ borderColor: 'var(--border)', background: 'var(--bg-subtle)' }}
                        >
                            {publicUrl}
                        </p>
                    </div>
                    <div className="flex shrink-0 flex-wrap gap-2">
                        <PanelButton type="button" variant="secondary" size="sm" onClick={() => void handleCopy()}>
                            {copied ? <IconCheck size={14} /> : <IconCopy size={14} />}
                            {copied ? 'Copiado' : 'Copiar link'}
                        </PanelButton>
                        <WhatsAppClickButton
                            phone={null}
                            message={shareMessage}
                            label="WhatsApp"
                            className="px-3 py-2"
                        />
                        <Link href={publicUrl} target="_blank" rel="noreferrer">
                            <PanelButton type="button" variant="secondary" size="sm">
                                <IconExternalLink size={14} />
                                Ver perfil
                            </PanelButton>
                        </Link>
                    </div>
                </div>
            </PanelCard>
        </div>
    );
}
