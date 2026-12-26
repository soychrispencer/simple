'use client';

import { useCallback, type ReactNode } from 'react';
import { PanelFiguresCard, PanelInsightsPage, PanelInsightsView, PanelPageHeader, PanelRankCard } from '@simple/ui/panel';
import { SimpleListCard } from '@simple/ui/layout';
import { apiFetch, countOf, type InsightPeriod } from '@simple/utils';
import { creatorMetrics } from '@/components/creator-today-card';
import { convertFansAmount, formatFansMoney, type FansCurrencyCode, type FansInsights } from '@/lib/fans-api';

type Props = {
    profile: any;
    activeSubscribers: number;
    posts: any[];
    tiers: any[];
    collections: any[];
    promoLinks: any[];
    vipPasses: any[];
    displayCurrency: FansCurrencyCode;
    canEditContent: boolean;
    canViewStore: boolean;
    canViewFinanzas: boolean;
    /** Los enlaces a su página, bajo el título. */
    actions?: ReactNode;
    onGoToPosts: () => void;
    onGoToStore: (subTab?: 'catalog' | 'campaigns' | 'orders') => void;
};

const total = (rows: any[], valueOf: (row: any) => unknown) => rows.reduce((sum: number, row) => sum + Number(valueOf(row) ?? 0), 0);
const always = () => false;

/** Estadísticas del creador. Los montos son para quien puede ver el dinero; lo demás lo ve todo su equipo. */
export function StudioMetricsDashboard(props: Props) {
    const { profile, actions, canViewFinanzas, displayCurrency } = props;
    const load = useCallback(async (period: InsightPeriod) => (
        (await apiFetch<{ insights?: FansInsights }>(`/api/fans/studio/insights?profileId=${profile.id}&period=${period}`)).data?.insights ?? null
    ), [profile.id]);

    if (!canViewFinanzas) {
        return (
            <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-4">
                <PanelPageHeader className="mb-0! lg:mb-0!" title="Estadísticas" actions={actions} />
                <PageNumbers {...props} />
            </div>
        );
    }
    return (
        <PanelInsightsPage load={load} isEmpty={always} empty="" actions={actions}>
            {(data, busy) => {
                const metrics = creatorMetrics((profile.currency as FansCurrencyCode) || 'USD', displayCurrency);
                return (
                    <div className="grid grid-cols-[minmax(0,1fr)] gap-4">
                        <PanelInsightsView data={data} busy={busy} metrics={metrics} action={(lead) => (lead === 'earned' ? { label: 'Ver mis pagos', href: '/studio?tab=payouts' } : undefined)}>
                            <PanelRankCard title="Lo que más te deja" unit={['venta', 'ventas']} money={metrics[0]!.money} items={data.lists.kinds} />
                        </PanelInsightsView>
                        <PageNumbers {...props} />
                    </div>
                );
            }}
        </PanelInsightsPage>
    );
}

/** Lo acumulado de la página: publicaciones, suscripciones y campañas. No cambia con el período. */
function PageNumbers({ profile, activeSubscribers, posts, tiers, collections, promoLinks, vipPasses, displayCurrency, canEditContent, canViewStore, onGoToPosts, onGoToStore }: Props) {
    const money = (amount: number, from: FansCurrencyCode) => formatFansMoney(convertFansAmount(amount, from, displayCurrency), displayCurrency);
    const currency = (profile.currency as FansCurrencyCode) || 'USD';
    const topPosts = [...posts]
        .sort((a, b) => Number(b.revenueAmount ?? 0) - Number(a.revenueAmount ?? 0) || Number(b.viewsCount ?? 0) - Number(a.viewsCount ?? 0))
        .slice(0, 4);
    const campaigns = [
        { label: 'Visitas desde tus enlaces', value: total(promoLinks, (row) => row.clicksCount) },
        { label: 'Compras con tus códigos', value: total(promoLinks, (row) => row.conversionsCount) },
        { label: 'Pases usados', value: total(vipPasses, (row) => row.redemptionsCount) },
        { label: 'Packs vendidos', value: total(collections, (row) => row.salesCount) },
    ].filter((row) => row.value > 0);

    return (
        <>
            <PanelFiguresCard
                wide
                title="Tu página"
                detail="Desde que la abriste"
                figures={[
                    { label: activeSubscribers === 1 ? 'Suscriptor' : 'Suscriptores', value: activeSubscribers.toLocaleString('es-CL') },
                    { label: 'Publicaciones', value: posts.length.toLocaleString('es-CL') },
                    { label: 'Vistas', value: total(posts, (post) => post.viewsCount).toLocaleString('es-CL') },
                    { label: 'Me gusta', value: total(posts, (post) => post.likesCount).toLocaleString('es-CL') },
                    { label: 'Comentarios', value: total(posts, (post) => post.commentsCount).toLocaleString('es-CL') },
                ]}
            />
            <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-4 lg:grid-cols-2">
                {topPosts.length > 0 ? (
                    <SimpleListCard title="Lo que mejor funciona" seeAll={canEditContent ? { label: 'Ver todo', onClick: onGoToPosts } : undefined}>
                        {topPosts.map((post) => {
                            const revenue = Number(post.revenueAmount ?? 0);
                            return (
                                <li key={post.id} className="simple-row justify-between">
                                    <span className="min-w-0"><span className="simple-row__title">{post.caption || 'Sin texto'}</span><span className="block text-sm text-(--fg-muted)">{countOf(Number(post.viewsCount ?? 0), 'vista', 'vistas')}, {Number(post.likesCount ?? 0).toLocaleString('es-CL')} me gusta{post.visibility === 'ppv' ? `, ${countOf(Number(post.unlocksCount ?? 0), 'compra', 'compras')}` : ''}</span></span>
                                    {revenue > 0 ? <span className="simple-row__end font-semibold">{money(revenue, currency)}</span> : null}
                                </li>
                            );
                        })}
                    </SimpleListCard>
                ) : null}
                {tiers.length > 0 ? (
                    <SimpleListCard title="Suscripciones" seeAll={canViewStore ? { label: 'Ver todo', onClick: () => onGoToStore('catalog') } : undefined}>
                        {tiers.map((tier) => (
                            <li key={tier.id} className="simple-row justify-between">
                                <span className="min-w-0"><span className="simple-row__title">{tier.name}</span><span className="block text-sm text-(--fg-muted)">{countOf(tier.subscribersCount ?? 0, 'suscriptor', 'suscriptores')}{tier.isActive === false ? ', en pausa' : ''}</span></span>
                                <span className="simple-row__end font-semibold">{money(Number(tier.revenueAmount ?? ((tier.subscribersCount ?? 0) * tier.priceAmount)), (tier.currency || currency) as FansCurrencyCode)}</span>
                            </li>
                        ))}
                    </SimpleListCard>
                ) : null}
                {campaigns.length > 0 && canViewStore ? (
                    <SimpleListCard title="Tus campañas" seeAll={{ label: 'Ver todo', onClick: () => onGoToStore('campaigns') }}>
                        {campaigns.map((row) => <li key={row.label} className="simple-row justify-between"><span>{row.label}</span><span className="font-semibold">{row.value.toLocaleString('es-CL')}</span></li>)}
                    </SimpleListCard>
                ) : null}
            </div>
        </>
    );
}
