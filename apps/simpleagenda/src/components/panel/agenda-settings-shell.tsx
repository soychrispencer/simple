'use client';

import type { ReactNode } from 'react';
import { PanelSettingsShell } from '@simple/ui/panel';
import { accountSectionTabs, settingsTabs } from '@/components/panel/panel-section-tabs';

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
    return (
        <PanelSettingsShell
            groups={AGENDA_SETTINGS_GROUPS}
            activeKey={activeKey}
            description={description}
            actions={actions}
        >
            {children}
        </PanelSettingsShell>
    );
}
