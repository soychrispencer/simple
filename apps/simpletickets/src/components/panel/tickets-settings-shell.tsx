'use client';

import type { ReactNode } from 'react';
import { PanelSettingsShell } from '@simple/ui/panel';
import { accountSectionTabs, settingsProducerTabs } from '@/components/panel/panel-section-tabs';

export const TICKETS_SETTINGS_GROUPS = [
    { label: 'Tu productora', items: settingsProducerTabs },
    { label: 'Tu cuenta', items: accountSectionTabs },
];

export function TicketsSettingsShell({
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
            groups={TICKETS_SETTINGS_GROUPS}
            activeKey={activeKey}
            description={description}
            actions={actions}
            className="px-0! py-0!"
        >
            {children}
        </PanelSettingsShell>
    );
}
