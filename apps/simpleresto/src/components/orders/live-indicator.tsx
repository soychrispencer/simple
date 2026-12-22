'use client';

import { useLiveOrders } from '@/components/live-orders-context';
import { useOffline } from '@/lib/use-offline';

/** "En vivo" cuando el stream está conectado; si no, avisa que se actualiza solo cada tanto. */
export function LiveIndicator() {
    const { connection } = useLiveOrders();
    const offline = useOffline();
    const label = offline ? 'Sin conexión' : connection === 'live' ? 'En vivo' : connection === 'polling' ? 'Actualiza cada 15 s' : 'Conectando…';
    return (
        <span className="ro-live" data-state={connection} title={connection === 'polling' ? 'Se perdió la conexión en vivo; reintentamos solos.' : undefined}>
            <span className="ro-live-dot" aria-hidden />
            {label}
        </span>
    );
}
