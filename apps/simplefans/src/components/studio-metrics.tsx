'use client';

import Link from 'next/link';
import { useMemo, useState } from 'react';
import {
    IconArrowRight,
    IconCheck,
    IconEye,
    IconGift,
    IconLink,
    IconPackage,
    IconTrendingUp,
    IconUsers,
} from '@tabler/icons-react';
import {
    formatApproximateCurrency,
    type FansAnalyticsSummary,
    type FansCurrencyCode,
} from '@/lib/fans-api';

type Props = {
    profile: any;
    analytics: FansAnalyticsSummary | null;
    wallet: {
        grossTotal: number;
        competitorFeeSaved?: number;
        directEntriesCount: number;
    } | null;
    posts: any[];
    tiers: any[];
    collections: any[];
    promoLinks: any[];
    vipPasses: any[];
    pendingOrdersCount: number;
    displayCurrency: FansCurrencyCode;
    canEditContent?: boolean;
    canViewStore?: boolean;
    canViewFinanzas?: boolean;
    onGoToPosts: () => void;
    onGoToStore: (subTab?: 'catalog' | 'campaigns' | 'orders') => void;
    onGoToFinanzas?: () => void;
    onNewPost?: () => void;
};

export function StudioMetricsDashboard({
    profile,
    analytics,
    wallet,
    posts = [],
    tiers = [],
    collections = [],
    promoLinks = [],
    vipPasses = [],
    pendingOrdersCount,
    displayCurrency,
    canEditContent = true,
    canViewStore = true,
    canViewFinanzas = true,
    onGoToPosts,
    onGoToStore,
    onGoToFinanzas,
    onNewPost,
}: Props) {
    const [chartRange, setChartRange] = useState<'7d' | '30d'>('7d');
    const baseCurrency = ((profile?.currency as FansCurrencyCode) || 'USD');
    const fmt = (amount: number) => formatApproximateCurrency(amount, baseCurrency, displayCurrency);

    const postMetrics = useMemo(() => {
        let totalViews = 0;
        let totalLikes = 0;
        let totalComments = 0;
        let totalUnlocks = 0;
        let ppvViews = 0;
        let postsRevenue = 0;

        for (const p of posts) {
            const views = Number(p.viewsCount ?? 0);
            const likes = Number(p.likesCount ?? 0);
            const comments = Number(p.commentsCount ?? 0);
            const unlocks = Number(p.unlocksCount ?? 0);
            const rev = typeof p.revenueAmount === 'number'
                ? p.revenueAmount
                : (p.visibility === 'ppv' ? unlocks * Number(p.ppvPriceAmount ?? 0) : 0) + Number(p.goalRaisedAmount ?? 0);

            totalViews += views;
            totalLikes += likes;
            totalComments += comments;
            totalUnlocks += unlocks;
            postsRevenue += rev;
            if (p.visibility === 'ppv') ppvViews += views;
        }

        const avgPpvConvPct = ppvViews > 0 ? Math.min(100, Math.round((totalUnlocks / ppvViews) * 1000) / 10) : null;
        const topPosts = [...posts]
            .sort((a, b) => {
                const revA = Number(a.revenueAmount ?? 0);
                const revB = Number(b.revenueAmount ?? 0);
                if (revB !== revA) return revB - revA;
                return Number(b.viewsCount ?? 0) - Number(a.viewsCount ?? 0);
            })
            .slice(0, 4);

        return {
            totalViews,
            totalLikes,
            totalComments,
            totalUnlocks,
            postsRevenue,
            avgPpvConvPct,
            topPosts,
        };
    }, [posts]);

    const storeMetrics = useMemo(() => {
        const promoClicks = promoLinks.reduce((s, p) => s + Number(p.clicksCount ?? 0), 0);
        const promoUses = promoLinks.reduce((s, p) => s + Number(p.conversionsCount ?? 0), 0);
        const promoConvPct = promoClicks > 0 ? Math.min(100, Math.round((promoUses / promoClicks) * 1000) / 10) : null;
        const vipRedemptions = vipPasses.reduce((s, v) => s + Number(v.redemptionsCount ?? 0), 0);
        const packSales = collections.reduce((s, c) => s + Number(c.salesCount ?? 0), 0);
        const packRevenue = collections.reduce((s, c) => s + Number(c.revenueAmount ?? ((c.salesCount ?? 0) * c.priceAmount)), 0);
        const tierSubscribers = tiers.reduce((s, t) => s + Number(t.subscribersCount ?? 0), 0);

        return {
            promoClicks,
            promoUses,
            promoConvPct,
            vipRedemptions,
            packSales,
            packRevenue,
            tierSubscribers,
        };
    }, [promoLinks, vipPasses, collections, tiers]);

    const activeSubscribers = analytics?.activeSubscribers ?? storeMetrics.tierSubscribers;
    const totalGross = wallet?.grossTotal ?? ((analytics?.byType?.subscription ?? 0) + (analytics?.byType?.ppv ?? 0) + (analytics?.byType?.tip ?? 0));

    const checklist = useMemo(() => {
        const steps = [
            {
                id: 'kyc',
                label: 'Verifica tu identidad',
                done: profile?.verificationStatus === 'verified',
                href: '/cuenta',
            },
            {
                id: 'payout',
                label: 'Activa cómo cobrar',
                done: Boolean(
                    profile?.mpConnected
                    || profile?.usdcConnected
                    || (profile?.acceptsTransfer && profile?.bankTransferData)
                    || (profile?.acceptsPaymentLink && profile?.paymentLinkUrl),
                ),
                onClick: canViewFinanzas ? onGoToFinanzas : undefined,
            },
            {
                id: 'catalog',
                label: 'Crea una suscripción o pack',
                done: tiers.length > 0 || collections.length > 0,
                onClick: canViewStore ? () => onGoToStore('catalog') : undefined,
            },
            {
                id: 'post',
                label: 'Sube tu primera publicación',
                done: posts.length > 0,
                onClick: canEditContent ? (onNewPost ?? onGoToPosts) : undefined,
            },
        ];
        const doneCount = steps.filter((s) => s.done).length;
        return { steps, doneCount, allDone: doneCount === steps.length };
    }, [
        profile?.verificationStatus,
        profile?.mpConnected,
        profile?.usdcConnected,
        profile?.acceptsTransfer,
        profile?.bankTransferData,
        profile?.acceptsPaymentLink,
        profile?.paymentLinkUrl,
        tiers.length,
        collections.length,
        posts.length,
        canViewFinanzas,
        canViewStore,
        canEditContent,
        onGoToFinanzas,
        onGoToStore,
        onNewPost,
        onGoToPosts,
    ]);

    const chartSeries = chartRange === '30d' && analytics?.dailySeries30d?.length
        ? analytics.dailySeries30d
        : (analytics?.dailySeries ?? []);

    const monthLabel = new Date().toLocaleDateString('es-CL', { month: 'long' });
    const pendingPayments = analytics?.pendingManualPayments ?? 0;

    return (
        <div className="space-y-4">
            {/* Resumen del mes: lo primero que el creador necesita ver al entrar. */}
            {analytics && canViewFinanzas ? (
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 fans-fade-in">
                    <div
                        className="col-span-2 sm:col-span-1 rounded-(--radius-card) p-5 space-y-1 shadow-sm"
                        style={{ background: 'var(--accent)', color: 'var(--accent-contrast)' }}
                    >
                        <div className="text-xs font-semibold opacity-85">Ingresos de {monthLabel}</div>
                        <div className="text-3xl font-bold tracking-tight">{fmt(analytics.monthNet ?? 0)}</div>
                        <div className="text-[11px] opacity-80">100% para ti · sin comisión por venta</div>
                    </div>
                    <div className="rounded-(--radius-card) border p-4 sm:p-5 space-y-1" style={{ borderColor: 'var(--border)', background: 'var(--surface)' }}>
                        <div className="text-xs font-semibold" style={{ color: 'var(--fg-muted)' }}>Suscriptores nuevos</div>
                        <div className="text-3xl font-bold tracking-tight">{analytics.newSubscribersThisMonth ?? 0}</div>
                        <div className="text-[11px]" style={{ color: 'var(--fg-muted)' }}>este mes · {activeSubscribers} {activeSubscribers === 1 ? 'activo' : 'activos'}</div>
                    </div>
                    <button
                        type="button"
                        onClick={onGoToFinanzas}
                        disabled={!onGoToFinanzas}
                        className="rounded-(--radius-card) border p-4 sm:p-5 space-y-1 text-left transition hover:opacity-90"
                        style={pendingPayments > 0
                            ? { borderColor: 'rgba(245,158,11,0.5)', background: 'rgba(245,158,11,0.10)' }
                            : { borderColor: 'var(--border)', background: 'var(--surface)' }}
                    >
                        <div className={`text-xs font-semibold ${pendingPayments > 0 ? 'text-amber-600 dark:text-amber-300' : ''}`} style={pendingPayments > 0 ? undefined : { color: 'var(--fg-muted)' }}>
                            Pagos por confirmar
                        </div>
                        <div className={`text-3xl font-bold tracking-tight ${pendingPayments > 0 ? 'text-amber-600 dark:text-amber-300' : ''}`}>{pendingPayments}</div>
                        <div className="text-[11px] inline-flex items-center gap-1" style={{ color: 'var(--fg-muted)' }}>
                            {pendingPayments > 0 ? <>Revisar comprobantes <IconArrowRight size={12} /></> : 'Todo al día'}
                        </div>
                    </button>
                </div>
            ) : null}
            {!checklist.allDone ? (
                <div className="rounded-(--radius-card) border p-4 space-y-2.5" style={{ borderColor: 'var(--border)', background: 'var(--surface)' }}>
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                        <div>
                            <span className="font-bold">Activa tu Estudio ({checklist.doneCount}/4 pasos)</span>
                            <span className="ml-2 text-[11px]" style={{ color: 'var(--fg-muted)' }}>
                                Completa estos pasos para cobrar sin comisiones desde el primer día.
                            </span>
                        </div>
                        <div className="h-2 w-28 rounded-full overflow-hidden" style={{ background: 'var(--bg)' }}>
                            <div
                                className="h-full transition-all rounded-full"
                                style={{
                                    width: `${Math.round((checklist.doneCount / checklist.steps.length) * 100)}%`,
                                    background: 'var(--accent)',
                                }}
                            />
                        </div>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
                        {checklist.steps.map((st) => {
                            const content = (
                                <div
                                    className="rounded-2xl p-2.5 text-xs flex items-center gap-2 transition hover:opacity-90"
                                    style={{
                                        background: st.done ? 'rgba(16,185,129,0.10)' : 'var(--bg-subtle)',
                                    }}
                                >
                                    <span
                                        className="h-5 w-5 rounded-full flex items-center justify-center shrink-0 text-[10px] font-bold"
                                        style={{
                                            background: st.done ? '#10B981' : 'var(--surface)',
                                            color: st.done ? '#ffffff' : 'var(--fg-muted)',
                                        }}
                                    >
                                        {st.done ? <IconCheck size={12} /> : '•'}
                                    </span>
                                    <span className={`font-semibold truncate ${st.done ? 'line-through opacity-75' : ''}`}>
                                        {st.label}
                                    </span>
                                </div>
                            );
                            if (st.href) {
                                return <Link key={st.id} href={st.href}>{content}</Link>;
                            }
                            if (st.onClick && !st.done) {
                                return <button key={st.id} type="button" onClick={st.onClick} className="text-left">{content}</button>;
                            }
                            return <div key={st.id}>{content}</div>;
                        })}
                    </div>
                </div>
            ) : null}
            {pendingOrdersCount > 0 && canViewStore ? (
                <div
                    className="rounded-(--radius-card) border px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs"
                    style={{ borderColor: 'rgba(245,158,11,0.45)', background: 'rgba(245,158,11,0.09)' }}
                >
                    <div>
                        <strong className="text-amber-700 dark:text-amber-300">
                            Tienes {pendingOrdersCount} pedido{pendingOrdersCount === 1 ? '' : 's'} personalizado{pendingOrdersCount === 1 ? '' : 's'} por entregar
                        </strong>
                        <span className="ml-2" style={{ color: 'var(--fg-muted)' }}>
                            Atiéndelos desde tu Tienda para liberar el pago.
                        </span>
                    </div>
                    <button
                        type="button"
                        onClick={() => onGoToStore('orders')}
                        className="h-8 rounded-(--radius-button) px-3 text-xs font-semibold inline-flex items-center gap-1"
                        style={{ background: 'var(--accent)', color: 'var(--accent-contrast)' }}
                    >
                        Ir a Pedidos <IconArrowRight size={13} />
                    </button>
                </div>
            ) : null}

            {/* Primary Performance KPIs */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                <div className="rounded-(--radius-card) border p-4 space-y-1" style={{ borderColor: 'var(--border)', background: 'var(--surface)' }}>
                    <div className="text-[11px] font-medium flex items-center gap-1" style={{ color: 'var(--fg-muted)' }}>
                        <IconUsers size={13} /> Suscriptores activos
                    </div>
                    <div className="text-xl font-bold">{activeSubscribers}</div>
                    <div className="text-[10px]" style={{ color: 'var(--fg-muted)' }}>
                        {tiers.length === 1 ? '1 plan activo' : `${tiers.length} planes activos`}
                    </div>
                </div>

                <div className="rounded-(--radius-card) border p-4 space-y-1" style={{ borderColor: 'var(--border)', background: 'var(--surface)' }}>
                    <div className="text-[11px] font-medium flex items-center gap-1" style={{ color: 'var(--fg-muted)' }}>
                        <IconEye size={13} /> Vistas e interacción
                    </div>
                    <div className="text-xl font-bold">{postMetrics.totalViews.toLocaleString('es-CL')}</div>
                    <div className="text-[10px]" style={{ color: 'var(--fg-muted)' }}>
                        {postMetrics.totalLikes} likes · {postMetrics.totalComments} comentarios
                    </div>
                </div>

                <div className="rounded-(--radius-card) border p-4 space-y-1" style={{ borderColor: 'var(--border)', background: 'var(--surface)' }}>
                    <div className="text-[11px] font-medium" style={{ color: 'var(--fg-muted)' }}>Conversión PPV</div>
                    <div className="text-xl font-bold">
                        {postMetrics.avgPpvConvPct !== null ? `${postMetrics.avgPpvConvPct}%` : `${postMetrics.totalUnlocks}`}
                    </div>
                    <div className="text-[10px]" style={{ color: 'var(--fg-muted)' }}>
                        {postMetrics.totalUnlocks} desbloqueo{postMetrics.totalUnlocks === 1 ? '' : 's'} · {storeMetrics.packSales} pack{storeMetrics.packSales === 1 ? '' : 's'}
                    </div>
                </div>

                <div className="rounded-(--radius-card) border p-4 space-y-1" style={{ borderColor: 'rgba(16,185,129,0.35)', background: 'rgba(16,185,129,0.08)' }}>
                    <div className="text-[11px] font-medium text-emerald-600 dark:text-emerald-400">Rendimiento acumulado</div>
                    <div className="text-xl font-bold text-emerald-600 dark:text-emerald-400">
                        {fmt(totalGross)}
                    </div>
                    <div className="text-[10px]" style={{ color: 'var(--fg-muted)' }}>
                        {wallet?.directEntriesCount ?? 0} compras · ahorro +{fmt(wallet?.competitorFeeSaved ?? Math.round(totalGross * 0.2))}
                    </div>
                </div>
            </div>

            {/* Direct Revenue Evolution Chart (7d / 30d) */}
            {analytics ? (
                <div className="rounded-(--radius-card) border p-5 space-y-4" style={{ borderColor: 'var(--border)', background: 'var(--surface)' }}>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                            <h3 className="text-sm font-bold flex items-center gap-1.5">
                                <IconTrendingUp size={16} style={{ color: 'var(--accent-ink)' }} />
                                Evolución de ventas ({chartRange === '30d' ? 'últimos 30 días' : 'últimos 7 días'})
                            </h3>
                            <p className="text-xs" style={{ color: 'var(--fg-muted)' }}>
                                Desglose por fuente de ingreso en tu cuenta.
                            </p>
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                            <div className="inline-flex rounded-full border p-0.5 text-[11px]" style={{ borderColor: 'var(--border)', background: 'var(--bg)' }}>
                                {([
                                    { id: '7d', label: '7 días' },
                                    { id: '30d', label: '30 días' },
                                ] as const).map((r) => (
                                    <button
                                        key={r.id}
                                        type="button"
                                        onClick={() => setChartRange(r.id)}
                                        className="h-6 rounded-full px-2.5 font-bold transition"
                                        style={{
                                            background: chartRange === r.id ? 'var(--accent-subtle)' : 'transparent',
                                            color: chartRange === r.id ? 'var(--accent-ink)' : 'var(--fg-muted)',
                                        }}
                                    >
                                        {r.label}
                                    </button>
                                ))}
                            </div>
                        </div>
                    </div>

                    <div className="flex flex-wrap gap-2 text-[11px]">
                        <span className="rounded-full px-2.5 py-1 border" style={{ borderColor: 'var(--border)', background: 'var(--bg)' }}>
                            Suscripciones: <strong>{fmt(analytics.byType.subscription)}</strong>
                        </span>
                        <span className="rounded-full px-2.5 py-1 border" style={{ borderColor: 'var(--border)', background: 'var(--bg)' }}>
                            Desbloqueos: <strong>{fmt(analytics.byType.ppv)}</strong>
                        </span>
                        <span className="rounded-full px-2.5 py-1 border" style={{ borderColor: 'var(--border)', background: 'var(--bg)' }}>
                            Aportes: <strong>{fmt(analytics.byType.tip)}</strong>
                        </span>
                    </div>

                    <div
                        className="grid gap-1.5 items-end h-28 pt-2"
                        style={{ gridTemplateColumns: `repeat(${Math.max(1, chartSeries.length)}, minmax(0, 1fr))` }}
                    >
                        {(() => {
                            const maxGross = Math.max(1, ...chartSeries.map((d) => d.gross));
                            const showEveryLabel = chartRange === '7d';
                            return chartSeries.map((d, idx) => {
                                const heightPct = d.gross > 0 ? Math.max(14, Math.round((d.gross / maxGross) * 100)) : 6;
                                const showX = showEveryLabel || idx === 0 || idx === chartSeries.length - 1 || idx % 5 === 0;
                                return (
                                    <div
                                        key={d.dateIso}
                                        title={`${d.dayLabel}: ${d.gross > 0 ? fmt(d.gross) : 'Sin ventas'}`}
                                        className="flex flex-col items-center gap-1 h-full justify-end min-w-0"
                                    >
                                        {chartRange === '7d' ? (
                                            <span className="text-[10px] font-semibold truncate max-w-full" style={{ color: d.gross > 0 ? 'var(--fg)' : 'var(--fg-muted)' }}>
                                                {d.gross > 0 ? fmt(d.gross) : ''}
                                            </span>
                                        ) : null}
                                        <div
                                            className="w-full max-w-8 rounded-t-md transition-all"
                                            style={{
                                                height: `${heightPct}%`,
                                                background: d.gross > 0 ? 'var(--accent)' : 'var(--border)',
                                                opacity: d.gross > 0 ? 1 : 0.45,
                                            }}
                                        />
                                        <span className="text-[10px] capitalize whitespace-nowrap overflow-visible leading-none" style={{ color: 'var(--fg-muted)' }}>
                                            {showX ? d.dayLabel : ''}
                                        </span>
                                    </div>
                                );
                            });
                        })()}
                    </div>
                </div>
            ) : null}

            {/* Top Content & Campaigns Performance */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {/* Top Publications */}
                <div className="rounded-(--radius-card) border p-4 space-y-3" style={{ borderColor: 'var(--border)', background: 'var(--surface)' }}>
                    <div className="flex items-center justify-between gap-2">
                        <h3 className="text-sm font-bold">Publicaciones destacadas ({posts.length})</h3>
                        {canEditContent ? (
                            <button
                                type="button"
                                onClick={onGoToPosts}
                                className="text-xs font-semibold hover:underline"
                                style={{ color: 'var(--accent-ink)' }}
                            >
                                Ver todas →
                            </button>
                        ) : null}
                    </div>
                    {postMetrics.topPosts.length === 0 ? (
                        <p className="text-xs py-3" style={{ color: 'var(--fg-muted)' }}>
                            Aún no tienes publicaciones registradas.
                        </p>
                    ) : (
                        <div className="space-y-2">
                            {postMetrics.topPosts.map((p) => {
                                const rev = Number(p.revenueAmount ?? 0);
                                return (
                                    <div key={p.id} className="rounded-2xl border p-2.5 text-xs flex items-center justify-between gap-2" style={{ borderColor: 'var(--border)', background: 'var(--bg)' }}>
                                        <div className="min-w-0">
                                            <div className="font-bold truncate">{p.caption || 'Sin texto'}</div>
                                            <div className="text-[11px]" style={{ color: 'var(--fg-muted)' }}>
                                                {Number(p.viewsCount ?? 0)} vistas · {Number(p.likesCount ?? 0)} likes
                                                {p.visibility === 'ppv' ? ` · ${Number(p.unlocksCount ?? 0)} compras` : ''}
                                            </div>
                                        </div>
                                        <div className="shrink-0 font-bold" style={{ color: rev > 0 ? '#10B981' : 'var(--fg-muted)' }}>
                                            {rev > 0 ? fmt(rev) : 'Gratis'}
                                        </div>
                                    </div>
                                );
                            })}
                        </div>
                    )}
                </div>

                {/* Store & Campaigns Performance */}
                <div className="rounded-(--radius-card) border p-4 space-y-3" style={{ borderColor: 'var(--border)', background: 'var(--surface)' }}>
                    <div className="flex items-center justify-between gap-2">
                        <h3 className="text-sm font-bold">Rendimiento de Tienda y Campañas</h3>
                        {canViewStore ? (
                            <button
                                type="button"
                                onClick={() => onGoToStore('campaigns')}
                                className="text-xs font-semibold hover:underline"
                                style={{ color: 'var(--accent-ink)' }}
                            >
                                Ir a Tienda →
                            </button>
                        ) : null}
                    </div>

                    <div className="grid grid-cols-3 gap-2">
                        <div className="rounded-2xl border p-2.5 text-xs" style={{ borderColor: 'var(--border)', background: 'var(--bg)' }}>
                            <div className="text-[10px] flex items-center gap-1" style={{ color: 'var(--fg-muted)' }}>
                                <IconLink size={11} /> Clics campañas
                            </div>
                            <div className="text-sm font-bold mt-0.5">{storeMetrics.promoClicks}</div>
                            <div className="text-[10px]" style={{ color: 'var(--fg-muted)' }}>
                                {storeMetrics.promoUses} usos{storeMetrics.promoConvPct !== null ? ` (${storeMetrics.promoConvPct}%)` : ''}
                            </div>
                        </div>
                        <div className="rounded-2xl border p-2.5 text-xs" style={{ borderColor: 'var(--border)', background: 'var(--bg)' }}>
                            <div className="text-[10px] flex items-center gap-1" style={{ color: 'var(--fg-muted)' }}>
                                <IconGift size={11} /> Pases canjeados
                            </div>
                            <div className="text-sm font-bold mt-0.5">{storeMetrics.vipRedemptions}</div>
                            <div className="text-[10px]" style={{ color: 'var(--fg-muted)' }}>
                                {vipPasses.length} pase{vipPasses.length === 1 ? '' : 's'} creados
                            </div>
                        </div>
                        <div className="rounded-2xl border p-2.5 text-xs" style={{ borderColor: 'var(--border)', background: 'var(--bg)' }}>
                            <div className="text-[10px] flex items-center gap-1" style={{ color: 'var(--fg-muted)' }}>
                                <IconPackage size={11} /> Packs vendidos
                            </div>
                            <div className="text-sm font-bold mt-0.5">{storeMetrics.packSales}</div>
                            <div className="text-[10px] font-semibold" style={{ color: 'var(--accent-ink)' }}>
                                {fmt(storeMetrics.packRevenue)}
                            </div>
                        </div>
                    </div>

                    {promoLinks.length > 0 ? (
                        <div className="space-y-1.5">
                            {promoLinks.slice(0, 3).map((pl) => (
                                <div key={pl.id} className="rounded-xl px-2.5 py-2 text-xs flex items-center justify-between gap-2" style={{ background: 'var(--bg)' }}>
                                    <span className="truncate font-semibold">
                                        {pl.code} <span className="font-normal" style={{ color: 'var(--fg-muted)' }}>({pl.sourceLabel})</span>
                                    </span>
                                    <span className="text-[11px] shrink-0" style={{ color: 'var(--fg-muted)' }}>
                                        {pl.clicksCount} clics · <strong>{pl.conversionsCount}</strong> usos
                                    </span>
                                </div>
                            ))}
                        </div>
                    ) : (
                        <p className="text-xs" style={{ color: 'var(--fg-muted)' }}>
                            Crea enlaces de campaña en Tienda para medir clics y conversiones desde tus redes.
                        </p>
                    )}

                    {tiers.length > 0 ? (
                        <div className="pt-2 border-t space-y-1.5" style={{ borderColor: 'var(--border)' }}>
                            <div className="text-[11px] font-bold" style={{ color: 'var(--fg-muted)' }}>
                                Desglose por suscripción
                            </div>
                            {tiers.map((t) => {
                                const tierCurr = (t.currency || baseCurrency) as FansCurrencyCode;
                                const estRev = Number(t.revenueAmount ?? ((t.subscribersCount ?? 0) * t.priceAmount));
                                return (
                                    <div key={t.id} className="rounded-xl px-2.5 py-1.5 text-xs flex items-center justify-between gap-2" style={{ background: 'var(--bg)' }}>
                                        <div className="min-w-0 flex items-center gap-1.5">
                                            <span className="font-bold truncate">{t.name}</span>
                                            {t.isActive === false ? (
                                                <span className="rounded-full px-1.5 py-0.5 text-[9px] font-bold bg-amber-500/15 text-amber-600 shrink-0">
                                                    Pausado
                                                </span>
                                            ) : null}
                                        </div>
                                        <div className="shrink-0 flex items-center gap-2 text-[11px]">
                                            <span style={{ color: 'var(--fg-muted)' }}>
                                                {t.subscribersCount ?? 0} sub{(t.subscribersCount ?? 0) === 1 ? '' : 's'}
                                            </span>
                                            <span className="font-bold" style={{ color: estRev > 0 ? '#10B981' : 'var(--fg-muted)' }}>
                                                {formatApproximateCurrency(estRev, tierCurr, displayCurrency)}/ciclo
                                            </span>
                                        </div>
                                    </div>
                                );
                            })}
                        </div>
                    ) : null}
                </div>
            </div>
        </div>
    );
}
