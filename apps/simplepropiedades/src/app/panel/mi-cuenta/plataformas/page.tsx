'use client';

import {
    ACCOUNT_PLATFORMS_PAGE,
    MARKETPLACE_ACCOUNT_SECTION_TABS,
    PanelAccountPlatforms,
    PanelAccountShell,
} from '@simple/ui/panel';

export default function PlataformasCuentaPage() {
    return (
        <PanelAccountShell
            activeKey="plataformas"
            tabs={MARKETPLACE_ACCOUNT_SECTION_TABS}
            title={ACCOUNT_PLATFORMS_PAGE.title}
            description={ACCOUNT_PLATFORMS_PAGE.description}
        >
            <PanelAccountPlatforms current="propiedades" />
        </PanelAccountShell>
    );
}
