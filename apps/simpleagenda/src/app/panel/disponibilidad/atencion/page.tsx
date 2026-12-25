'use client';

import { AgendaMiNegocioShell } from '@/components/panel/agenda-mi-negocio-shell';
import { AgendaAttendanceContent } from '@/components/panel/agenda-attendance-content';

export default function DisponibilidadAtencionPage() {
    return (
        <AgendaMiNegocioShell
            activeKey="direcciones"
            description="Si atiendes online, presencial o ambas, y en qué direcciones."
        >
            <AgendaAttendanceContent />
        </AgendaMiNegocioShell>
    );
}
