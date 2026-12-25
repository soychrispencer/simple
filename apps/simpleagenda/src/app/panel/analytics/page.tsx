'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { IconStarFilled } from '@tabler/icons-react';
import {
    fetchAgendaAnalytics,
    fetchNpsResponses,
    toggleNpsReviewVisibility,
    type AnalyticsData,
    type NpsResponseRow,
} from '@/lib/agenda-api';
import { formatClp } from '@/lib/format';
import { SimpleListCard, SimpleLoading } from '@simple/ui/layout';
import { PanelBarsCard, PanelButton, PanelCard, PanelEmptyState, PanelMonthsCard, PanelNumbers, PanelPageHeader } from '@simple/ui/panel';
import { useAgendaVocab } from '@/components/panel/agenda-vocab-context';
import { usePanelFormatters } from '@simple/auth';

const MAX_BARS = 12;
const plural = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`;
const starsOf = (row: NpsResponseRow) => row.ratingStars ?? Math.max(1, Math.min(5, Math.round((row.score ?? 10) / 2)));

export default function AnalyticsPage() {
    const vocab = useAgendaVocab();
    const fmt = usePanelFormatters();
    const [data, setData] = useState<AnalyticsData | null>(null);
    const [nps, setNps] = useState<NpsResponseRow[]>([]);
    const [loading, setLoading] = useState(true);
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

    const load = useCallback(async () => {
        setLoading(true);
        try {
            const [analytics, npsRows] = await Promise.all([fetchAgendaAnalytics(), fetchNpsResponses()]);
            setData(analytics);
            setNps(npsRows);
        } catch {
            // Queda lo que ya se veía; sin nada, se ofrece reintentar.
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => { void load(); }, [load]);

    const monthly = useMemo(() => (data?.monthly ?? []).slice(-MAX_BARS), [data?.monthly]);
    const comments = useMemo(() => nps.filter((row) => (row.comment ?? '').trim() && row.submittedAt).slice(0, 5), [nps]);
    const earned = monthly.reduce((sum, row) => sum + row.revenue, 0);
    const monthsWithIncome = monthly.filter((row) => row.revenue > 0).length;

    const body = () => {
        if (!data) {
            return loading ? <div className="flex justify-center py-16"><SimpleLoading label="Cargando tus estadísticas" /></div> : (
                <PanelCard><PanelEmptyState title="No pudimos cargar tus estadísticas" description="Revisa tu conexión e inténtalo de nuevo." action={<PanelButton variant="secondary" onClick={() => void load()}>Reintentar</PanelButton>} /></PanelCard>
            );
        }
        const { byService, topClients, totalCompleted, totalNoShow, totalCancelled, nps: opinions } = data;
        if (earned === 0 && totalCompleted + totalNoShow + totalCancelled === 0 && opinions.count === 0) {
            return <PanelCard><PanelEmptyState title="Aún no hay nada que medir" description="Con tu primera cita atendida verás aquí cuánto ganas y qué te piden más." /></PanelCard>;
        }
        return (
            <div className="grid grid-cols-[minmax(0,1fr)] gap-4">
                <PanelNumbers
                    signal={earned === 0 ? { title: 'Citas atendidas', value: totalCompleted, detail: 'En 12 meses, aún sin cobros anotados' } : { title: 'Ganaste en 12 meses', value: formatClp(earned), detail: monthsWithIncome > 1 ? `${formatClp(Math.round(earned / monthsWithIncome))} al mes en promedio` : plural(totalCompleted, 'cita atendida', 'citas atendidas') }}
                    rows={[
                        ...(earned > 0 ? [{ label: 'Citas atendidas', value: totalCompleted }] : []),
                        ...(totalNoShow > 0 ? [{ label: 'No llegaron', value: totalNoShow }] : []),
                        ...(totalCancelled > 0 ? [{ label: 'Canceladas', value: totalCancelled }] : []),
                        ...(opinions.avg !== null ? [{ label: `Nota en ${plural(opinions.count, 'respuesta', 'respuestas')}`, value: `${opinions.avg.toLocaleString('es-CL', { maximumFractionDigits: 1 })} de 10` }] : []),
                    ]}
                />
                {monthsWithIncome > 1 ? <PanelMonthsCard title="Lo que ganaste por mes" empty="Aún no hay cobros registrados." months={monthly.map((row) => ({ key: row.month, label: row.label, amount: row.revenue, text: formatClp(row.revenue) }))} /> : null}
                <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-4 lg:grid-cols-2">
                    <PanelBarsCard title="Lo que más te piden" empty="Aparece con tus primeras citas." items={byService.map((row) => ({ key: row.serviceId ?? row.serviceName, label: row.serviceName, hint: plural(row.count, 'cita', 'citas'), value: formatClp(row.revenue), amount: row.count }))} />
                    <PanelBarsCard title={`${vocab.Clients} que más vienen`} empty="Aparecen cuando alguien vuelve." items={topClients.map((row, index) => ({ key: `${row.clientId ?? row.clientName}-${index}`, label: row.clientName, value: plural(row.count, 'cita', 'citas'), amount: row.count }))} />
                </div>
                {comments.length > 0 ? (
                    <SimpleListCard title="Lo que dicen de ti">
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
    };

    return (
        <div className="container-app panel-page py-4 lg:pt-0 lg:pb-8">
            <PanelPageHeader title="Estadísticas" />
            {body()}
        </div>
    );
}
