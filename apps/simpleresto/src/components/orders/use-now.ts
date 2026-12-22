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

export function clockLabel(iso: string, timezone: string): string {
    return new Intl.DateTimeFormat('es-CL', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: timezone }).format(new Date(iso));
}
