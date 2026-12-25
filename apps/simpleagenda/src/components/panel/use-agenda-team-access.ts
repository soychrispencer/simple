'use client';

import { useEffect, useState } from 'react';
import { fetchCurrentAccountContext } from '@simple/utils';
import { fetchSubscriptionCatalog } from '@/lib/payments';

export type AgendaTeamAccess = {
    /** La cuenta activa es de un centro o empresa (puede tener equipo). */
    isBusinessAccount: boolean;
    /** El plan Negocios está activo en esta cuenta. */
    hasBusinessPlan: boolean;
    /** Trabaja en el equipo de otra persona. */
    isAgent: boolean;
};

let cached: AgendaTeamAccess | null = null;
let pending: Promise<AgendaTeamAccess> | null = null;

async function loadTeamAccess(): Promise<AgendaTeamAccess> {
    const [context, catalog] = await Promise.all([
        fetchCurrentAccountContext().catch(() => null),
        fetchSubscriptionCatalog().catch(() => null),
    ]);
    return {
        isAgent: context?.account?.isPersonal === false && context.memberships.find((item) => item.isDefault)?.role === 'agent',
        isBusinessAccount: context?.account?.isPersonal === false,
        hasBusinessPlan: catalog?.currentSubscription?.planId === 'enterprise' && catalog.currentSubscription.status === 'active',
    };
}

/** Si la cuenta puede ver «Equipo»: solo centros o quienes tienen el plan Negocios. Null mientras carga. */
export function useAgendaTeamAccess(): AgendaTeamAccess | null {
    const [access, setAccess] = useState<AgendaTeamAccess | null>(cached);
    useEffect(() => {
        if (cached) return;
        let active = true;
        pending ??= loadTeamAccess();
        void pending.then((value) => {
            cached = value;
            if (active) setAccess(value);
        }).catch(() => {
            pending = null;
        });
        return () => { active = false; };
    }, []);
    return access;
}

export function canSeeAgendaTeam(access: AgendaTeamAccess | null): boolean {
    return Boolean(access && (access.isBusinessAccount || access.hasBusinessPlan));
}
