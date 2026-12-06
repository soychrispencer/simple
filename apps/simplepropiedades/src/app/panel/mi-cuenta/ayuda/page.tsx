'use client';

import {
    ACCOUNT_HELP_PAGE,
    MARKETPLACE_ACCOUNT_SECTION_TABS,
    PanelAccountHelp,
    PanelAccountShell,
} from '@simple/ui/panel';

export default function AyudaCuentaPage() {
    return (
        <PanelAccountShell
            activeKey="ayuda"
            tabs={MARKETPLACE_ACCOUNT_SECTION_TABS}
            title={ACCOUNT_HELP_PAGE.title}
            description={ACCOUNT_HELP_PAGE.description}
        >
            <PanelAccountHelp appLabel="SimplePropiedades" />
        </PanelAccountShell>
    );
}
