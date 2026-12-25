'use client';

import type { ReactNode } from 'react';
import { PanelAccountShell, type PanelAccountTab } from '@simple/ui/panel';
import { accountTabs } from '@/components/panel/panel-section-tabs';
import { useAgendaTeamAccess } from '@/components/panel/use-agenda-team-access';

/** El plan y las conexiones del negocio los administra el dueño. */
export function useAgendaAccountTabs(): PanelAccountTab[] {
    const access = useAgendaTeamAccess();
    return access?.isAgent ? accountTabs.filter((tab) => tab.key !== 'plan' && tab.key !== 'integraciones') : accountTabs;
}

export function AgendaSettingsShell({ activeKey, description, children }: {
    activeKey: PanelAccountTab['key'];
    description?: ReactNode;
    children: ReactNode;
}) {
    return <PanelAccountShell tabs={useAgendaAccountTabs()} activeKey={activeKey} description={description}>{children}</PanelAccountShell>;
}
