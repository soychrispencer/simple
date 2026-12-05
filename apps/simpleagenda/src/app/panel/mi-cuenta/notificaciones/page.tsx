'use client';

import { PanelAccountPersonalNotificationsConnected, PanelAccountShell } from '@simple/ui/panel';
import { accountSectionTabs } from '@/components/panel/panel-section-tabs';
import { AgendaBookingAlertsCard } from '@/components/panel/agenda-operational-alerts-settings';

/** Todos los avisos en un solo lugar: los de la agenda y los de la cuenta Simple. */
export default function NotificacionesCuentaPage() {
    return (
        <PanelAccountShell
            activeKey="notificaciones"
            tabs={accountSectionTabs}
            title="Notificaciones"
            description="Elige cómo te avisamos de nuevas citas, cancelaciones y novedades de tu cuenta."
        >
            <div className="grid min-w-0 gap-6">
                <AgendaBookingAlertsCard />
                <PanelAccountPersonalNotificationsConnected appLabel="Simple Agenda" />
            </div>
        </PanelAccountShell>
    );
}
