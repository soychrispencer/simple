'use client';

import { useAuth } from '@simple/auth';
import {
    PanelAccountPersonalDataSection,
    bindAccountProfileSection,
} from '@simple/ui/panel';
import { AgendaSettingsShell } from '@/components/panel/agenda-settings-shell';

export default function CuentaPage() {
    const auth = useAuth();

    return (
        <AgendaSettingsShell activeKey="datos" description="Tu nombre, foto y datos de contacto. Son los mismos en todas las plataformas Simple.">
            <PanelAccountPersonalDataSection
                {...bindAccountProfileSection({
                    user: auth.user,
                    appLabel: 'Simple Agenda',
                    activeSection: 'personal',
                    refreshSession: auth.refreshSession,
                    logout: auth.logout,
                    requireAuth: auth.requireAuth,
                })}
            />
        </AgendaSettingsShell>
    );
}
