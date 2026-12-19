'use client';

import { PanelAccountPersonalNotificationsConnected } from '@simple/ui/panel';
import { TiendasSettingsShell } from '@/components/panel/tiendas-settings-shell';

export default function TiendasAccountNotificationsPage() {
    return (
        <TiendasSettingsShell
            activeKey="notificaciones"
            description="Cómo recibes alertas de tu cuenta Simple, pedidos y favoritos."
        >
            <div className="grid min-w-0 gap-6">
                <PanelAccountPersonalNotificationsConnected appLabel="SimpleTiendas" />
            </div>
        </TiendasSettingsShell>
    );
}
