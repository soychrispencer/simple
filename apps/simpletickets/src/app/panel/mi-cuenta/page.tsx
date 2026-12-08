'use client';

import { useAuth } from '@simple/auth';
import {
    PanelAccountPersonalDataSection,
    bindAccountProfileSection,
} from '@simple/ui/panel';
import { TicketsSettingsShell } from '@/components/panel/tickets-settings-shell';

export default function TicketsAccountPage() {
    const auth = useAuth();

    return (
        <TicketsSettingsShell
            activeKey="datos"
            description="Tu nombre, foto y datos personales compartidos en todas las plataformas Simple."
        >
            <PanelAccountPersonalDataSection
                {...bindAccountProfileSection({
                    user: auth.user,
                    appLabel: 'SimpleTickets',
                    activeSection: 'personal',
                    refreshSession: auth.refreshSession,
                    logout: auth.logout,
                    requireAuth: auth.requireAuth,
                })}
            />
        </TicketsSettingsShell>
    );
}
