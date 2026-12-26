'use client';

import { useEffect, useMemo, useState } from 'react';
import { IconStarFilled } from '@tabler/icons-react';
import {
    fetchAgendaInsights,
    fetchNpsResponses,
    toggleNpsReviewVisibility,
    type AgendaInsights,
    type NpsResponseRow,
} from '@/lib/agenda-api';
import { formatClp } from '@/lib/format';
import { countOf } from '@simple/utils';
import { SimpleListCard } from '@simple/ui/layout';
import { PanelColumnsCard, PanelInsightsPage, PanelInsightsView, PanelRankCard } from '@simple/ui/panel';
import { useAgendaVocab } from '@/components/panel/agenda-vocab-context';
import { usePanelFormatters } from '@simple/auth';

const DAYS = ['lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábados', 'domingos'];
const topOf = <T extends { count: number }>(rows: T[]): T | undefined => rows.reduce<T | undefined>((top, row) => (row.count > (top?.count ?? 0) ? row : top), undefined);
const visits = ['cita', 'citas'] as const;
const noMovement = ({ totals }: AgendaInsights) => totals.revenue + totals.attended + totals.noShows + totals.cancelled === 0;
const starsOf = (row: NpsResponseRow) => row.ratingStars ?? Math.max(1, Math.min(5, Math.round((row.score ?? 10) / 2)));

export default function AnalyticsPage() {
    const vocab = useAgendaVocab();
    const fmt = usePanelFormatters();
    const [nps, setNps] = useState<NpsResponseRow[]>([]);
    const [togglingReviewId, setTogglingReviewId] = useState<string | null>(null);

    const toggleReview = async (row: NpsResponseRow) => {
        setTogglingReviewId(row.id);
        try {
            const res = await toggleNpsReviewVisibility(row.id, !row.isPublic);
            if (res.ok) setNps((prev) => prev.map((item) => (item.id === row.id ? { ...item, isPublic: res.isPublic ?? !row.isPublic } : item)));
        } finally {
            setTogglingReviewId(null);
        }
    };

    useEffect(() => { void fetchNpsResponses().then(setNps, () => undefined); }, []);

    const comments = useMemo(() => nps.filter((row) => (row.comment ?? '').trim() && row.submittedAt).slice(0, 5), [nps]);

    return (
        <div className="container-app panel-page py-4 lg:pt-0 lg:pb-8">
            <PanelInsightsPage load={fetchAgendaInsights} isEmpty={noMovement} empty="Cuando atiendas o cobres una cita verás aquí cuánto ganas, quién viene y qué te piden más.">
                {(data, busy) => {
                    const { totals } = data;
                    const busiestDay = topOf(data.weekdays);
                    const busiestHour = topOf(data.hours);
                    const visitsText = (count: number) => countOf(count, ...visits);
                    return (
                        <div className="grid grid-cols-[minmax(0,1fr)] gap-4">
                            <PanelInsightsView
                                data={data}
                                busy={busy}
                                action={(lead) => (lead === 'revenue' ? { label: 'Ver mis cobros', href: '/panel/cobros/pagados' } : undefined)}
                                metrics={[
                                    { key: 'revenue', label: 'Ganado', title: 'Ganaste', money: formatClp, lead: true },
                                    { key: 'attended', label: 'Citas atendidas', unit: visits, lead: true },
                                    { key: 'newPeople', label: `${vocab.Clients} nuevos` },
                                    { key: 'returning', label: 'Volvieron', detail: totals.people > 0 ? `De ${countOf(totals.people, 'persona', 'personas')}` : null },
                                    { key: 'averagePrice', label: 'Promedio por cita', money: formatClp, dashAtZero: true },
                                    { key: 'noShows', label: 'No llegaron', detail: totals.noShows > 0 ? `${Math.round((totals.noShows / (totals.attended + totals.noShows)) * 100)}% de las citas` : null },
                                    { key: 'cancelled', label: 'Canceladas' },
                                ]}
                            >
                                <PanelRankCard title={totals.revenue > 0 ? 'Los servicios que más dejan' : 'Lo que más te piden'} unit={visits} money={formatClp} items={data.services.map((row) => ({ key: row.id ?? row.name, label: row.name, count: row.count, amount: row.revenue }))} />
                                <PanelRankCard title={`${vocab.Clients} que más vienen`} unit={visits} items={data.clients.map((row) => ({ key: row.key, label: row.name, count: row.count, amount: 0 }))} />
                                <PanelColumnsCard
                                    title="Tus días con más citas"
                                    empty="Aparecen con tus primeras citas."
                                    items={data.weekdays.map((row) => ({ key: String(row.weekday), label: DAYS[row.weekday - 1]!.slice(0, 3), name: `los ${DAYS[row.weekday - 1]}`, amount: row.count, text: visitsText(row.count), strong: row === busiestDay }))}
                                />
                                <PanelColumnsCard
                                    title="Tus horas con más citas"
                                    empty="Aparecen con tus primeras citas."
                                    items={data.hours.map((row) => ({ key: String(row.hour), label: String(row.hour), name: `entre las ${row.hour}:00 y las ${row.hour + 1}:00`, amount: row.count, text: visitsText(row.count), strong: row === busiestHour }))}
                                />
                            </PanelInsightsView>
                            {comments.length > 0 ? (
                                <SimpleListCard title={data.rating.average === null ? 'Lo que dicen de ti' : `Lo que dicen de ti: ${data.rating.average.toLocaleString('es-CL')} de 10`}>
                                    {comments.map((row) => (
                                        <li key={row.id} className="simple-row items-start">
                                            <span className="flex w-10 shrink-0 items-center gap-1 font-semibold tabular-nums" aria-label={`${starsOf(row)} de 5`}><IconStarFilled size={16} aria-hidden /> {starsOf(row)}</span>
                                            <span className="min-w-0 flex-1">
                                                <span className="block">{row.comment}</span>
                                                <span className="block text-sm text-(--fg-muted)">{[row.clientName ?? 'Anónimo', row.submittedAt ? fmt.dateMedium(row.submittedAt) : null, row.publicConsent ? null : 'prefiere que no se publique'].filter(Boolean).join(', ')}</span>
                                            </span>
                                            {row.publicConsent ? (
                                                <button type="button" className="simple-chip simple-chip--soft shrink-0" disabled={togglingReviewId === row.id} onClick={() => void toggleReview(row)}>
                                                    {row.isPublic ? 'Quitar de mi página' : 'Mostrar en mi página'}
                                                </button>
                                            ) : null}
                                    </li>
                                ))}
                            </SimpleListCard>
                            ) : null}
                        </div>
                    );
                }}
            </PanelInsightsPage>
        </div>
    );
}
