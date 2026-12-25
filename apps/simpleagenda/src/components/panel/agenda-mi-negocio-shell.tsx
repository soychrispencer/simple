'use client';

import type { ComponentProps } from 'react';
import { PanelMiNegocioLoading, PanelMiNegocioShell, type PanelBusinessTab } from '@simple/ui/panel';
import { businessTabs } from '@/components/panel/panel-section-tabs';
import { canSeeAgendaTeam, useAgendaTeamAccess } from '@/components/panel/use-agenda-team-access';

type SharedProps = { activeKey: PanelBusinessTab['key'] };
type ShellProps = Omit<ComponentProps<typeof PanelMiNegocioShell>, 'publishToggle' | 'tabs' | 'title' | 'activeKey'> & SharedProps;
type LoadingProps = Omit<ComponentProps<typeof PanelMiNegocioLoading>, 'publishToggle' | 'tabs' | 'title' | 'activeKey'> & SharedProps;

/** «Equipo» es del plan Negocios, y quien trabaja en un equipo solo edita su página. */
function useBusinessTabs(activeKey: PanelBusinessTab['key']) {
    const access = useAgendaTeamAccess();
    if (access?.isAgent) return businessTabs.filter((tab) => tab.key === 'apariencia');
    return canSeeAgendaTeam(access) || activeKey === 'equipo' ? businessTabs : businessTabs.filter((tab) => tab.key !== 'equipo');
}

export function AgendaMiNegocioShell(props: ShellProps) {
    return <PanelMiNegocioShell {...props} tabs={useBusinessTabs(props.activeKey)} />;
}

export function AgendaMiNegocioLoading(props: LoadingProps) {
    return <PanelMiNegocioLoading {...props} title="Mi negocio" tabs={useBusinessTabs(props.activeKey)} />;
}
