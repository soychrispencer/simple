'use client';

import { AccountThemePreferenceSection } from '../theme/account-theme-preference-section.js';
import { ACCOUNT_APPEARANCE_PAGE } from './account-copy.js';
import { MARKETPLACE_ACCOUNT_SECTION_TABS, PanelAccountShell } from './account-shell.js';

/** Mi cuenta → Apariencia en Autos y Propiedades. */
export function MarketplaceAccountAppearancePage() {
    return (
        <PanelAccountShell
            activeKey="apariencia"
            tabs={MARKETPLACE_ACCOUNT_SECTION_TABS}
            title={ACCOUNT_APPEARANCE_PAGE.title}
            description={ACCOUNT_APPEARANCE_PAGE.description}
        >
            <AccountThemePreferenceSection />
        </PanelAccountShell>
    );
}
