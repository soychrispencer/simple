'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import {
    fetchMarketplaceOperatorAnalytics,
    fetchSubscriptionCatalog,
    type MarketplaceOperatorAnalytics,
    type SubscriptionCatalogResponse,
} from '@simple/utils';
import { MarketplaceOperatorAnalyticsView, PanelButton, PanelButtonLink, PanelCard, PanelEmptyState, PanelPageHeader } from '../panel/index.js';

/** Estadísticas del panel: explica qué falta cuando el plan o el rol no las incluyen. */
export function MarketplaceAnalyticsPage({ vertical, contactsLabel }: {
    vertical: 'autos' | 'propiedades';
    /** Cómo se llama a los interesados: «contactos», «consultas». */
    contactsLabel: string;
}) {
    const [analytics, setAnalytics] = useState<MarketplaceOperatorAnalytics | null>(null);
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

                if (
                    subscriptionCatalog.entitlements?.capabilities.analytics === true
                    && subscriptionCatalog.accountContext?.role !== 'agent'
                ) {
                    try {
                        const data = await fetchMarketplaceOperatorAnalytics(vertical);
                        if (!cancelled) setAnalytics(data);
                    } catch {
                        if (!cancelled) setAnalytics(null);
                    }
                }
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
            <PanelPageHeader
                title="Estadísticas"
                description="Métricas de tu operación y publicaciones"
            />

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
                    <Link href={isCompanyAgent ? '/panel' : isIndividual ? '/panel/mi-negocio/configuraciones' : '/panel/mi-cuenta/suscripcion'}>
                        <PanelButton variant="secondary">
                            {isCompanyAgent ? 'Volver a mi panel' : isIndividual ? 'Configurar mi actividad' : 'Ver mi plan'}
                        </PanelButton>
                    </Link>
                </PanelCard>
            ) : analytics && analytics.summary.totalListings === 0 && analytics.summary.views === 0 ? (
                <PanelCard>
                    <PanelEmptyState
                        title="Aún no hay nada que medir"
                        description="Publica tu primer aviso y aquí verás cuántos lo visitan y te escriben."
                        action={<PanelButtonLink variant="primary" href="/panel/publicar">Publicar</PanelButtonLink>}
                    />
                </PanelCard>
            ) : (
                <MarketplaceOperatorAnalyticsView
                    analytics={analytics}
                    loading={loading}
                    miNegocioHref="/panel/mi-negocio"
                />
            )}
        </div>
    );
}
