'use client';

import { useEffect, useState } from 'react';

/** Hora actual que se actualiza cada `intervalMs` (para "hace 3 min"). */
export function useNow(intervalMs = 30_000): number {
    const [now, setNow] = useState(() => Date.now());
    useEffect(() => {
        const timer = setInterval(() => setNow(Date.now()), intervalMs);
        return () => clearInterval(timer);
    }, [intervalMs]);
    return now;
}

export function elapsedLabel(fromIso: string, now: number): string {
    const minutes = Math.max(0, Math.floor((now - new Date(fromIso).getTime()) / 60_000));
    if (minutes < 1) return 'recién';
    if (minutes < 60) return `hace ${minutes} min`;
    const hours = Math.floor(minutes / 60);
    return `hace ${hours} h ${minutes % 60 ? `${minutes % 60} min` : ''}`.trim();
}

/** Versión corta para espacios angostos: "18 min", "1 h 5". */
export function shortElapsedLabel(fromIso: string, now: number): string {
    const minutes = Math.max(0, Math.floor((now - new Date(fromIso).getTime()) / 60_000));
    return minutes < 60 ? `${minutes} min` : `${Math.floor(minutes / 60)} h ${minutes % 60 || ''}`.trim();
}

/** Hora de retiro: "19:30" si es hoy, "mié 19:30" si es otro día. */
export function pickupLabel(iso: string, timezone: string, now: number): string {
    const day = new Intl.DateTimeFormat('en-CA', { timeZone: timezone });
    const today = day.format(new Date(iso)) === day.format(new Date(now));
    return `${today ? '' : `${new Intl.DateTimeFormat('es-CL', { weekday: 'short', timeZone: timezone }).format(new Date(iso)).replace('.', '')} `}${clockLabel(iso, timezone)}`;
}

/** Desde cuándo se espera el pedido: si eligió hora, desde esa hora. Ordena y marca atrasos. */
export const dueSince = (order: { placedAt: string; firedAt: string | null; scheduledFor: string | null }) => order.scheduledFor ?? order.firedAt ?? order.placedAt;

export function clockLabel(iso: string, timezone: string): string {
    return new Intl.DateTimeFormat('es-CL', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: timezone }).format(new Date(iso));
}
