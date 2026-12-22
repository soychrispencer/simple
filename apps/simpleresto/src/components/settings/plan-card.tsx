'use client';

import { useEffect, useState } from 'react';
import { IconCheck } from '@tabler/icons-react';
import { formatMoney, type CurrencyCode } from '@simple/utils';
import { PanelButton, PanelNotice, SkeletonCard } from '@simple/ui/panel';
import { SettingsSection } from '@/components/ui/settings-section';
import { restoApi, type RestoPlan } from '@/lib/resto-api';

const dateLabel = (iso: string) => new Intl.DateTimeFormat('es-CL', { day: 'numeric', month: 'long', year: 'numeric' }).format(new Date(iso));

/** Plan de SimpleResto del negocio. Se lee de las suscripciones del Core. */
export function PlanCard() {
    const [data, setData] = useState<RestoPlan | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [attempt, setAttempt] = useState(0);

    useEffect(() => {
        let cancelled = false;
        void restoApi.plan().then((result) => {
            if (cancelled) return;
            setError(result.ok ? null : result.error.message);
            if (result.ok) setData(result.data);
        });
        return () => {
            cancelled = true;
        };
    }, [attempt]);

    return (
        <SettingsSection id="plan" title="Tu plan" description="El plan de SimpleResto es de tu negocio y cubre todos tus locales.">
            {error ? (
                <div className="grid justify-items-start gap-3">
                    <PanelNotice tone="error">{error}</PanelNotice>
                    <PanelButton variant="secondary" className="h-10 px-4" onClick={() => setAttempt((value) => value + 1)}>Reintentar</PanelButton>
                </div>
            ) : !data ? <SkeletonCard /> : <PlanDetail data={data} />}
        </SettingsSection>
    );
}

function PlanDetail({ data: { plan, launch, subscription } }: { data: RestoPlan }) {
    const free = plan.priceMonthly === 0;
    // Los precios del catálogo de planes están en pesos enteros, no en unidad mínima.
    const price = plan.currency === 'CLP' ? formatMoney({ amountMinor: Math.round(plan.priceMonthly), currency: 'CLP' as CurrencyCode }) : `${plan.currency} ${plan.priceMonthly}`;
    return (
        <>
            <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                    <p className="flex flex-wrap items-center gap-2 text-xl font-semibold tracking-tight font-display">
                        {plan.name}
                        {free && launch ? <span className="rp-status" data-tone="success">Lanzamiento</span> : null}
                        {subscription ? <span className="rp-status" data-tone="success">Activo</span> : null}
                    </p>
                    {plan.description ? <p className="mt-1 max-w-md text-sm text-fg-secondary">{plan.description}</p> : null}
                </div>
                <p className="text-right">
                    <span className="rp-stat-value">{price}</span>
                    <span className="mt-1 block text-xs text-fg-muted">{free ? 'por mes' : 'por mes + IVA'}</span>
                </p>
            </div>
            <ul className="mt-5 grid gap-2.5 border-t pt-5 text-sm border-border sm:grid-cols-2">
                {plan.features.map((feature) => (
                    <li key={feature} className="flex items-start gap-2">
                        <IconCheck size={17} stroke={2.2} className="mt-px shrink-0 text-accent-ink" aria-hidden />
                        {feature}
                    </li>
                ))}
            </ul>
            <p className="mt-5 text-[13px] text-fg-muted">
                {subscription
                    ? subscription.expiresAt ? `Vigente hasta el ${dateLabel(subscription.expiresAt)}.` : `Activo desde el ${dateLabel(subscription.startedAt)}.`
                    : 'No tienes ningún medio de pago registrado y no se te cobra nada. Si más adelante hay planes pagados, tú decides si contratas uno.'}
            </p>
        </>
    );
}
