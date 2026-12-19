'use client';

import { ACCOUNT_APPEARANCE_PAGE } from '@simple/ui/panel';
import { AccountThemePreferenceSection } from '@simple/ui/theme';
import { TiendasSettingsShell } from '@/components/panel/tiendas-settings-shell';

export default function TiendasAccountPreferencesPage() {
    return (
        <TiendasSettingsShell
            activeKey="preferencias"
            description={ACCOUNT_APPEARANCE_PAGE.description}
        >
            <AccountThemePreferenceSection />
        </TiendasSettingsShell>
    );
}
