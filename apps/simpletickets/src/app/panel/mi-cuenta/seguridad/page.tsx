'use client';

import { useAuth } from '@simple/auth';
import {
    ACCOUNT_SECURITY_PAGE,
    PanelAccountPersonalDataSection,
    bindAccountProfileSection,
} from '@simple/ui/panel';
import { TicketsSettingsShell } from '@/components/panel/tickets-settings-shell';

export default function TicketsAccountSecurityPage() {
    const auth = useAuth();

    return (
        <TicketsSettingsShell
            activeKey="seguridad"
            description={ACCOUNT_SECURITY_PAGE.description}
        >
            <PanelAccountPersonalDataSection
                {...bindAccountProfileSection({
                    user: auth.user,
                    appLabel: 'SimpleTickets',
                    activeSection: 'security',
                    refreshSession: auth.refreshSession,
                    logout: auth.logout,
                    requireAuth: auth.requireAuth,
                })}
            />
        </TicketsSettingsShell>
    );
}
