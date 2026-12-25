'use client';

import Link from 'next/link';
import { PanelAccountShell, PanelNotice } from '@simple/ui/panel';
import { useResto } from '@/components/resto-context';
import { PlanCard } from '@/components/settings/plan-card';
import { useRestoAccountTabs } from '@/components/settings/use-account-tabs';
import { SettingsSection } from '@/components/ui/settings-section';

export default function PlanPage() {
    const { can } = useResto();
    return (
        <PanelAccountShell tabs={useRestoAccountTabs()} activeKey="plan" description="Tu suscripción y tus locales.">
            {can('location:manage') ? (
                <div className="rp-settings min-w-0">
                    <PlanCard />
                    <SettingsSection id="locales" title="Locales" description="Suma otro local con su propia carta, caja y equipo. Puedes copiar los precios de este.">
                        <Link href="/panel/locales" className="rp-text-button">Ver y agregar locales</Link>
                    </SettingsSection>
                </div>
            ) : <PanelNotice tone="info">Solo el dueño o un administrador puede cambiar el plan.</PanelNotice>}
        </PanelAccountShell>
    );
}
