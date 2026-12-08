'use client';

import { useAuth } from '@simple/auth';
import {
    PanelAccountPersonalDataSection,
    bindAccountProfileSection,
    ACCOUNT_SECURITY_PAGE,
} from '@simple/ui/panel';
import { AgendaSettingsShell } from '@/components/panel/agenda-settings-shell';

export default function SeguridadCuentaPage() {
    const auth = useAuth();

    return (
        <AgendaSettingsShell activeKey="seguridad" description={ACCOUNT_SECURITY_PAGE.description}>
            <PanelAccountPersonalDataSection
                {...bindAccountProfileSection({
                    user: auth.user,
                    appLabel: 'Simple Agenda',
                    activeSection: 'security',
                    refreshSession: auth.refreshSession,
                    logout: auth.logout,
                    requireAuth: auth.requireAuth,
                })}
            />
        </AgendaSettingsShell>
    );
}
