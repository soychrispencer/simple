'use client';

import { AgendaSettingsShell } from '@/components/panel/agenda-settings-shell';
import { AgendaColleagueInviteCard } from '@/components/panel/agenda-colleague-invite-card';

export default function InvitaPage() {
    return (
        <AgendaSettingsShell activeKey="invita" description="Recomienda Simple a otros profesionales.">
            <AgendaColleagueInviteCard />
        </AgendaSettingsShell>
    );
}
