'use client';

import { PanelAccountPersonalNotificationsConnected } from '@simple/ui/panel';
import { TicketsSettingsShell } from '@/components/panel/tickets-settings-shell';

export default function TicketsAccountNotificationsPage() {
    return (
        <TicketsSettingsShell
            activeKey="notificaciones"
            description="Cómo recibes alertas de tu cuenta Simple y seguridad."
        >
            <div className="grid min-w-0 gap-6">
                <PanelAccountPersonalNotificationsConnected appLabel="SimpleTickets" />
            </div>
        </TicketsSettingsShell>
    );
}
