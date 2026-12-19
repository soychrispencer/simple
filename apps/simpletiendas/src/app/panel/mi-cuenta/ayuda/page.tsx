'use client';

import { ACCOUNT_HELP_PAGE, PanelAccountHelp } from '@simple/ui/panel';
import { TiendasSettingsShell } from '@/components/panel/tiendas-settings-shell';

export default function TiendasAccountHelpPage() {
    return (
        <TiendasSettingsShell
            activeKey="ayuda"
            description={ACCOUNT_HELP_PAGE.description}
        >
            <PanelAccountHelp appLabel="SimpleTiendas" />
        </TiendasSettingsShell>
    );
}
