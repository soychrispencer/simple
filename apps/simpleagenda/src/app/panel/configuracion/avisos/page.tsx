'use client';

import { PanelBlockHeader } from '@simple/ui/panel';
import { AgendaSettingsShell } from '@/components/panel/agenda-settings-shell';
import { AgendaConfiguracionesContent } from '@/components/panel/agenda-configuraciones-content';
import { AgendaBookingAlertsCard } from '@/components/panel/agenda-operational-alerts-settings';
import { useAgendaVocab } from '@/components/panel/agenda-vocab-context';

export default function ConfiguracionAvisosPage() {
    const vocab = useAgendaVocab();
    return (
        <AgendaSettingsShell
            activeKey="avisos"
            description={`Recordatorios para tus ${vocab.clients} y avisos para ti cuando reservan o cancelan.`}
        >
            <div className="grid min-w-0 gap-6">
                <section className="space-y-4">
                    <PanelBlockHeader
                        title={`Recordatorios a tus ${vocab.clients}`}
                        description="Se envían solos antes de cada cita para que no se olviden."
                        className="mb-0"
                    />
                    <AgendaConfiguracionesContent section="reminders" />
                </section>
                <AgendaBookingAlertsCard />
            </div>
        </AgendaSettingsShell>
    );
}
