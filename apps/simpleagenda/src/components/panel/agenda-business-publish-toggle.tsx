'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
    fetchAgendaAvailability,
    fetchAgendaProfile,
    fetchAgendaServices,
    saveAgendaProfile,
    type AgendaProfile,
} from '@/lib/agenda-api';
import { agendaCanPublish, agendaSetupChecks, buildAgendaSetupSteps, type AgendaSetupChecks } from '@/lib/business-setup';
import { useAgendaVocab } from '@/components/panel/agenda-vocab-context';
import {
    PanelBusinessPublishToggle,
    type PanelBusinessPublishStatus,
    type PanelBusinessPublishRequirement,
} from '@simple/ui/panel';

/** Requisitos para publicar = los mismos pasos de la guía de Inicio (sin el de publicar). */
function getAgendaPublishRequirements(checks: AgendaSetupChecks, clientsLabel: string): PanelBusinessPublishRequirement[] {
    const requirements: PanelBusinessPublishRequirement[] = buildAgendaSetupSteps(checks, clientsLabel)
        .filter((step) => step.id !== 'publicar')
        .map((step) => ({ id: step.id, label: step.label, met: step.complete, href: step.href }));
    if (!checks.hasSlug) {
        requirements.push({ id: 'slug', label: 'Enlace público', met: false, href: '/panel/mi-pagina/diseno#agenda-public-link' });
    }
    return requirements;
}

export function AgendaBusinessPublishToggle() {
    const [loading, setLoading] = useState(true);
    const [publishing, setPublishing] = useState(false);
    const [profile, setProfile] = useState<AgendaProfile | null>(null);
    const vocab = useAgendaVocab();
    const [setup, setSetup] = useState<{ services: Awaited<ReturnType<typeof fetchAgendaServices>>; availability: Awaited<ReturnType<typeof fetchAgendaAvailability>> } | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [loadError, setLoadError] = useState<string | null>(null);

    const load = useCallback(async () => {
        setLoading(true);
        setLoadError(null);
        try {
            const [loaded, services, availability] = await Promise.all([
                fetchAgendaProfile(),
                fetchAgendaServices(),
                fetchAgendaAvailability(),
            ]);
            setProfile(loaded);
            setSetup({ services, availability });
        } catch {
            setProfile(null);
            setSetup(null);
            setLoadError('No pudimos revisar los requisitos. Intenta nuevamente.');
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        void load();
    }, [load]);

    useEffect(() => {
        const handler = () => {
            void load();
        };
        window.addEventListener('simple:agenda-profile-changed', handler);
        window.addEventListener('simple:agenda-setup-changed', handler);
        return () => {
            window.removeEventListener('simple:agenda-profile-changed', handler);
            window.removeEventListener('simple:agenda-setup-changed', handler);
        };
    }, [load]);

    const featureEnabled = Boolean(profile);
    const isPublished = Boolean(profile?.isPublished);
    const checks = useMemo(
        () => agendaSetupChecks(profile, setup?.services ?? [], setup?.availability ?? { alwaysOpen: false, rules: [] } as unknown as Awaited<ReturnType<typeof fetchAgendaAvailability>>),
        [profile, setup],
    );
    const canPublish = featureEnabled && agendaCanPublish(checks);
    const requirements = useMemo(
        () => getAgendaPublishRequirements(checks, vocab.clients),
        [checks, vocab.clients],
    );

    const status: PanelBusinessPublishStatus = !featureEnabled
        ? 'locked'
        : !profile?.displayName?.trim()
          ? 'draft'
          : isPublished
            ? 'public'
            : canPublish
              ? 'paused'
              : 'incomplete';

    async function handleToggle(next: boolean) {
        if (!profile || !featureEnabled) return;
        if (next && !canPublish) return;

        setError(null);
        setPublishing(true);
        const previous = profile.isPublished ?? false;
        setProfile((current) => (current ? { ...current, isPublished: next } : current));

        const response = await saveAgendaProfile({ isPublished: next } as Partial<AgendaProfile>);
        setPublishing(false);

        if (!response.ok) {
            setProfile((current) => (current ? { ...current, isPublished: previous } : current));
            setError(response.error ?? 'No pudimos actualizar la visibilidad.');
            return;
        }

        if (response.profile) {
            setProfile(response.profile);
        }

        window.dispatchEvent(new CustomEvent('simple:agenda-publish-changed', { detail: { isPublished: next } }));
        window.dispatchEvent(new Event('simple:agenda-setup-changed'));
    }

    return (
        <div id="agenda-publish-control" className="scroll-mt-24">
            <PanelBusinessPublishToggle
                checked={isPublished}
                disabled={!profile || !featureEnabled || (!isPublished && !canPublish)}
                loading={loading || publishing}
                status={status}
                onChange={(next) => void handleToggle(next)}
                error={error ?? loadError}
                requirements={!isPublished ? requirements : undefined}
                switchAriaLabel={
                    !profile
                        ? 'Completa tu perfil público para publicar'
                        : !featureEnabled
                          ? 'Completa tu cuenta para publicar'
                          : !canPublish && !isPublished
                            ? 'Completa tu nombre y rubro, un servicio y tu horario para publicar'
                            : isPublished
                              ? 'Pausar perfil público'
                              : 'Mostrar perfil público'
                }
            />
        </div>
    );
}
