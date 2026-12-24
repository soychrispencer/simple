import { PanelPageHeader } from '@simple/ui/panel';
import { EventWizard } from '@/components/panel/event-wizard';

export default function NewTicketEventPage() {
    return (
        <div className="space-y-6">
            <PanelPageHeader
                title="Nuevo evento"
                description="Guarda un borrador cuando quieras."
            />
            <EventWizard />
        </div>
    );
}
