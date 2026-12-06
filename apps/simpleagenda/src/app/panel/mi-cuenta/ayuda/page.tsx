'use client';

import { ACCOUNT_HELP_PAGE, PanelAccountHelp } from '@simple/ui/panel';
import { AgendaSettingsShell } from '@/components/panel/agenda-settings-shell';

export default function AyudaCuentaPage() {
    return (
        <AgendaSettingsShell activeKey="ayuda" description={ACCOUNT_HELP_PAGE.description}>
            <PanelAccountHelp appLabel="SimpleAgenda" />
        </AgendaSettingsShell>
    );
}
