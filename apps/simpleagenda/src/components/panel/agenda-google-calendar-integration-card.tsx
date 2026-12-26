'use client';

import { useEffect, useState } from 'react';
import { GoogleCalendarIntegrationCard } from '@simple/ui/integrations';
import {
    disconnectGoogleCalendar,
    fetchAgendaProfile,
    fetchGoogleCalendarStatus,
    getGoogleCalendarAuthUrl,
    hasAgendaFullAccess,
} from '@/lib/agenda-api';

export function AgendaGoogleCalendarIntegrationCard() {
    const [planLocked, setPlanLocked] = useState(false);

    useEffect(() => {
        void fetchAgendaProfile().catch(() => null).then((profile) => {
            setPlanLocked(profile ? !hasAgendaFullAccess(profile) : false);
        });
    }, []);

    return (
        <GoogleCalendarIntegrationCard
            locked={planLocked}
            lockedHint="Requiere plan Pro o periodo de prueba activo."
            subscriptionsHref="/panel/configuracion/plan"
            fetchStatus={fetchGoogleCalendarStatus}
            getAuthUrl={getGoogleCalendarAuthUrl}
            disconnect={disconnectGoogleCalendar}
        />
    );
}
