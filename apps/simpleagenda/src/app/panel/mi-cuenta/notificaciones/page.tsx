'use client';

import { PanelAccountPersonalNotificationsConnected } from '@simple/ui/panel';
import { AgendaSettingsShell } from '@/components/panel/agenda-settings-shell';

/** Avisos de la cuenta Simple. Los de la agenda viven en Tu negocio › Avisos de citas. */
export default function NotificacionesCuentaPage() {
    return (
        <AgendaSettingsShell activeKey="notificaciones" description="Cómo te avisamos de novedades de tu cuenta Simple. Los recordatorios y avisos de citas están en Tu negocio › Avisos de citas.">
            <div className="grid min-w-0 gap-6">
                <PanelAccountPersonalNotificationsConnected appLabel="Simple Agenda" />
            </div>
        </AgendaSettingsShell>
    );
}
