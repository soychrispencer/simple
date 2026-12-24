'use client';

import { Suspense, useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { IconCheck, IconCreditCard, IconSparkles } from '@tabler/icons-react';
import type { TicketBillingOverviewResponse } from '@simple/types';
import { PanelButton, PanelCard, PanelNotice, useToast } from '@simple/ui/panel';
import { TicketsSettingsShell } from '@/components/panel/tickets-settings-shell';
import {
    createTicketBillingCheckout,
    fetchTicketBillingOverview,
    verifyTicketBillingPayment,
} from '@/lib/tickets-api';
import { formatClp, formatShortDate } from '@/lib/format';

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
        <TicketsSettingsShell
            activeKey="planes"
            description="Cero comisiones por entrada vendida: SimpleTickets cobra solo por las herramientas y capacidad del plan que elijas."
        >
            <div className="space-y-6">

            {data && !data.enforcementActive ? (
                <PanelNotice tone="info">
                    Modo piloto activo: puedes probar las funciones profesionales mientras validamos la estructura comercial definitiva. Todos los cobros futuros son siempre por suscripción o licencia por evento (0% comisión por entrada).
                </PanelNotice>
            ) : null}

            {loading || !data ? (
                <PanelCard className="p-8 text-center text-sm text-(--fg-muted)">Cargando configuración de planes…</PanelCard>
            ) : (
                <>
                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
                        <PanelCard className="p-4">
                            <p className="text-xs text-(--fg-muted)">Plan activo</p>
                            <p className="mt-1 text-xl font-semibold text-(--fg)">{data.activePlanName}</p>
                            <p className="text-2xs text-(--accent)">
                                {data.subscriptionExpiresAt
                                    ? `Vigente hasta ${formatShortDate(data.subscriptionExpiresAt)}`
                                    : 'Sin fecha de expiración'}
                            </p>
                        </PanelCard>
                        <PanelCard className="p-4">
                            <p className="text-xs text-(--fg-muted)">Eventos activos</p>
                            <p className="mt-1 text-xl font-semibold text-(--fg)">
                                {data.usage.activeEvents} / {data.limits.maxActiveEvents ?? '∞'}
                            </p>
                            <p className="text-2xs text-(--fg-muted)">
                                Licencias por evento disponibles: {data.availableEventLicenses}
                            </p>
                        </PanelCard>
                        <PanelCard className="p-4">
                            <p className="text-xs text-(--fg-muted)">Marcas organizadoras</p>
                            <p className="mt-1 text-xl font-semibold text-(--fg)">
                                {data.usage.organizersCount} / {data.limits.maxOrganizersPerAccount ?? 1}
                            </p>
                            <p className="text-2xs text-(--fg-muted)">Multi-marca en Productora</p>
                        </PanelCard>
                        <PanelCard className="p-4">
                            <p className="text-xs text-(--fg-muted)">Comisión por ticket vendido</p>
                            <p className="mt-1 text-xl font-semibold text-(--accent)">0%</p>
                            <p className="text-2xs text-(--fg-muted)">Recaudación directa a tu Mercado Pago</p>
                        </PanelCard>
                    </div>

                    <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-4">
                        {data.plans.map((plan) => {
                            const isCurrent = plan.planId === data.activePlanId;
                            const limits = plan.limits ?? {};
                            return (
                                <PanelCard
                                    key={plan.id}
                                    className={`flex flex-col justify-between p-5 ${
                                        isCurrent ? 'border-(--accent) ring-1 ring-(--accent)' : ''
                                    }`}
                                >
                                    <div className="space-y-3">
                                        <div className="flex items-center justify-between gap-2">
                                            <h2 className="text-base font-semibold text-(--fg)">{plan.name}</h2>
                                            {plan.isHypothesis ? (
                                                <span className="rounded-full border border-(--border) px-2 py-0.5 text-2xs font-semibold uppercase text-(--fg-muted)">
                                                    Propuesto
                                                </span>
                                            ) : null}
                                        </div>
                                        <div>
                                            <p className="text-2xl font-bold text-(--fg)">
                                                {plan.priceClp === 0 ? '$0' : formatClp(plan.priceClp)}
                                            </p>
                                            <p className="text-xs text-(--fg-muted)">
                                                {plan.billingMode === 'free'
                                                    ? 'Para validar tu primer evento'
                                                    : plan.billingMode === 'per_event'
                                                        ? 'Pago único por evento'
                                                        : 'Suscripción mensual'}
                                            </p>
                                        </div>
                                        <ul className="space-y-1.5 border-t border-(--border) pt-3 text-xs text-(--fg-secondary)">
                                            <li className="flex items-center gap-2">
                                                <IconCheck size={14} className="text-(--accent)" />
                                                Eventos activos: {limits.maxActiveEvents ?? 'Ilimitados'}
                                            </li>
                                            <li className="flex items-center gap-2">
                                                <IconCheck size={14} className="text-(--accent)" />
                                                Cupo máx/evento: {limits.maxTicketsPerEvent ?? 'Ilimitado'}
                                            </li>
                                            <li className="flex items-center gap-2">
                                                <IconCheck size={14} className="text-(--accent)" />
                                                Puertas QR/evento: {limits.maxAccessPointsPerEvent ?? 'Ilimitadas'}
                                            </li>
                                            <li className="flex items-center gap-2">
                                                <IconCheck size={14} className="text-(--accent)" />
                                                Marcas: {limits.maxOrganizersPerAccount ?? 1}
                                            </li>
                                            <li className="flex items-center gap-2">
                                                <IconCheck size={14} className={limits.couponsEnabled ? 'text-(--accent)' : 'text-(--fg-muted)'} />
                                                Cupones e invitaciones: {limits.couponsEnabled ? 'Sí' : 'No'}
                                            </li>
                                            <li className="flex items-center gap-2">
                                                <IconCheck size={14} className={limits.promotersEnabled ? 'text-(--accent)' : 'text-(--fg-muted)'} />
                                                Promotores y atribución: {limits.promotersEnabled ? 'Sí' : 'No'}
                                            </li>
                                        </ul>
                                    </div>

                                    <div className="pt-5">
                                        {plan.planId === 'free' ? (
                                            <PanelButton variant="secondary" size="sm" className="w-full" disabled>
                                                {isCurrent ? 'Plan base activo' : 'Plan inicial'}
                                            </PanelButton>
                                        ) : (
                                            <PanelButton
                                                variant={isCurrent ? 'secondary' : 'primary'}
                                                size="sm"
                                                className="w-full"
                                                disabled={busyPlan !== null}
                                                onClick={() => void handleCheckout(plan.planId as 'event' | 'pro' | 'producer')}
                                            >
                                                <IconCreditCard size={15} />
                                                {busyPlan === plan.planId
                                                    ? 'Conectando pago…'
                                                    : plan.billingMode === 'per_event'
                                                        ? 'Comprar licencia'
                                                        : isCurrent
                                                            ? 'Renovar / extender'
                                                            : `Activar ${plan.name}`}
                                            </PanelButton>
                                        )}
                                    </div>
                                </PanelCard>
                            );
                        })}
                    </div>

                    {data.licenses.length > 0 ? (
                        <PanelCard className="overflow-hidden">
                            <div className="flex items-center gap-2 border-b border-(--border) px-4 py-3 text-sm font-semibold text-(--fg)">
                                <IconSparkles size={16} className="text-(--accent)" />
                                <span>Historial de licencias y activaciones</span>
                            </div>
                            <div className="overflow-x-auto">
                                <table className="w-full text-left text-xs">
                                    <thead className="border-b border-(--border) bg-(--bg-subtle) text-(--fg-muted)">
                                        <tr>
                                            <th className="px-4 py-2.5">Plan</th>
                                            <th className="px-4 py-2.5">Estado</th>
                                            <th className="px-4 py-2.5">Evento asociado</th>
                                            <th className="px-4 py-2.5">Activado</th>
                                            <th className="px-4 py-2.5">Vigencia</th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-(--border)">
                                        {data.licenses.map((lic) => (
                                            <tr key={lic.id}>
                                                <td className="px-4 py-2.5 font-semibold uppercase">{lic.planId}</td>
                                                <td className="px-4 py-2.5">{lic.status}</td>
                                                <td className="px-4 py-2.5">{lic.eventTitle ?? 'Espacio completo'}</td>
                                                <td className="px-4 py-2.5">{formatShortDate(lic.grantedAt)}</td>
                                                <td className="px-4 py-2.5">{lic.expiresAt ? formatShortDate(lic.expiresAt) : 'Sin vencimiento'}</td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                        </PanelCard>
                    ) : null}
                </>
            )}
            </div>
        </TicketsSettingsShell>
    );
}

export default function OrganizerBillingPlansPage() {
    return (
        <Suspense fallback={<div className="p-6 text-sm text-(--fg-muted)">Cargando planes…</div>}>
            <BillingPlansContent />
        </Suspense>
    );
}
