'use client';

import { useCallback, useEffect, useState } from 'react';
import { PanelButton, PanelNotice, SkeletonList } from '@simple/ui/panel';
import type { RestoLocation, RestoResult } from '@/lib/resto-api';

export type FinanceProps = { location: RestoLocation; money: (amountMinor: number) => string; today: string };

/** Lectura de una pestaña, con su espera y su error. `load` nuevo = se vuelve a leer desde cero. */
export function useFinance<T>(load: () => Promise<RestoResult<T>>) {
    const [state, setState] = useState<{ load: unknown; data: T } | null>(null);
    const [error, setError] = useState<string | null>(null);
    const reload = useCallback(async () => {
        const result = await load();
        setError(result.ok ? null : result.error.message);
        if (result.ok) setState({ load, data: result.data });
    }, [load]);
    useEffect(() => void reload(), [reload]);
    const data = state?.load === load ? state.data : null;
    const fallback = error ? (
        <div className="mt-6 grid justify-items-start gap-3"><PanelNotice tone="error">{error}</PanelNotice><PanelButton variant="secondary" onClick={() => void reload()}>Reintentar</PanelButton></div>
    ) : <div className="mt-6" role="status"><span className="sr-only">Cargando…</span><SkeletonList /></div>;
    return { data, fallback, reload };
}

/** "2026-12-22" → "22 dic". Es una fecha de calendario: no se mueve con la zona horaria. */
export const dayLabel = (date: string) => new Intl.DateTimeFormat('es-CL', { day: 'numeric', month: 'short', timeZone: 'UTC' }).format(new Date(`${date}T00:00:00Z`));
export const monthLabel = (month: string, style: 'long' | 'short' = 'long') => new Intl.DateTimeFormat('es-CL', style === 'long' ? { month: 'long', year: 'numeric', timeZone: 'UTC' } : { month: 'short', timeZone: 'UTC' }).format(new Date(`${month}-01T00:00:00Z`));
export const moveMonth = (month: string, by: number) => { const [year, index] = month.split('-').map(Number); return new Date(Date.UTC(year, index - 1 + by, 1)).toISOString().slice(0, 7); };
