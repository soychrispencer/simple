'use client';

import { Suspense, useCallback, useEffect, useState } from 'react';
import { IconCheck } from '@tabler/icons-react';
import { SimpleLoading } from '@simple/ui/layout';
import { PanelAccountShell, useToast, PanelPageLoading } from '@simple/ui/panel';
import { useSearchParams } from 'next/navigation';
import type { TicketBillingOverviewResponse } from '@simple/types';
import { accountTabs } from '@/components/panel/panel-section-tabs';
import {
    createTicketBillingCheckout,
    fetchTicketBillingOverview,
    verifyTicketBillingPayment,
} from '@/lib/tickets-api';
import { formatClp, formatShortDate, plural } from '@/lib/format';

function BillingPlansContent() {
    const searchParams = useSearchParams();
    const { toast } = useToast();
    const [data, setData] = useState<TicketBillingOverviewResponse | null>(null);
    const [loading, setLoading] = useState(true);
    const [busyPlan, setBusyPlan] = useState<string | null>(null);

    const load = useCallback(async () => {
        setLoading(true);
        try {
            setData(await fetchTicketBillingOverview());
        } catch (err) {
            toast(err instanceof Error ? err.message : 'Error cargando planes', 'error');
        } finally {
            setLoading(false);
        }
    }, [toast]);

    useEffect(() => {
        const paymentOrderId = searchParams?.get('paymentOrderId');
        const mpPaymentId = searchParams?.get('payment_id') || searchParams?.get('collection_id');
        if (paymentOrderId) {
            void verifyTicketBillingPayment({ paymentOrderId, mpPaymentId })
                .then((res) => {
                    if (res.activated) {
                        toast('Tu plan SimpleTickets fue activado correctamente.', 'success');
                    }
                })
                .catch(() => toast('No pudimos confirmar tu pago todavía. Si ya pagaste, el plan se activará solo en unos minutos.', 'error'))
                .finally(() => {
                    void load();
                });
            return;
        }
        void load();
    }, [load, searchParams, toast]);

    async function handleCheckout(planId: 'event' | 'pro' | 'producer') {
        setBusyPlan(planId);
        try {
            const res = await createTicketBillingCheckout({ planId });
            if (res.checkoutUrl) {
                window.location.href = res.checkoutUrl;
                return;
            }
            if (res.activated) {
                toast('Plan activado correctamente.', 'success');
                await load();
            }
        } catch (err) {
            toast(err instanceof Error ? err.message : 'No pudimos iniciar el checkout del plan', 'error');
        } finally {
            setBusyPlan(null);
        }
    }

    return (
        <PanelAccountShell tabs={accountTabs} activeKey="plan" description="Pagas por las herramientas, nunca una comisión por entrada.">
            {loading && !data ? <SimpleLoading label="Cargando planes" /> : !data ? <p className="simple-notice simple-notice--error">No pudimos cargar los planes. Recarga la página en un momento.</p> : (
                <div className="grid grid-cols-[minmax(0,1fr)] gap-4">
                    {!data.enforcementActive ? <p className="simple-notice">Estamos en etapa de prueba: puedes usar todas las funciones y los precios pueden cambiar.</p> : null}
                    <section className="simple-card simple-card--signal p-6">
                        <p className="font-semibold">Tu plan</p>
                        <p className="mt-2 text-[2.75rem] leading-none font-semibold tracking-tighter">{data.activePlanName}</p>
                        <p className="mt-3 text-sm">
                            {data.limits.maxActiveEvents ? `${data.usage.activeEvents} de ${data.limits.maxActiveEvents} eventos activos` : plural(data.usage.activeEvents, 'evento activo', 'eventos activos')}
                            {data.subscriptionExpiresAt ? `, hasta el ${formatShortDate(data.subscriptionExpiresAt)}` : ''}
                            {data.availableEventLicenses ? `. Tienes ${plural(data.availableEventLicenses, 'evento pagado', 'eventos pagados')} por usar` : ''}
                        </p>
                    </section>
                    <div className="grid gap-4 md:grid-cols-2">
                        {data.plans.map((plan) => {
                            const isCurrent = plan.planId === data.activePlanId;
                            const limits = plan.limits ?? {};
                            const features = [
                                limits.maxActiveEvents ? plural(limits.maxActiveEvents, 'evento activo', 'eventos activos') : 'Eventos sin límite',
                                limits.maxTicketsPerEvent ? `Hasta ${limits.maxTicketsPerEvent.toLocaleString('es-CL')} entradas por evento` : 'Entradas sin límite',
                                limits.maxAccessPointsPerEvent ? plural(limits.maxAccessPointsPerEvent, 'puerta', 'puertas') : 'Puertas sin límite',
                                limits.couponsEnabled ? 'Códigos de descuento' : null,
                                limits.promotersEnabled ? 'Promotores' : null,
                                (limits.maxOrganizersPerAccount ?? 1) > 1 ? `${limits.maxOrganizersPerAccount} marcas` : null,
                            ].filter(Boolean);
                            return (
                                <article key={plan.id} className="simple-card flex flex-col gap-5 p-6">
                                    <div>
                                        <h2 className="text-xl font-semibold tracking-tight">{plan.name}</h2>
                                        <p className="mt-3 text-[2.25rem] leading-none font-semibold tracking-tight">{formatClp(plan.priceClp)}</p>
                                        <p className="mt-1.5 text-sm text-(--fg-muted)">{plan.billingMode === 'free' ? 'Tu primer evento' : plan.billingMode === 'per_event' ? 'por evento' : 'al mes'}</p>
                                    </div>
                                    <ul className="grid flex-1 content-start gap-2.5">
                                        {features.map((feature) => <li key={feature} className="flex gap-2.5"><IconCheck size={20} className="mt-0.5 shrink-0" aria-hidden />{feature}</li>)}
                                    </ul>
                                    {plan.planId === 'free' ? (isCurrent ? <p className="font-semibold">Es tu plan actual</p> : null) : (
                                        <button type="button" className={`simple-chip w-full ${isCurrent ? 'simple-chip--soft' : 'simple-chip--ink'}`} disabled={busyPlan !== null} onClick={() => void handleCheckout(plan.planId as 'event' | 'pro' | 'producer')}>
                                            {busyPlan === plan.planId ? 'Abriendo el pago' : plan.billingMode === 'per_event' ? 'Pagar un evento' : isCurrent ? 'Renovar' : `Elegir ${plan.name}`}
                                        </button>
                                    )}
                                </article>
                            );
                        })}
                    </div>
                    {data.licenses.length > 0 ? (
                        <section className="simple-card px-6 pt-6 pb-2">
                            <h2 className="mb-1 text-xl font-semibold tracking-tight">Lo que has contratado</h2>
                            <ul>
                                {data.licenses.map((lic) => (
                                    <li key={lic.id} className="simple-row">
                                        <div className="min-w-0 flex-1">
                                            <p className="simple-row__title">{data.plans.find((plan) => plan.planId === lic.planId)?.name ?? lic.planId}</p>
                                            <p className="simple-row__detail">{lic.eventTitle ?? 'Toda la cuenta'}</p>
                                        </div>
                                        <p className="text-right text-sm text-(--fg-muted)">{formatShortDate(lic.grantedAt)}<span className="block">{lic.expiresAt ? `hasta ${formatShortDate(lic.expiresAt)}` : 'sin vencimiento'}</span></p>
                                    </li>
                                ))}
                            </ul>
                        </section>
                    ) : null}
                </div>
            )}
        </PanelAccountShell>
    );
}

export default function OrganizerBillingPlansPage() {
    return <Suspense fallback={<PanelPageLoading />}><BillingPlansContent /></Suspense>;
}
