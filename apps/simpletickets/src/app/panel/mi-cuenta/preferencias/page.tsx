'use client';

import { ACCOUNT_APPEARANCE_PAGE } from '@simple/ui/panel';
import { AccountThemePreferenceSection } from '@simple/ui/theme';
import { TicketsSettingsShell } from '@/components/panel/tickets-settings-shell';

export default function TicketsAccountPreferencesPage() {
    return (
        <TicketsSettingsShell
            activeKey="preferencias"
            description={ACCOUNT_APPEARANCE_PAGE.description}
        >
            <AccountThemePreferenceSection />
        </TicketsSettingsShell>
    );
}
