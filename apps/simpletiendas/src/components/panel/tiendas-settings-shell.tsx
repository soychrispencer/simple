'use client';

import type { ReactNode } from 'react';
import { PanelSettingsShell } from '@simple/ui/panel';
import { tiendasAccountSectionTabs, tiendasSettingsStoreTabs } from '@/components/panel/panel-section-tabs';

export const TIENDAS_SETTINGS_GROUPS = [
    { label: 'Tu tienda', items: tiendasSettingsStoreTabs },
    { label: 'Tu cuenta', items: tiendasAccountSectionTabs },
];

export function TiendasSettingsShell({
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
            groups={TIENDAS_SETTINGS_GROUPS}
            activeKey={activeKey}
            description={description}
            actions={actions}
            className="px-0! py-0!"
        >
            {children}
        </PanelSettingsShell>
    );
}
