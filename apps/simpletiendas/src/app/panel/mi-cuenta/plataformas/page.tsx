'use client';

import { ACCOUNT_PLATFORMS_PAGE, PanelAccountPlatforms } from '@simple/ui/panel';
import { TiendasSettingsShell } from '@/components/panel/tiendas-settings-shell';

export default function TiendasAccountPlatformsPage() {
    return (
        <TiendasSettingsShell
            activeKey="plataformas"
            description={ACCOUNT_PLATFORMS_PAGE.description}
        >
            <PanelAccountPlatforms current="tiendas" />
        </TiendasSettingsShell>
    );
}
