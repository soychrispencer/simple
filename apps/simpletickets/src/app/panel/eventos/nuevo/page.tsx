import { PanelPageHeader } from '@simple/ui/panel';
import { EventWizard } from '@/components/panel/event-wizard';

export default function NewTicketEventPage() {
    return (
        <div className="space-y-6">
            <PanelPageHeader
                title="Crear nuevo evento"
                description="Configura fechas, recinto y entradas. Puedes guardar borrador en cualquier paso."
            />
            <EventWizard />
        </div>
    );
}
