'use client';

import { AgendaMiNegocioShell } from '@/components/panel/agenda-mi-negocio-shell';
import { AgendaScheduleContent } from '@/components/panel/agenda-schedule-content';
import { AgendaSetupTip } from '@/components/panel/agenda-setup-tip';
import { AgendaOpenSwitch } from '@/components/panel/agenda-open-switch';

export default function DisponibilidadHorariosPage() {
    return (
        <AgendaMiNegocioShell
            group="disponibilidad"
            activeKey="horarios"
            title="Disponibilidad"
            description="Tu semana tipo, bloqueos y vacaciones."
        >
            <div className="space-y-6">
                <AgendaSetupTip focusStepId="horarios" />
                <AgendaOpenSwitch />
                <AgendaScheduleContent />
            </div>
        </AgendaMiNegocioShell>
    );
}
