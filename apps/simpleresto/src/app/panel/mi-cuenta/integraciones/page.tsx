'use client';

import { PanelAccountShell, PanelNotice } from '@simple/ui/panel';
import { useResto } from '@/components/resto-context';
import { ApiKeysCard } from '@/components/settings/api-keys-card';
import { AiSettingsCard } from '@/components/settings/automation-cards';
import { useRestoAccountTabs } from '@/components/settings/use-account-tabs';

export default function IntegracionesPage() {
    const { activeLocation, upsertLocation, can } = useResto();
    const tabs = useRestoAccountTabs();
    if (!activeLocation) return null;
    const canManage = can('location:manage');
    return (
        <PanelAccountShell tabs={tabs} activeKey="integraciones" description="Inteligencia artificial, API y otros sistemas.">
            {canManage ? (
                <div className="rp-settings min-w-0">
                    {activeLocation.flags.ai ? <AiSettingsCard key={activeLocation.id} location={activeLocation} canManage={canManage} onUpdated={upsertLocation} /> : null}
                    {activeLocation.flags.api ? <ApiKeysCard key={`api-${activeLocation.id}`} locationId={activeLocation.id} /> : null}
                </div>
            ) : <PanelNotice tone="info">Solo el dueño o un administrador puede cambiar estos ajustes.</PanelNotice>}
        </PanelAccountShell>
    );
}
