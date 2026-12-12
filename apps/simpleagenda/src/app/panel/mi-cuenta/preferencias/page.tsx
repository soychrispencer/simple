'use client';

import {
    ACCOUNT_APPEARANCE_PAGE,
} from '@simple/ui/panel';
import { AccountThemePreferenceSection } from '@simple/ui/theme';
import { AgendaSettingsShell } from '@/components/panel/agenda-settings-shell';

export default function AparienciaCuentaPage() {
    return (
        <AgendaSettingsShell activeKey="preferencias" description={ACCOUNT_APPEARANCE_PAGE.description}>
            <AccountThemePreferenceSection />
        </AgendaSettingsShell>
    );
}
