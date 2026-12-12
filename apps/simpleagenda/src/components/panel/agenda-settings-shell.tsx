'use client';

import type { ReactNode } from 'react';
import { PanelSettingsShell } from '@simple/ui/panel';
import { accountSectionTabs, settingsTabs } from '@/components/panel/panel-section-tabs';
import { canSeeAgendaTeam, useAgendaTeamAccess } from '@/components/panel/use-agenda-team-access';

/** Configuración única: lo del negocio y lo de tu cuenta, en dos bloques. */
export const AGENDA_SETTINGS_GROUPS = [
    { label: 'Tu negocio', items: settingsTabs },
    { label: 'Tu cuenta', items: accountSectionTabs },
];

export function AgendaSettingsShell({
    activeKey,
    description,
    actions,
    children,
}: {
    activeKey: string;
    description?: ReactNode;
    actions?: ReactNode;
    children: ReactNode;
}) {
    // «Equipo» es del plan Negocios: en planes individuales no aparece en el menú.
    const teamAccess = useAgendaTeamAccess();
    const showTeam = activeKey === 'equipo' || canSeeAgendaTeam(teamAccess);
    const groups = showTeam
        ? AGENDA_SETTINGS_GROUPS
        : [
            { label: 'Tu negocio', items: settingsTabs.filter((tab) => tab.key !== 'equipo') },
            { label: 'Tu cuenta', items: accountSectionTabs },
        ];
    return (
        <PanelSettingsShell
            groups={groups}
            activeKey={activeKey}
            description={description}
            actions={actions}
        >
            {children}
        </PanelSettingsShell>
    );
}
