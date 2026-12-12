'use client';

import { AgendaMiNegocioShell } from '@/components/panel/agenda-mi-negocio-shell';
import { AgendaConfiguracionesContent } from '@/components/panel/agenda-configuraciones-content';

export default function DisponibilidadReservasPage() {
    return (
        <AgendaMiNegocioShell
            group="disponibilidad"
            activeKey="reservas"
            title="Disponibilidad"
            description="Cómo se confirman las citas, con cuánta anticipación y tus políticas."
        >
            <AgendaConfiguracionesContent section="rules" />
        </AgendaMiNegocioShell>
    );
}
