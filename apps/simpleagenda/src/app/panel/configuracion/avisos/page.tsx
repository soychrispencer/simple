'use client';

import { AgendaMiNegocioShell } from '@/components/panel/agenda-mi-negocio-shell';
import { AgendaConfiguracionesContent } from '@/components/panel/agenda-configuraciones-content';
import { AgendaBookingAlertsCard } from '@/components/panel/agenda-operational-alerts-settings';
import { AgendaAutoNoticesSettings } from '@/components/panel/agenda-auto-notices-settings';
import { useAgendaVocab } from '@/components/panel/agenda-vocab-context';
import { AgendaWeeklySummarySettings } from '@/components/panel/agenda-weekly-summary-settings';

export default function ConfiguracionAvisosPage() {
    const vocab = useAgendaVocab();
    return (
        <AgendaMiNegocioShell
            activeKey="avisos"
            description={`Lo que les llega a tus ${vocab.clients} antes y después de cada cita, mensajes automáticos y los avisos para ti.`}
        >
            <div className="grid min-w-0 gap-10">
                <AgendaAutoNoticesSettings remindersExtra={<AgendaConfiguracionesContent section="reminders" />} />
                {/* Avisos para ti (sonido, navegador y correo): la tarjeta trae su propio título. */}
                <AgendaBookingAlertsCard />
                <AgendaWeeklySummarySettings />
            </div>
        </AgendaMiNegocioShell>
    );
}
