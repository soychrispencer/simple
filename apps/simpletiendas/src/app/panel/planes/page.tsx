'use client';

import { useCallback, useEffect, useState } from 'react';
import { IconCheck } from '@tabler/icons-react';
import type { TiendaPlanCatalogItem } from '@simple/types';
import { PanelButton, PanelCard, PanelNotice, PanelStatusBadge } from '@simple/ui/panel';
import { TiendasSettingsShell } from '@/components/panel/tiendas-settings-shell';
import { formatClp } from '@/lib/format';
import { tiendasFetch } from '@/lib/tiendas-api';

export default function PlanesPage() {
    const [currentPlan, setCurrentPlan] = useState<TiendaPlanCatalogItem | null>(null);
    const [plans, setPlans] = useState<TiendaPlanCatalogItem[]>([]);
    const [loadingPlan, setLoadingPlan] = useState<string | null>(null);
    const [notice, setNotice] = useState('');
    const [noticeTone, setNoticeTone] = useState<'info' | 'success' | 'warning' | 'error'>('info');

    const loadBilling = useCallback(async () => {
        const res = await tiendasFetch<{ currentPlan: TiendaPlanCatalogItem; plans: TiendaPlanCatalogItem[] }>('/api/tiendas/panel/billing');
        if (res.ok && res.data) {
            setCurrentPlan(res.data.currentPlan);
            setPlans(res.data.plans);
        }
    }, []);

    useEffect(() => {
        void loadBilling();
    }, [loadBilling]);

    // Confirma automáticamente el estado del pago cuando el vendedor vuelve desde Mercado Pago.
    useEffect(() => {
        if (typeof window === 'undefined') return;
        const sp = new URLSearchParams(window.location.search);
        const billing = sp.get('billing');
        if (!billing) return;

        const orderId = sp.get('orderId');
        const paymentId = sp.get('payment_id') || sp.get('collection_id');

        const clearParams = () => {
            const url = new URL(window.location.href);
            ['billing', 'orderId', 'payment_id', 'collection_id', 'collection_status', 'status', 'preference_id', 'external_reference', 'payment_type', 'merchant_order_id', 'processing_mode', 'site_id'].forEach((k) => url.searchParams.delete(k));
            window.history.replaceState({}, '', url.pathname + url.search);
        };

        if (billing === 'activated') {
            setNoticeTone('success');
            setNotice('Plan activado correctamente en entorno local.');
            clearParams();
            void loadBilling();
            return;
        }
        if (billing === 'failure') {
            setNoticeTone('error');
            setNotice('El pago no pudo completarse en Mercado Pago. No se realizó ningún cargo.');
            clearParams();
            return;
        }
        if (orderId && (billing === 'success' || billing === 'pending')) {
            setNoticeTone('info');
            setNotice('Verificando confirmación de pago con Mercado Pago…');
            void tiendasFetch<{ activated: boolean; status: string; currentPlan?: TiendaPlanCatalogItem }>(
                '/api/tiendas/panel/billing/confirm',
                {
                    method: 'POST',
                    body: JSON.stringify({ orderId, paymentId: paymentId || null }),
                },
            ).then((res) => {
                if (res.ok && res.data?.activated) {
                    setNoticeTone('success');
                    setNotice(`¡Listo! Tu plan ${res.data.currentPlan?.name ?? ''} ya está activo con 0% comisión por venta.`);
                    if (res.data.currentPlan) setCurrentPlan(res.data.currentPlan);
                } else if (res.ok) {
                    setNoticeTone('warning');
                    setNotice('Tu pago sigue en revisión por Mercado Pago. En cuanto se apruebe, tu plan se activará automáticamente.');
                } else {
                    setNoticeTone('error');
                    setNotice(res.error || 'No pudimos verificar el pago en este momento. Intenta recargar en unos segundos.');
                }
                clearParams();
                void loadBilling();
            });
        }
    }, [loadBilling]);

    const handleUpgrade = async (planId: 'pro' | 'enterprise') => {
        setLoadingPlan(planId);
        setNotice('');
        const res = await tiendasFetch<{ activatedImmediately?: boolean; checkoutUrl?: string }>('/api/tiendas/panel/billing/checkout', {
            method: 'POST',
            body: JSON.stringify({ planId }),
        });
        setLoadingPlan(null);
        if (!res.ok) {
            setNoticeTone('error');
            setNotice(res.error || 'No pudimos iniciar la suscripción.');
            return;
        }
        if (res.data?.activatedImmediately) {
            setNoticeTone('success');
            setNotice('Plan activado correctamente en entorno local.');
            void loadBilling();
            return;
        }
        if (res.data?.checkoutUrl) {
            window.location.href = res.data.checkoutUrl;
        }
    };

    return (
        <TiendasSettingsShell
            activeKey="planes"
            description={`Plan activo actual: ${currentPlan?.name ?? 'Gratis'}. Todos los planes mantienen 0% de comisión sobre tus ventas.`}
        >
        <div className="space-y-6">
            {notice ? <PanelNotice tone={noticeTone}>{notice}</PanelNotice> : null}

            <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
                {plans.map((plan) => {
                    const isCurrent = currentPlan?.id === plan.id;
                    return (
                        <PanelCard
                            key={plan.id}
                            size="md"
                            className={`flex flex-col ${isCurrent ? 'border-(--accent) bg-(--accent-soft)' : ''}`}
                        >
                            <div className="mb-2 flex items-center justify-between gap-2">
                                <h2 className="text-base font-bold">{plan.name}</h2>
                                {isCurrent ? <PanelStatusBadge tone="accent" label="Plan actual" /> : null}
                            </div>
                            <p className="mb-4 text-xs text-(--fg-muted)">{plan.description}</p>
                            <p className="mb-4 text-2xl font-bold">
                                {formatClp(plan.priceMonthlyClp)} <span className="text-xs font-normal text-(--fg-muted)">/ mes</span>
                            </p>
                            <ul className="mb-5 flex-1 space-y-2 text-xs">
                                {plan.features.map((feat) => (
                                    <li key={feat} className="flex items-start gap-2">
                                        <IconCheck size={14} className="mt-0.5 shrink-0 text-(--accent-ink)" />
                                        <span>{feat}</span>
                                    </li>
                                ))}
                            </ul>
                            {plan.id !== 'free' && !isCurrent ? (
                                <PanelButton
                                    type="button"
                                    variant="primary"
                                    disabled={loadingPlan === plan.id}
                                    onClick={() => void handleUpgrade(plan.id as 'pro' | 'enterprise')}
                                    className="h-10 w-full text-xs"
                                >
                                    {loadingPlan === plan.id ? 'Procesando…' : `Activar Plan ${plan.name}`}
                                </PanelButton>
                            ) : null}
                        </PanelCard>
                    );
                })}
            </div>
        </div>
        </TiendasSettingsShell>
    );
}
