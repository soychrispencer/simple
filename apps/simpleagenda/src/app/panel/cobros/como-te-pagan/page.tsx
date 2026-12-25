'use client';

import { AgendaMiNegocioShell } from '@/components/panel/agenda-mi-negocio-shell';
import { AgendaConfiguracionesContent } from '@/components/panel/agenda-configuraciones-content';

export default function ComoTePaganPage() {
    return (
        <AgendaMiNegocioShell
            activeKey="configuraciones"
            description="Transferencia, Mercado Pago y pago anticipado: lo que verán al reservar."
        >
            <AgendaConfiguracionesContent section="payments" />
        </AgendaMiNegocioShell>
    );
}
