'use client';

import {
    ACCOUNT_INTEGRATIONS_PAGE,
    MARKETPLACE_ACCOUNT_SECTION_TABS,
    PanelAccountShell,
    accountIntegrationsDescription,
} from '@simple/ui/panel';
import { MercadoPagoIntegrationCard } from '@simple/ui/integrations';
import { InstagramIntegrationCard, TikTokIntegrationCard, YouTubeIntegrationCard } from '@/components/panel/social-integration-cards';

export default function IntegracionesCuentaPage() {
    return (
        <PanelAccountShell
            activeKey="integraciones"
            tabs={MARKETPLACE_ACCOUNT_SECTION_TABS}
            title={ACCOUNT_INTEGRATIONS_PAGE.title}
            description={accountIntegrationsDescription('Simple Autos')}
        >
            <div className="flex flex-col gap-4">
                <MercadoPagoIntegrationCard
                    vertical="autos"
                    lockedHint="Mercado Pago requiere plan Pro o Empresa en Simple Autos."
                />
                <InstagramIntegrationCard />
                <TikTokIntegrationCard />
                <YouTubeIntegrationCard />
            </div>
        </PanelAccountShell>
    );
}
