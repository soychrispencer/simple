'use client';

import { useMemo, useState } from 'react';
import {
    PanelBusinessPublishToggle,
    type PanelBusinessPublishStatus,
} from '@simple/ui/panel';
import { serenatasApi } from '@/lib/serenatas-api';
import { useMyMariachi } from '@/hooks/use-my-mariachi';
import { usePublishRequirements } from '@/hooks/use-publish-requirements';
import { canPublishProviderGroup } from '@/lib/provider-group-publish';

export function MiNegocioPublishToggle({ refresh }: { refresh: () => Promise<void> }) {
    const { mariachi, loading, refresh: refreshMariachi } = useMyMariachi();
    const [toggling, setToggling] = useState(false);
    const { requirements, activeServiceCount, businessLegal, loading: requirementsLoading } = usePublishRequirements(mariachi);
    const [error, setError] = useState<string | null>(null);

    const canPublish = useMemo(
        () => (mariachi ? canPublishProviderGroup(mariachi, activeServiceCount, businessLegal) : false),
        [mariachi, activeServiceCount, businessLegal],
    );

    const isPublished = mariachi?.status === 'active';
    const isBusy = loading || toggling || requirementsLoading;

    const status: PanelBusinessPublishStatus = !mariachi
        ? 'incomplete'
        : isPublished
          ? 'public'
          : canPublish
            ? 'paused'
            : 'incomplete';

    async function handleToggle(next: boolean) {
        if (!mariachi) return;
        if (next && !canPublish) return;
        setError(null);
        setToggling(true);
        const response = await serenatasApi.updateProviderGroup(mariachi.id, {
            status: next ? 'active' : 'paused',
        });
        setToggling(false);
        if (!response.ok) {
            setError(response.error ?? 'No pudimos actualizar la visibilidad.');
            return;
        }
        await refreshMariachi();
        await refresh();
    }

    return (
        <PanelBusinessPublishToggle
            checked={isPublished}
            disabled={!mariachi || (!isPublished && !canPublish)}
            loading={isBusy}
            status={status}
            onChange={(next) => void handleToggle(next)}
            error={error}
            requirements={!isPublished ? requirements : undefined}
            switchAriaLabel={
                isPublished
                    ? 'Pausar perfil público'
                    : 'Mostrar perfil público'
            }
        />
    );
}
