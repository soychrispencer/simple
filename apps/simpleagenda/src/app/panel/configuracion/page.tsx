'use client';

import { useAgendaVocab } from '@/components/panel/agenda-vocab-context';
import { AgendaMiNegocioShell } from '@/components/panel/agenda-mi-negocio-shell';
import { AgendaBusinessGeneralCard } from '@/components/panel/agenda-business-general-card';
import { AgendaDataExportCard } from '@/components/panel/agenda-data-export-card';

export default function ConfiguracionGeneralPage() {
    const vocab = useAgendaVocab();
    return (
        <AgendaMiNegocioShell
            activeKey="datos"
            description={`Tu rubro, tus datos y ajustes que haces una vez. Así se adapta el panel a tus ${vocab.clients}.`}
        >
            <div className="grid min-w-0 gap-6">
                <AgendaBusinessGeneralCard />
                <AgendaDataExportCard />
            </div>
        </AgendaMiNegocioShell>
    );
}
