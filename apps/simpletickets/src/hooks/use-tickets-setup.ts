'use client';

import { useCallback, useEffect, useState } from 'react';
import {
    isBusinessSetupComplete,
    type BusinessSetupStep,
    type PanelBillingAccess,
} from '@simple/ui/panel';
import type { OrganizerOverviewResponse } from '@/lib/tickets-api';
import { fetchTicketBillingOverview, fetchTicketsOverview } from '@/lib/tickets-api';

function buildTicketsSetupSteps(overview: OrganizerOverviewResponse): BusinessSetupStep[] {
    const hasBrand = Boolean(
        overview.organizer.displayName?.trim() && overview.organizer.supportEmail?.trim(),
    );
    const hasPayments = Boolean(overview.payment.connected);
    const hasEvents = overview.events.length > 0;
    const hasPublished = overview.events.some(
        (ev) => ev.status === 'published' || ev.status === 'sold_out',
    );

    return [
        {
            id: 'brand',
            label: 'Completa tu marca organizadora y correo de soporte',
            href: '/panel/configuracion',
            complete: hasBrand,
        },
        {
            id: 'payments',
            label: 'Conecta Mercado Pago para vender entradas pagadas sin comisión',
            href: '/panel/configuracion?s=pagos',
            complete: hasPayments,
        },
        {
            id: 'event',
            label: 'Crea tu primer evento con tipos de entrada',
            href: '/panel/eventos/nuevo',
            complete: hasEvents,
        },
        {
            id: 'publish',
            label: 'Publica un evento para recibir compras',
            href: '/panel/eventos',
            complete: hasPublished,
        },
    ];
}

export function useTicketsSetup(enabled = true) {
    const [overview, setOverview] = useState<OrganizerOverviewResponse | null>(null);
    const [activePlanId, setActivePlanId] = useState<string>('free');
    const [steps, setSteps] = useState<BusinessSetupStep[]>([]);
    const [loading, setLoading] = useState(enabled);
    const [error, setError] = useState<string | null>(null);

    const reload = useCallback(async () => {
        if (!enabled) return;
        try {
            const [data, billingData] = await Promise.all([
                fetchTicketsOverview(),
                fetchTicketBillingOverview().catch(() => null),
            ]);
            setOverview(data);
            setActivePlanId(billingData?.activePlanId ?? 'free');
            setSteps(buildTicketsSetupSteps(data));
            setError(null);
        } catch (err) {
            setError(err instanceof Error ? err.message : 'No pudimos comprobar el estado del organizador.');
        } finally {
            setLoading(false);
        }
    }, [enabled]);

    useEffect(() => {
        if (!enabled) {
            setLoading(false);
            return;
        }
        void reload();
        const onRefresh = () => {
            void reload();
        };
        window.addEventListener('focus', onRefresh);
        window.addEventListener('simple:tickets-setup-changed', onRefresh);
        return () => {
            window.removeEventListener('focus', onRefresh);
            window.removeEventListener('simple:tickets-setup-changed', onRefresh);
        };
    }, [enabled, reload]);

    const billing: PanelBillingAccess = {
        status: activePlanId === 'pro' || activePlanId === 'producer' ? 'pro' : 'free',
        daysRemaining: null,
        subscriptionHref: '/panel/planes',
    };

    const publicPath = overview?.organizer.slug ? `/organizador/${overview.organizer.slug}` : null;

    return {
        overview,
        steps,
        billing,
        loading,
        error,
        publicPath,
        displayName: overview?.organizer.displayName ?? null,
        setupComplete: isBusinessSetupComplete(steps),
        reload,
    };
}
