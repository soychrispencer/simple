import { useEffect, useState } from 'react';
import { fansAccess } from '@/lib/studio-sections';
import type { FansCurrencyCode, FansInsights } from '@/lib/fans-api';

export type CreatorTodayItem = { kind: 'setup' | 'payments' | 'orders'; title: string; detail: string; action: string; href: string };
export type CreatorToday = {
    pending: CreatorTodayItem[];
    /** Solo para quien puede ver el dinero. */
    month: { data: FansInsights; currency: FansCurrencyCode } | null;
    subscribers: number;
};

const count = (total: number, one: string, many: string) => `${total.toLocaleString('es-CL')} ${total === 1 ? one : many}`;

/** Lo que espera al creador y cómo va el mes. Sale del mismo resumen que usa el resto del panel. */
export function creatorToday(overview: any): CreatorToday | null {
    const profile = overview?.activeProfile;
    if (!profile) return null;
    const can = fansAccess(profile.studioRole ?? overview.studioRole ?? 'owner');
    const getsPaid = profile.mpConnected || profile.usdcConnected || (profile.acceptsTransfer && profile.bankTransferData) || (profile.acceptsPaymentLink && profile.paymentLinkUrl);
    const setup = [
        profile.verificationStatus !== 'verified' && can.edit ? { title: 'Verifica tu identidad', detail: 'Es lo que te permite publicar y cobrar', action: 'Verificar', href: '/cuenta?tab=verification' } : null,
        !getsPaid && can.money ? { title: 'Elige cómo te pagan', detail: 'El dinero llega directo a tu cuenta', action: 'Elegir', href: '/studio?tab=page&s=pagos' } : null,
        !overview.tiers?.length && !overview.collections?.length && can.sell ? { title: 'Crea tu primera suscripción', detail: 'Lo que tus fans pagan al mes', action: 'Crear', href: '/studio?tab=growth' } : null,
        !overview.posts?.length && can.edit ? { title: 'Sube tu primera publicación', detail: 'Una foto o un video bastan', action: 'Publicar', href: '/studio?tab=posts' } : null,
    ].filter((step) => step !== null).map((step) => ({ ...step, kind: 'setup' as const }));

    const payments = overview.analytics?.pendingManualPayments ?? 0;
    const orders = (overview.customRequests ?? []).filter((item: any) => item.status === 'pending' || item.status === 'in_progress').length;
    return {
        pending: [
            ...(payments > 0 && can.money ? [{ kind: 'payments' as const, title: count(payments, 'pago por confirmar', 'pagos por confirmar'), detail: 'Al confirmar, tu fan ve lo que compró', action: 'Revisar', href: '/studio?tab=payouts' }] : []),
            ...(orders > 0 && can.sell ? [{ kind: 'orders' as const, title: count(orders, 'pedido por entregar', 'pedidos por entregar'), detail: 'Encargos de tus fans', action: 'Ver', href: '/studio?tab=growth&section=orders' }] : []),
            ...setup,
        ],
        month: can.money && overview.analytics?.month ? { data: overview.analytics.month, currency: profile.currency ?? 'USD' } : null,
        subscribers: overview.analytics?.activeSubscribers ?? 0,
    };
}

const CHANGED = 'simplefans:creator-today';
let current: CreatorToday | null = null;

export function setCreatorToday(next: CreatorToday | null) {
    current = next;
    if (typeof window !== 'undefined') window.dispatchEvent(new Event(CHANGED));
}

/** El marco de la app carga el resumen una sola vez; aquí se lee sin volver a pedirlo. */
export function useCreatorToday(): CreatorToday | null {
    const [today, setToday] = useState(current);
    useEffect(() => {
        const sync = () => setToday(current);
        sync();
        window.addEventListener(CHANGED, sync);
        return () => window.removeEventListener(CHANGED, sync);
    }, []);
    return today;
}
