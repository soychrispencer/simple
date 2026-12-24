'use client';

import Link from 'next/link';
import { useMemo, useState } from 'react';
import {
    convertFansAmount,
    formatFansMoney,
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
    const money = (amount: number, from: FansCurrencyCode) => formatFansMoney(convertFansAmount(amount, from, displayCurrency), displayCurrency);
    const fmt = (amount: number) => money(amount, baseCurrency);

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
                href: '/cuenta?tab=verification',
            },
            {
                id: 'payout',
                label: 'Elige cómo te pagan',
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
                label: 'Crea tu primera suscripción',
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
    const nextStep = checklist.steps.find((step) => !step.done);
    const maxGross = Math.max(1, ...chartSeries.map((day) => day.gross));
    const chartTotal = chartSeries.reduce((sum, day) => sum + day.gross, 0);
    const campaignRows = [
        { label: 'Visitas desde tus enlaces', value: storeMetrics.promoClicks },
        { label: 'Compras con tus códigos', value: storeMetrics.promoUses },
        { label: 'Pases usados', value: storeMetrics.vipRedemptions },
        { label: 'Packs vendidos', value: storeMetrics.packSales },
    ].filter((row) => row.value > 0);

    return (
        <div className="grid grid-cols-[minmax(0,1fr)] gap-8">
            {!checklist.allDone ? (
                <section className="simple-card simple-card--signal grid gap-5 p-6">
                    <div className="flex items-start justify-between gap-4">
                        <div><p>Te faltan {checklist.steps.length - checklist.doneCount} de {checklist.steps.length} pasos</p><h2 className="type-section-title mt-1">{nextStep?.label}</h2></div>
                    </div>
                    <progress className="simple-progress bg-black/15! [&::-webkit-progress-bar]:bg-transparent! [&::-webkit-progress-value]:bg-black!" max={checklist.steps.length} value={checklist.doneCount} aria-label="Pasos listos" />
                    {nextStep?.href ? <Link href={nextStep.href} className="simple-card__button">Hacerlo ahora</Link> : nextStep?.onClick ? <button type="button" onClick={nextStep.onClick} className="simple-card__button">Hacerlo ahora</button> : null}
                </section>
            ) : null}

            {pendingPayments > 0 || (pendingOrdersCount > 0 && canViewStore) ? (
                <ul className="simple-card px-5 py-2">
                    {pendingPayments > 0 ? <li className="simple-row justify-between"><span className="simple-row__title simple-row__title--wrap">{pendingPayments} {pendingPayments === 1 ? 'pago por confirmar' : 'pagos por confirmar'}</span>{onGoToFinanzas ? <button type="button" onClick={onGoToFinanzas} className="simple-chip simple-chip--ink shrink-0">Revisar</button> : null}</li> : null}
                    {pendingOrdersCount > 0 && canViewStore ? <li className="simple-row justify-between"><span className="simple-row__title simple-row__title--wrap">{pendingOrdersCount} {pendingOrdersCount === 1 ? 'pedido por entregar' : 'pedidos por entregar'}</span><button type="button" onClick={() => onGoToStore('orders')} className="simple-chip simple-chip--ink shrink-0">Ver</button></li> : null}
                </ul>
            ) : null}

            {analytics && canViewFinanzas ? (
                <section className="simple-card grid grid-cols-[minmax(0,1fr)] gap-6 p-5 lg:p-7">
                    <div>
                        <p className="text-(--fg-muted) first-letter:uppercase">Ventas de {monthLabel}</p>
                        <p className="mt-1 text-[2.75rem] leading-none font-semibold tracking-tight">{fmt(analytics.monthNet ?? 0)}</p>
                        <p className="mt-2 text-(--fg-muted)">Llevas {fmt(totalGross)} en total.</p>
                    </div>
                    <div className="flex gap-2">
                        {([['7d', '7 días'], ['30d', '30 días']] as const).map(([id, label]) => <button key={id} type="button" onClick={() => setChartRange(id)} aria-pressed={chartRange === id} className="simple-chip simple-chip--soft">{label}</button>)}
                    </div>
                    {chartTotal > 0 ? (
                        <div className="grid gap-2">
                            <svg viewBox={`0 0 ${chartSeries.length} 100`} preserveAspectRatio="none" className="h-36 w-full overflow-visible" role="img" aria-label={`Vendiste ${fmt(chartTotal)} en ${chartRange === '7d' ? '7' : '30'} días`}>
                                {chartSeries.map((day, index) => (
                                    <line key={day.dateIso} x1={index + 0.5} x2={index + 0.5} y1={94} y2={94 - Math.round((day.gross / maxGross) * 86)} vectorEffect="non-scaling-stroke" strokeLinecap="round" strokeWidth={chartRange === '7d' ? 14 : 6} className={day.gross > 0 ? 'stroke-(--fg)' : 'stroke-(--bg-muted)'}>
                                        <title>{`${day.dayLabel}: ${fmt(day.gross)}`}</title>
                                    </line>
                                ))}
                            </svg>
                            <div className="flex justify-between text-sm text-(--fg-muted)">
                                {chartRange === '7d' ? chartSeries.map((day) => <span key={day.dateIso} className="flex-1 text-center capitalize">{day.dayLabel}</span>) : <><span>{chartSeries[0]?.dayLabel}</span><span>{chartSeries.at(-1)?.dayLabel}</span></>}
                            </div>
                        </div>
                    ) : <p className="text-(--fg-muted)">No hubo ventas en estos días.</p>}
                    {analytics.byType.subscription + analytics.byType.ppv + analytics.byType.tip > 0 ? (
                        <dl className="border-t border-(--border)">
                            <div className="simple-row justify-between"><dt>Suscripciones</dt><dd className="font-semibold">{fmt(analytics.byType.subscription)}</dd></div>
                            <div className="simple-row justify-between"><dt>Contenido suelto</dt><dd className="font-semibold">{fmt(analytics.byType.ppv)}</dd></div>
                            <div className="simple-row justify-between"><dt>Propinas</dt><dd className="font-semibold">{fmt(analytics.byType.tip)}</dd></div>
                        </dl>
                    ) : null}
                </section>
            ) : null}

            <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                {([
                    [activeSubscribers, activeSubscribers === 1 ? 'suscriptor' : 'suscriptores'],
                    [analytics?.newSubscribersThisMonth ?? 0, 'nuevos este mes'],
                    [postMetrics.totalViews, 'vistas'],
                    [postMetrics.totalLikes, 'me gusta'],
                ] as const).map(([value, label]) => <div key={label} className="simple-card simple-stat p-5"><p className="simple-stat__value">{value.toLocaleString('es-CL')}</p><p className="simple-stat__label">{label}</p></div>)}
            </section>

            {postMetrics.topPosts.length > 0 ? (
                <section className="grid grid-cols-[minmax(0,1fr)] gap-3">
                    <div className="flex items-center justify-between gap-4"><h2 className="type-section-title">Lo que mejor funciona</h2>{canEditContent ? <button type="button" onClick={onGoToPosts} className="simple-link">Ver todo</button> : null}</div>
                    <ul className="simple-card px-5 py-2">
                        {postMetrics.topPosts.map((post) => {
                            const revenue = Number(post.revenueAmount ?? 0);
                            const unlocks = Number(post.unlocksCount ?? 0);
                            return (
                                <li key={post.id} className="simple-row justify-between">
                                    <span className="min-w-0"><span className="simple-row__title">{post.caption || 'Sin texto'}</span><span className="block text-sm text-(--fg-muted)">{Number(post.viewsCount ?? 0).toLocaleString('es-CL')} vistas, {Number(post.likesCount ?? 0).toLocaleString('es-CL')} me gusta{post.visibility === 'ppv' ? `, ${unlocks} ${unlocks === 1 ? 'compra' : 'compras'}` : ''}</span></span>
                                    {revenue > 0 ? <span className="simple-row__end font-semibold">{fmt(revenue)}</span> : null}
                                </li>
                            );
                        })}
                    </ul>
                </section>
            ) : null}

            {tiers.length > 0 ? (
                <section className="grid grid-cols-[minmax(0,1fr)] gap-3">
                    <h2 className="type-section-title">Suscripciones</h2>
                    <ul className="simple-card px-5 py-2">
                        {tiers.map((tier) => {
                            const revenue = Number(tier.revenueAmount ?? ((tier.subscribersCount ?? 0) * tier.priceAmount));
                            return (
                                <li key={tier.id} className="simple-row justify-between">
                                    <span className="min-w-0"><span className="simple-row__title">{tier.name}</span><span className="block text-sm text-(--fg-muted)">{tier.subscribersCount ?? 0} {(tier.subscribersCount ?? 0) === 1 ? 'suscriptor' : 'suscriptores'}{tier.isActive === false ? ', en pausa' : ''}</span></span>
                                    <span className="simple-row__end font-semibold">{money(revenue, (tier.currency || baseCurrency) as FansCurrencyCode)}</span>
                                </li>
                            );
                        })}
                    </ul>
                </section>
            ) : null}

            {campaignRows.length > 0 && canViewStore ? (
                <section className="grid grid-cols-[minmax(0,1fr)] gap-3">
                    <div className="flex items-center justify-between gap-4"><h2 className="type-section-title">Tus campañas</h2><button type="button" onClick={() => onGoToStore('campaigns')} className="simple-link">Ver todo</button></div>
                    <dl className="simple-card px-5 py-2">{campaignRows.map((row) => <div key={row.label} className="simple-row justify-between"><dt>{row.label}</dt><dd className="font-semibold">{row.value}</dd></div>)}</dl>
                </section>
            ) : null}
        </div>
    );
}
