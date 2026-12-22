'use client';

import { useEffect, useState } from 'react';
import { PanelSwitch, useToast } from '@simple/ui/panel';
import { SettingsRow, SettingsSection } from '@/components/ui/settings-section';
import { disablePush, enablePush, readPushState, type PushState } from '@/lib/push';

const HELP: Record<PushState, string> = {
    on: 'Este dispositivo avisa pedidos nuevos y llamados, aunque SimpleResto esté cerrado.',
    off: 'Recibe pedidos nuevos y llamados aunque SimpleResto esté cerrado.',
    denied: 'Bloqueaste los avisos de este sitio. Actívalos en los ajustes del navegador y vuelve aquí.',
    unsupported: 'Este navegador no recibe avisos. En iPhone, primero agrega SimpleResto a la pantalla de inicio.',
    unavailable: 'Los avisos todavía no están disponibles. Mientras tanto, deja abierta la pantalla de Pedidos.',
};

/** Avisos en este dispositivo. Cada persona del equipo los activa en el suyo. */
export function NotificationsCard({ locationId }: { locationId: string }) {
    const { toast } = useToast();
    const [state, setState] = useState<PushState | null>(null);
    const [busy, setBusy] = useState(false);
    useEffect(() => {
        void readPushState().then(setState);
    }, []);

    async function toggle(next: boolean) {
        setBusy(true);
        if (next) {
            const result = await enablePush(locationId);
            setState(result.state);
            if (result.error) toast(result.error, 'error');
        } else setState(await disablePush());
        setBusy(false);
    }

    return (
        <SettingsSection id="avisos" title="Avisos en este dispositivo" description="Instala SimpleResto desde el menú del navegador (“Agregar a la pantalla de inicio”) y ábrelo como una app.">
            <SettingsRow
                title="Avisarme de pedidos nuevos"
                description={state ? HELP[state] : 'Revisando…'}
                control={<PanelSwitch checked={state === 'on'} onChange={(next) => void toggle(next)} disabled={busy || state === null || !['on', 'off'].includes(state)} ariaLabel="Avisarme de pedidos nuevos" />}
            />
        </SettingsSection>
    );
}
