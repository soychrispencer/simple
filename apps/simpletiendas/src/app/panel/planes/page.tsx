'use client';

import { useCallback, useEffect, useState } from 'react';
import { IconCheck } from '@tabler/icons-react';
import type { TiendaPlanCatalogItem } from '@simple/types';
import { PanelAccountShell, PanelNotice } from '@simple/ui/panel';
import { accountTabs } from '@/components/panel/panel-section-tabs';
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
            setNotice('Tu plan ya está activo.');
            clearParams();
            void loadBilling();
            return;
        }
        if (billing === 'failure') {
            setNoticeTone('error');
            setNotice('El pago no se completó y no se cobró nada.');
            clearParams();
            return;
        }
        if (orderId && (billing === 'success' || billing === 'pending')) {
            setNoticeTone('info');
            setNotice('Confirmando tu pago…');
            void tiendasFetch<{ activated: boolean; status: string; currentPlan?: TiendaPlanCatalogItem }>(
                '/api/tiendas/panel/billing/confirm',
                {
                    method: 'POST',
                    body: JSON.stringify({ orderId, paymentId: paymentId || null }),
                },
            ).then((res) => {
                if (res.ok && res.data?.activated) {
                    setNoticeTone('success');
                    setNotice(`¡Listo! Tu plan ${res.data.currentPlan?.name ?? ''} ya está activo.`);
                    if (res.data.currentPlan) setCurrentPlan(res.data.currentPlan);
                } else if (res.ok) {
                    setNoticeTone('warning');
                    setNotice('Mercado Pago está revisando tu pago. El plan se activará solo cuando lo apruebe.');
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
            setNotice('Tu plan ya está activo.');
            void loadBilling();
            return;
        }
        if (res.data?.checkoutUrl) {
            window.location.href = res.data.checkoutUrl;
        }
    };

    return (
        <PanelAccountShell tabs={accountTabs} activeKey="plan" description={currentPlan ? `Tienes el plan ${currentPlan.name}. Ninguno cobra comisión por venta.` : undefined}>
            <div className="grid gap-4">
                {notice ? <PanelNotice tone={noticeTone}>{notice}</PanelNotice> : null}
                <div className="grid gap-4 lg:grid-cols-3">
                    {plans.map((plan) => {
                        const isCurrent = currentPlan?.id === plan.id;
                        return (
                            <article key={plan.id} className={`simple-card flex flex-col gap-5 p-6 ${isCurrent ? 'simple-card--ink' : ''}`}>
                                <div>
                                    <h2 className="text-xl font-semibold tracking-tight">{plan.name}</h2>
                                    <p className="mt-3 text-[2rem] leading-none font-semibold tracking-tight">{formatClp(plan.priceMonthlyClp)}</p>
                                    <p className="mt-1.5 text-sm opacity-70">{isCurrent ? 'Tu plan actual' : plan.priceMonthlyClp > 0 ? 'al mes' : 'Para siempre'}</p>
                                </div>
                                <ul className="grid flex-1 content-start gap-2.5">
                                    {plan.features.map((feature) => <li key={feature} className="flex gap-2.5"><IconCheck size={20} className="mt-0.5 shrink-0" aria-hidden />{feature}</li>)}
                                </ul>
                                {plan.id !== 'free' && !isCurrent ? (
                                    <button type="button" className="simple-chip simple-chip--ink w-full justify-center" disabled={loadingPlan !== null} onClick={() => void handleUpgrade(plan.id as 'pro' | 'enterprise')}>
                                        {loadingPlan === plan.id ? 'Abriendo el pago…' : `Elegir ${plan.name}`}
                                    </button>
                                ) : null}
                            </article>
                        );
                    })}
                </div>
            </div>
        </PanelAccountShell>
    );
}
