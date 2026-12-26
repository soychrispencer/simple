'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import {
    fetchListingInsights,
    fetchSubscriptionCatalog,
    type InsightPeriod,
    type ListingInsights,
    type SubscriptionCatalogResponse,
} from '@simple/utils';
import { PanelButton, PanelButtonLink, PanelCard, PanelInsightsPage, PanelInsightsView, PanelPageHeader, PanelRankCard } from '../panel/index.js';

const noMovement = ({ active, totals }: ListingInsights) => active === 0 && totals.visits + totals.contacts + totals.saved === 0;

/** Estadísticas del panel: explica qué falta cuando el plan o el rol no las incluyen. */
export function MarketplaceAnalyticsPage({ vertical, contactsLabel }: {
    vertical: 'autos' | 'propiedades';
    /** Cómo se llama a los interesados: «contactos», «consultas». */
    contactsLabel: string;
}) {
    const load = useCallback((period: InsightPeriod) => fetchListingInsights(vertical, period), [vertical]);
    const [catalog, setCatalog] = useState<SubscriptionCatalogResponse | null>(null);
    const [catalogUnavailable, setCatalogUnavailable] = useState(false);
    const [loading, setLoading] = useState(true);

    useEffect(() => {
        let cancelled = false;
        void (async () => {
            try {
                const subscriptionCatalog = await fetchSubscriptionCatalog(vertical);
                if (cancelled) return;
                if (!subscriptionCatalog) {
                    setCatalogUnavailable(true);
                    return;
                }
                setCatalog(subscriptionCatalog);
            } catch {
                if (!cancelled) setCatalogUnavailable(true);
            } finally {
                if (!cancelled) setLoading(false);
            }
        })();
        return () => {
            cancelled = true;
        };
    }, [vertical]);

    const isCompanyAgent = catalog?.accountContext?.role === 'agent';
    const analyticsEnabled = catalog?.entitlements?.capabilities.analytics === true && !isCompanyAgent;
    const isIndividual = catalog?.accountContext?.accountKind === 'individual';

    return (
        <div className="container-app panel-page py-4 lg:pt-0 lg:pb-8">
            {loading || !analyticsEnabled ? <PanelPageHeader title="Estadísticas" /> : null}

            {!loading && catalogUnavailable ? (
                <PanelCard size="md" className="space-y-4">
                    <div>
                        <p className="text-base font-semibold text-(--fg)">
                            No pudimos consultar tu acceso a estadísticas
                        </p>
                        <p className="mt-1 text-sm leading-6 text-(--fg-muted)">
                            Revisa el estado de tu cuenta e inténtalo de nuevo.
                        </p>
                    </div>
                    <Link href="/panel/mi-cuenta/suscripcion">
                        <PanelButton variant="secondary">Revisar mi cuenta</PanelButton>
                    </Link>
                </PanelCard>
            ) : !loading && !analyticsEnabled ? (
                <PanelCard size="md" className="space-y-4">
                    <div>
                        <p className="text-base font-semibold text-(--fg)">
                            {isCompanyAgent
                                ? 'Estadísticas para administradores del espacio'
                                : isIndividual
                                    ? 'Estadísticas para una actividad profesional'
                                    : 'Conoce qué está funcionando'}
                        </p>
                        <p className="mt-1 text-sm leading-6 text-(--fg-muted)">
                            {isCompanyAgent
                                ? 'El dueño o administrador del espacio puede revisar las métricas y el plan. Tus publicaciones y contactos asignados siguen disponibles.'
                                : isIndividual
                                    ? 'Configura tu actividad como profesional o empresa para habilitar métricas detalladas.'
                                    : `Las métricas detalladas están incluidas en el plan Profesional. Tus publicaciones y ${contactsLabel} siguen disponibles.`}
                        </p>
                    </div>
                    <Link href={isCompanyAgent ? '/panel' : isIndividual ? '/panel/mi-negocio' : '/panel/mi-cuenta/suscripcion'}>
                        <PanelButton variant="secondary">
                            {isCompanyAgent ? 'Volver a mi panel' : isIndividual ? 'Configurar mi actividad' : 'Ver mi plan'}
                        </PanelButton>
                    </Link>
                </PanelCard>
            ) : loading ? null : (
                <PanelInsightsPage
                    load={load}
                    isEmpty={noMovement}
                    empty="Publica tu primer aviso y aquí verás cuántos lo visitan y te escriben."
                    emptyAction={<PanelButtonLink variant="primary" href="/panel/publicar">Publicar</PanelButtonLink>}
                >
                    {(data, busy) => (
                        <PanelInsightsView
                            data={data}
                            busy={busy}
                            action={() => ({ label: 'Conseguir más visitas', href: '/panel/publicidad' })}
                            metrics={[
                                { key: 'visits', label: 'Visitas', title: 'Te visitaron', unit: ['visita', 'visitas'], lead: true },
                                { key: 'contacts', label: 'Interesados', unit: ['interesado', 'interesados'], lead: true },
                                { key: 'contactRate', label: 'De las visitas te escribe', money: (value) => `${value}%`, dashAtZero: true, detail: null },
                                { key: 'saved', label: 'Veces guardados', unit: ['vez', 'veces'], lead: true },
                                { key: 'followers', label: 'Seguidores nuevos' },
                            ]}
                        >
                            <PanelRankCard title="Los más visitados" unit={['visita', 'visitas']} items={data.lists.visited} />
                            <PanelRankCard title="Por los que más te escriben" unit={['interesado', 'interesados']} items={data.lists.contacted} />
                            <PanelRankCard title="Los más guardados" unit={['vez', 'veces']} items={data.lists.saved} />
                        </PanelInsightsView>
                    )}
                </PanelInsightsPage>
            )}
        </div>
    );
}
