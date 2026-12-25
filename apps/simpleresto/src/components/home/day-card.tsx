'use client';

import { useCallback, useEffect, useState } from 'react';
import { IconSparkles } from '@tabler/icons-react';
import { formatMoney, type CurrencyCode } from '@simple/utils';
import { PanelButton, useToast } from '@simple/ui/panel';
import { AiSources } from '@/components/ai/ai-sources';
import { useOptionalLiveOrders } from '@/components/live-orders-context';
import { clockLabel } from '@/components/orders/use-now';
import { aiApi, type DaySummary, type RestoForecast } from '@/lib/ai-api';
import type { RestoAiUsage } from '@/lib/inventory-api';
import type { RestoLocation } from '@/lib/resto-api';

/** Cómo va el día frente a lo esperado, y su resumen en palabras simples. */
export function DayCard({ location }: { location: RestoLocation }) {
    const { toast } = useToast();
    const revision = useOptionalLiveOrders()?.revision ?? 0;
    const [data, setData] = useState<{ forecast: RestoForecast; summary: DaySummary | null; ai: RestoAiUsage } | null>(null);
    const [busy, setBusy] = useState(false);
    const load = useCallback(async () => {
        const result = await aiApi.insights(location.id);
        if (result.ok) setData(result.data);
    }, [location.id]);
    useEffect(() => void load(), [load, revision]);
    if (!data) return null;

    const { forecast, summary, ai } = data;
    const money = (amountMinor: number) => formatMoney({ amountMinor, currency: location.currency as CurrencyCode });
    const gap = forecast.expectedSoFarMinor > 0 ? Math.round(((forecast.actualMinor - forecast.expectedSoFarMinor) / forecast.expectedSoFarMinor) * 100) : null;
    // Sin historial ni ventas no hay nada que contar todavía.
    if (!forecast.enough && forecast.actualMinor === 0) return null;

    async function summarize() {
        setBusy(true);
        const result = await aiApi.summarize(location.id);
        setBusy(false);
        if (!result.ok) return toast(result.error.message, 'error');
        setData((current) => (current ? { ...current, summary: result.data } : current));
    }
    async function decide(decision: 'accepted' | 'discarded') {
        if (!summary) return;
        const result = await aiApi.decide(location.id, summary.aiRunId, decision);
        if (!result.ok) return toast(result.error.message, 'error');
        setData((current) => (current ? { ...current, summary: decision === 'accepted' ? { ...summary, decided: true } : null } : current));
    }

    // Con la asistencia apagada no se ocupa media tarjeta para decir que falta.
    const showsWords = Boolean(summary) || ai.available;
    return (
        <section className={`simple-card grid grid-cols-1 overflow-hidden ${showsWords ? 'xl:grid-cols-2' : ''}`} aria-labelledby="tu-dia">
            <div className="min-w-0 p-5">
                <h2 id="tu-dia" className="text-xl font-semibold tracking-tight">Tu día</h2>
                <p className="mt-2 text-3xl font-semibold tracking-tight tabular-nums">{money(forecast.actualMinor)}</p>
                <p className="mt-1 text-sm text-fg-secondary">
                    {!forecast.enough ? 'Con tres semanas de ventas verás cuánto esperar cada día.' : gap === null || forecast.actualMinor === 0 ? `Aún sin ventas. Se esperan ${money(forecast.expectedMinor)} hoy.` : <><strong className="font-semibold text-fg">{gap === 0 ? 'Justo lo esperado' : `${Math.abs(gap)}% ${gap > 0 ? 'sobre' : 'bajo'} lo esperado`}</strong> a esta hora. Para hoy se esperan {money(forecast.expectedMinor)}.</>}
                </p>
                {forecast.enough ? <HourBars forecast={forecast} money={money} /> : null}
            </div>
            {showsWords ? <div className="flex min-w-0 flex-col gap-4 border-t border-border p-5 xl:border-l xl:border-t-0">
                {summary ? (
                    <>
                        <div><p className="text-sm text-fg-muted">Resumen de las {clockLabel(summary.createdAt, location.timezone)}</p><p className="mt-1 text-lg font-semibold leading-snug tracking-tight">{summary.headline}</p></div>
                        <p className="text-sm text-fg-secondary">{summary.cause}</p>
                        <div className="rounded-2xl bg-bg-muted p-4"><p className="text-sm font-semibold">Qué puedes hacer</p><p className="mt-1 text-sm">{summary.action}</p></div>
                        <AiSources sources={summary.sources} unverified={summary.unverified} />
                        <div className="flex flex-wrap gap-2">
                            {summary.decided ? null : <PanelButton variant="secondary" className="h-10 px-4" onClick={() => void decide('accepted')}>Me sirve</PanelButton>}
                            {summary.decided ? null : <PanelButton variant="secondary" className="h-10 px-4" onClick={() => void decide('discarded')}>Descartar</PanelButton>}
                            <PanelButton variant="secondary" className="h-10 px-4" loading={busy} onClick={() => void summarize()}>Actualizar</PanelButton>
                        </div>
                    </>
                ) : (
                    <div className="my-auto grid justify-items-start gap-4">
                        <span className="rp-quick-icon"><IconSparkles size={20} stroke={1.8} /></span>
                        <div><p className="text-lg font-semibold tracking-tight">El día en pocas palabras</p><p className="mt-1 text-sm text-fg-secondary">Qué pasó, por qué y qué hacer, a partir de tus ventas, tu inventario y tus opiniones.</p></div>
                        <PanelButton variant="secondary" className="h-11 px-5" loading={busy} disabled={forecast.actualMinor === 0} onClick={() => void summarize()}>{forecast.actualMinor === 0 ? 'Disponible con la primera venta' : 'Resumir mi día'}</PanelButton>
                    </div>
                )}
            </div> : null}
        </section>
    );
}

function HourBars({ forecast, money }: { forecast: RestoForecast; money: (amountMinor: number) => string }) {
    const [active, setActive] = useState<number | null>(null);
    const known = forecast.hours.map((row) => row.hour);
    const first = Math.min(...known);
    const slots = Array.from({ length: Math.max(...known) - first + 1 }, (_, index) => forecast.hours.find((row) => row.hour === first + index) ?? { hour: first + index, expectedMinor: 0, actualMinor: 0 });
    const max = Math.max(...slots.flatMap((row) => [row.expectedMinor, row.actualMinor]), 1);
    const current = slots.find((row) => row.hour === active);
    const every = Math.ceil(slots.length / 6);
    return (
        <div className="mt-6">
            <div className="rr-plot flex h-32 items-end" onMouseLeave={() => setActive(null)}>
                {slots.map((row) => (
                    <button key={row.hour} type="button" className="rr-slot" data-active={active === row.hour} onMouseEnter={() => setActive(row.hour)} onFocus={() => setActive(row.hour)} onBlur={() => setActive(null)} onClick={() => setActive(row.hour)} aria-label={`${row.hour}:00: vendido ${money(row.actualMinor)}, esperado ${money(row.expectedMinor)}`}>
                        <svg className="rr-bar" aria-hidden>
                            {row.actualMinor > 0 ? <rect width="100%" y={`${100 - (row.actualMinor / max) * 96}%`} height="110%" rx="4" /> : null}
                            {row.expectedMinor > 0 ? <rect className="ra-expected" width="100%" y={`${100 - (row.expectedMinor / max) * 96}%`} height="2" /> : null}
                        </svg>
                    </button>
                ))}
            </div>
            <div className="mt-2 flex text-sm text-fg-muted" aria-hidden>{slots.map((row, index) => <span key={row.hour} className="relative h-4 min-w-0 flex-1">{index % every === 0 ? <span className="absolute left-1/2 -translate-x-1/2 whitespace-nowrap">{row.hour} h</span> : null}</span>)}</div>
            <p className="mt-3 flex min-h-5 flex-wrap items-center gap-x-4 gap-y-1 text-sm text-fg-secondary tabular-nums">
                {current ? <>{current.hour}:00, vendido {money(current.actualMinor)}, esperado {money(current.expectedMinor)}</> : <><span className="flex items-center gap-1.5"><span className="ra-key" /> Vendido</span><span className="flex items-center gap-1.5"><span className="ra-key" data-kind="expected" /> Esperado, promedio de {forecast.weeks} semanas</span></>}
            </p>
        </div>
    );
}
