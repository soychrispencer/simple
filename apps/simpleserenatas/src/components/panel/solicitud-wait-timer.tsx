'use client';

import { useEffect, useState } from 'react';
import { PanelStatusBadge } from '@simple/ui/panel';
import type { Serenata } from '@/lib/serenatas-api';
import { getSolicitudWaitState } from '@/lib/solicitud-wait-time';

const TONE = { ok: 'neutral', warning: 'warning', danger: 'danger' } as const;

/** Hace cuánto espera el cliente o cuánto plazo queda para responderle. */
export function SolicitudWaitTimer({ item }: { item: Serenata }) {
    const [, setTick] = useState(0);
    useEffect(() => {
        const timer = window.setInterval(() => setTick((value) => value + 1), 30_000);
        return () => window.clearInterval(timer);
    }, []);

    const state = getSolicitudWaitState(item);
    if (!state) return null;
    const label = state.urgency === 'danger' ? 'Se venció el plazo'
        : state.urgency === 'warning' && state.remainingLabel ? `Te quedan ${state.remainingLabel}`
        : `Espera hace ${state.elapsedLabel}`;
    return <PanelStatusBadge size="sm" tone={TONE[state.urgency]} label={label} />;
}
