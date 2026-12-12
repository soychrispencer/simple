import { Suspense } from 'react';
import { AgendaSettingsShell } from '@/components/panel/agenda-settings-shell';
import SubscriptionWrapper from '@/components/panel/subscription-wrapper';

export default function PlanPage() {
    return (
        <AgendaSettingsShell
            activeKey="plan"
            description="Gestiona tu suscripción a SimpleAgenda y revisa los datos de facturación."
        >
            <Suspense fallback={<p className="text-sm text-fg-muted">Cargando planes…</p>}>
                <SubscriptionWrapper />
            </Suspense>
        </AgendaSettingsShell>
    );
}
