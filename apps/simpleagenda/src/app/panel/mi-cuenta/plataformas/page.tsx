'use client';

import { ACCOUNT_PLATFORMS_PAGE, PanelAccountPlatforms } from '@simple/ui/panel';
import { AgendaSettingsShell } from '@/components/panel/agenda-settings-shell';

export default function PlataformasCuentaPage() {
    return (
        <AgendaSettingsShell activeKey="plataformas" description={ACCOUNT_PLATFORMS_PAGE.description}>
            <PanelAccountPlatforms current="agenda" />
        </AgendaSettingsShell>
    );
}
