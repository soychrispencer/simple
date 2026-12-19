'use client';

import { useAuth } from '@simple/auth';
import {
    PanelAccountPersonalDataSection,
    bindAccountProfileSection,
} from '@simple/ui/panel';
import { TiendasSettingsShell } from '@/components/panel/tiendas-settings-shell';

export default function TiendasAccountPage() {
    const auth = useAuth();

    return (
        <TiendasSettingsShell
            activeKey="datos"
            description="Tu nombre, foto y datos personales compartidos en todas las plataformas Simple."
        >
            <PanelAccountPersonalDataSection
                {...bindAccountProfileSection({
                    user: auth.user,
                    appLabel: 'SimpleTiendas',
                    activeSection: 'personal',
                    refreshSession: auth.refreshSession,
                    logout: auth.logout,
                    requireAuth: auth.requireAuth,
                })}
            />
        </TiendasSettingsShell>
    );
}
