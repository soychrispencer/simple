'use client';

import { useAuth } from '@simple/auth';
import { ACCOUNT_LOCATION_PAGE, PanelAccountLocationContent } from '@simple/ui/panel';
import { TiendasSettingsShell } from '@/components/panel/tiendas-settings-shell';

export default function TiendasAccountLocationPage() {
    const { user, refreshSession, requireAuth } = useAuth();

    return (
        <TiendasSettingsShell
            activeKey="ubicacion"
            description={ACCOUNT_LOCATION_PAGE.description}
        >
            <PanelAccountLocationContent
                user={user}
                appLabel="SimpleTiendas"
                onSaved={refreshSession}
                onUnauthorized={requireAuth}
            />
        </TiendasSettingsShell>
    );
}
