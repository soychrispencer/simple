'use client';

import { useAuth } from '@simple/auth';
import {
    ACCOUNT_SECURITY_PAGE,
    PanelAccountPersonalDataSection,
    bindAccountProfileSection,
} from '@simple/ui/panel';
import { TiendasSettingsShell } from '@/components/panel/tiendas-settings-shell';

export default function TiendasAccountSecurityPage() {
    const auth = useAuth();

    return (
        <TiendasSettingsShell
            activeKey="seguridad"
            description={ACCOUNT_SECURITY_PAGE.description}
        >
            <PanelAccountPersonalDataSection
                {...bindAccountProfileSection({
                    user: auth.user,
                    appLabel: 'SimpleTiendas',
                    activeSection: 'security',
                    refreshSession: auth.refreshSession,
                    logout: auth.logout,
                    requireAuth: auth.requireAuth,
                })}
            />
        </TiendasSettingsShell>
    );
}
