'use client';

import { ACCOUNT_PLATFORMS_PAGE, PanelAccountPlatforms } from '@simple/ui/panel';
import { TicketsSettingsShell } from '@/components/panel/tickets-settings-shell';

export default function TicketsAccountPlatformsPage() {
    return (
        <TicketsSettingsShell
            activeKey="plataformas"
            description={ACCOUNT_PLATFORMS_PAGE.description}
        >
            <PanelAccountPlatforms current="tickets" />
        </TicketsSettingsShell>
    );
}
