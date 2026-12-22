'use client';

import { ACCOUNT_HELP_PAGE, PanelAccountHelp } from '@simple/ui/panel';
import { TicketsSettingsShell } from '@/components/panel/tickets-settings-shell';

export default function TicketsAccountHelpPage() {
    return (
        <TicketsSettingsShell
            activeKey="ayuda"
            description={ACCOUNT_HELP_PAGE.description}
        >
            <PanelAccountHelp appLabel="SimpleTickets" />
        </TicketsSettingsShell>
    );
}
