'use client';

import { useSearchParams } from 'next/navigation';
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
    IconExternalLink,
    IconPlayerPause,
    IconPlayerPlay,
    IconX,
} from '@tabler/icons-react';
import {
    activateFreeBoost,
    fetchBoostCatalog,
    fetchBoostOrders,
    getBoostSectionMeta,
    getVerticalAdvertisingConfig,
    updateBoostOrderStatus,
    type AdvertisingVertical,
    type BoostOrder,
    type BoostPlan,
    type BoostPlanId,
    type BoostSection,
    type BoostTargetType,
    type ConfirmCheckoutResponse,
    type FreeBoostQuota,
} from '@simple/utils';
import { ModernSelect } from '../modern-select.js';
import { PanelButton } from './panel-button.js';
import { PanelCard } from './panel-card.js';
import { PanelButtonLink } from './panel-button-link.js';
import { PanelEmptyState } from './panel-display.js';
import { PanelField } from './panel-display.js';
import { PanelNotice } from './panel-primitives.js';
import { SimpleLoading } from '../layout/simple-action.js';
import { SimpleMenu } from '../layout/simple-menu.js';
import { SimpleListCard } from '../layout/simple-tasks.js';

export type MarketplaceBoostManagerProps = {
    vertical: AdvertisingVertical;
    paidBoostsEnabled?: boolean;
    /** URL de retorno tras Mercado Pago. Si se omite, usa la ruta actual con `?tab=boost`. */
    returnUrl?: string;
    initialListingId?: string | null;
    startBoostCheckout: (input: {
        returnUrl: string;
        listingId: string;
        targetType?: BoostTargetType;
        section: BoostSection;
        planId: BoostPlanId;
    }) => Promise<{ ok: boolean; orderId?: string; checkoutUrl?: string | null; error?: string }>;
    confirmCheckout: (input: {
        orderId: string;
        paymentId?: string | null;
    }) => Promise<ConfirmCheckoutResponse>;
};

function statusLabel(status: BoostOrder['status']) {
    if (status === 'active') return 'Activo';
    if (status === 'scheduled') return 'Programado';
    if (status === 'paused') return 'Pausado';
    return 'Terminado';
}

function formatClDate(value: number | string) {
    const date = typeof value === 'number' ? new Date(value) : new Date(value);
    if (Number.isNaN(date.getTime())) return '—';
    return date.toLocaleDateString('es-CL', { day: 'numeric', month: 'short', year: 'numeric' });
}

function formatClCurrency(value: number) {
    return `$${value.toLocaleString('es-CL')}`;
}

function hasFreeBoostAvailable(quota: FreeBoostQuota): boolean {
    if (quota.unlimited || quota.remaining < 0) return true;
    return quota.remaining > 0;
}

function freeBoostButtonLabel(quota: FreeBoostQuota): string {
    if (quota.unlimited || quota.remaining < 0) {
        return 'Destacar gratis';
    }
    return quota.remaining === 1 ? 'Destacar gratis, te queda 1' : `Destacar gratis, te quedan ${quota.remaining}`;
}

export function MarketplaceBoostManager({
    vertical,
    paidBoostsEnabled = true,
    returnUrl,
    initialListingId,
    startBoostCheckout,
    confirmCheckout,
}: MarketplaceBoostManagerProps) {
    const config = getVerticalAdvertisingConfig(vertical);
    const isOperatorVertical = vertical === 'agenda' || vertical === 'serenatas';
    const operatorSectionOptions = config.boostSections;
    const searchParams = useSearchParams();
    const [orders, setOrders] = useState<BoostOrder[]>([]);
    const [listings, setListings] = useState<Array<{ id: string; title: string; subtitle: string; section: BoostSection; href: string; targetType?: BoostTargetType }>>([]);
    const [plansBySection, setPlansBySection] = useState<Partial<Record<BoostSection, BoostPlan[]>>>({});
    const [reserved, setReserved] = useState<Partial<Record<BoostSection, { used: number; max: number }>>>({});
    const [canManageAccount, setCanManageAccount] = useState(false);
    const [accountIsShared, setAccountIsShared] = useState(false);
    const [freeBoostQuota, setFreeBoostQuota] = useState<FreeBoostQuota>({
        max: 0,
        used: 0,
        remaining: 0,
        planId: 'free',
        planName: 'Gratis',
        unlimited: false,
    });
    const [selectedListingId, setSelectedListingId] = useState('');
    const [selectedSection, setSelectedSection] = useState<BoostSection>('marketplace');
    const [selectedPlanId, setSelectedPlanId] = useState<BoostPlanId>('boost_starter');
    const [loading, setLoading] = useState(true);
    const [submitting, setSubmitting] = useState(false);
    const [message, setMessage] = useState('');
    const [error, setError] = useState('');
    const [handledPurchaseId, setHandledPurchaseId] = useState<string | null>(null);

    const sectionMeta = useMemo(() => getBoostSectionMeta(vertical), [vertical]);

    const selectedListing = useMemo(
        () => listings.find((item) => item.id === selectedListingId) ?? null,
        [listings, selectedListingId],
    );
    const section: BoostSection = isOperatorVertical
        ? selectedSection
        : (selectedListing?.section ?? 'sale');
    const plans = plansBySection[section] ?? [];
    const selectedPlan = plans.find((item) => item.id === selectedPlanId) ?? plans[0] ?? null;
    const sectionSlots = reserved[section];
    const hasBoostSlot = !sectionSlots || sectionSlots.used < sectionSlots.max;
    const canManagePaidPromotion = paidBoostsEnabled && (!accountIsShared || canManageAccount);

    const loadData = useCallback(async () => {
        setLoading(true);
        const [catalog, nextOrders] = await Promise.all([
            fetchBoostCatalog(vertical),
            fetchBoostOrders(vertical),
        ]);

        if (catalog) {
            setListings(catalog.listings);
            setPlansBySection(catalog.plansBySection);
            setReserved(catalog.reserved);
            setFreeBoostQuota(catalog.freeBoostQuota);
            setCanManageAccount(Boolean(catalog.canManageAccount));
            setAccountIsShared(Boolean(catalog.accountIsShared));
        } else {
            setListings([]);
            setCanManageAccount(false);
            setAccountIsShared(false);
        }

        setOrders(nextOrders);
        setLoading(false);
    }, [vertical]);

    useEffect(() => {
        void loadData();
    }, [loadData]);

    useEffect(() => {
        if (!listings.length) return;
        const preferred = initialListingId && listings.some((item) => item.id === initialListingId)
            ? initialListingId
            : listings[0]?.id ?? '';
        setSelectedListingId((current) => current || preferred);
    }, [initialListingId, listings]);

    useEffect(() => {
        if (!isOperatorVertical || operatorSectionOptions.length === 0) return;
        const allowed = operatorSectionOptions.map((item) => item.id as BoostSection);
        if (!allowed.includes(selectedSection)) {
            setSelectedSection(allowed[0] ?? 'marketplace');
        }
    }, [isOperatorVertical, operatorSectionOptions, selectedSection]);

    useEffect(() => {
        if (!plans.length) return;
        if (!plans.some((item) => item.id === selectedPlanId)) {
            setSelectedPlanId(plans[0]?.id ?? 'boost_starter');
        }
    }, [plans, selectedPlanId]);

    useEffect(() => {
        const purchaseId = searchParams.get('purchaseId');
        const tab = searchParams.get('tab');
        if (!purchaseId || tab !== 'boost' || handledPurchaseId === purchaseId) return;

        setHandledPurchaseId(purchaseId);
        setError('');
        setMessage('');

        void (async () => {
            const result = await confirmCheckout({
                orderId: purchaseId,
                paymentId: searchParams.get('payment_id') ?? searchParams.get('collection_id'),
            });

            if (!result.ok) {
                setError(result.error ?? 'No pudimos validar el pago.');
                return;
            }

            if (result.status === 'approved' || result.status === 'authorized') {
                await loadData();
                setMessage('Pago recibido. Ya está destacado.');
                return;
            }

            if (result.status === 'pending') {
                await loadData();
                setMessage('Tu pago quedó pendiente de confirmación en Mercado Pago.');
                return;
            }

            await loadData();
            setError('El pago no fue aprobado.');
        })();
    }, [confirmCheckout, handledPurchaseId, loadData, searchParams]);

    const activateFree = async () => {
        if (!selectedListing || !selectedPlan) return;
        setSubmitting(true);
        setError('');
        setMessage('');

        const result = await activateFreeBoost(vertical, {
            listingId: selectedListing.id,
            targetType: selectedListing.targetType,
            section,
            planId: selectedPlan.id,
        });

        setSubmitting(false);
        if (!result.ok) {
            setError(result.error ?? 'No pudimos destacarlo.');
            return;
        }

        await loadData();
        setMessage('Listo, ya está destacado.');
    };

    const startPaidCheckout = async () => {
        if (!selectedListing || !selectedPlan) return;
        setSubmitting(true);
        setError('');
        setMessage('');

        const resolvedReturnUrl = returnUrl ?? (typeof window !== 'undefined'
            ? `${window.location.origin}${window.location.pathname}?tab=boost`
            : '');

        const checkout = await startBoostCheckout({
            returnUrl: resolvedReturnUrl,
            listingId: selectedListing.id,
            targetType: selectedListing.targetType,
            section,
            planId: selectedPlan.id,
        });

        setSubmitting(false);
        if (!checkout.ok || !checkout.checkoutUrl) {
            setError(checkout.error ?? 'No pudimos iniciar el pago.');
            return;
        }

        window.location.assign(checkout.checkoutUrl);
    };

    const togglePause = async (order: BoostOrder) => {
        setError('');
        setMessage('');
        const nextStatus = order.status === 'paused' ? 'active' : 'paused';
        const ok = await updateBoostOrderStatus(order.id, nextStatus);
        if (!ok) {
            setError('No pudimos guardar el cambio.');
            return;
        }
        await loadData();
        setMessage(nextStatus === 'paused' ? 'Quedó en pausa.' : 'Vuelve a estar destacado.');
    };

    const endBoost = async (order: BoostOrder) => {
        setError('');
        setMessage('');
        const ok = await updateBoostOrderStatus(order.id, 'ended');
        if (!ok) {
            setError('No pudimos terminarlo.');
            return;
        }
        await loadData();
        setMessage('Destacado terminado.');
    };

    if (loading) return <PanelCard><SimpleLoading label="Cargando tus destacados" /></PanelCard>;

    const freeAvailable = hasFreeBoostAvailable(freeBoostQuota);
    const openOrders = orders.filter((order) => order.status !== 'ended');
    const endedOrders = orders.filter((order) => order.status === 'ended');

    return (
        <div className="grid grid-cols-[minmax(0,1fr)] gap-4">
            {error ? <PanelNotice tone="error">{error}</PanelNotice> : null}
            {message ? <PanelNotice tone="success">{message}</PanelNotice> : null}

            {listings.length === 0 ? (
                <PanelCard>
                    <PanelEmptyState
                        title={config.copy.boostActivateTitle}
                        description={config.copy.boostEmptyTargets}
                        action={<PanelButtonLink variant="primary" href={config.copy.boostEmptyTargetsLink}>{isOperatorVertical ? 'Ir a Mi negocio' : 'Publicar'}</PanelButtonLink>}
                    />
                </PanelCard>
            ) : !canManagePaidPromotion && !freeAvailable ? (
                <PanelCard>
                    <PanelEmptyState
                        title="Por ahora no puedes destacar"
                        description={accountIsShared && !canManageAccount
                            ? 'Lo contrata quien administra el espacio. Pídeselo a esa persona.'
                            : 'Estamos sumando publicaciones y visitas antes de abrir los destacados. Publicar sigue siendo gratis.'}
                    />
                </PanelCard>
            ) : (
                <section className="simple-card grid grid-cols-[minmax(0,1fr)] gap-5 p-5" aria-label={config.copy.boostActivateTitle}>
                    <div>
                        <h2 className="text-xl font-semibold tracking-tight">{config.copy.boostActivateTitle}</h2>
                        <p className="mt-1 text-(--fg-muted)">{config.copy.boostActivateDescription}</p>
                    </div>
                    <div className="grid grid-cols-[minmax(0,1fr)] gap-4 md:grid-cols-2">
                        <PanelField label={config.copy.boostTargetLabel}>
                            <ModernSelect
                                value={selectedListingId}
                                onChange={setSelectedListingId}
                                options={listings.map((item) => ({ value: item.id, label: item.title }))}
                                ariaLabel={config.copy.boostTargetLabel}
                            />
                        </PanelField>
                        {isOperatorVertical ? (
                            <PanelField label="Dónde">
                                <ModernSelect
                                    value={selectedSection}
                                    onChange={(value) => setSelectedSection(value as BoostSection)}
                                    options={operatorSectionOptions.map((item) => ({ value: item.id, label: item.label }))}
                                    ariaLabel="Dónde destacar"
                                />
                            </PanelField>
                        ) : null}
                    </div>

                    <div className="grid gap-3 md:grid-cols-3" role="group" aria-label="Por cuántos días">
                        {plans.map((plan) => (
                            <button key={plan.id} type="button" className="simple-option bg-(--bg-subtle)!" aria-pressed={selectedPlan?.id === plan.id} onClick={() => setSelectedPlanId(plan.id)}>
                                <span className="min-w-0 flex-1">
                                    <span className="block text-xl font-semibold tracking-tight">{plan.days} días</span>
                                    <span className="block text-sm">{plan.name}</span>
                                </span>
                                {canManagePaidPromotion ? <span className="font-semibold tabular-nums">{formatClCurrency(plan.price)}</span> : null}
                            </button>
                        ))}
                    </div>

                    {!hasBoostSlot ? <PanelNotice tone="warning">Ya no quedan lugares en {sectionMeta[section]?.label ?? 'esta sección'}. Vuelve a intentarlo cuando se libere uno.</PanelNotice> : null}

                    <div className="flex flex-wrap gap-2">
                        {freeAvailable && selectedPlan ? (
                            <PanelButton onClick={() => void activateFree()} variant={canManagePaidPromotion ? 'secondary' : 'primary'} disabled={submitting || !selectedListing || !hasBoostSlot}>
                                {freeBoostButtonLabel(freeBoostQuota)}
                            </PanelButton>
                        ) : null}
                        {canManagePaidPromotion ? (
                            <PanelButton onClick={() => void startPaidCheckout()} variant="primary" loading={submitting} disabled={!selectedListing || !selectedPlan || !hasBoostSlot}>
                                Pagar con Mercado Pago
                            </PanelButton>
                        ) : null}
                    </div>
                </section>
            )}

            {[
                { title: accountIsShared && canManageAccount ? 'Destacados del espacio' : 'Tus destacados', items: openOrders },
                { title: 'Anteriores', items: endedOrders },
            ].filter((group) => group.items.length > 0).map((group) => (
                <SimpleListCard key={group.title} title={group.title}>
                    {group.items.map((order) => {
                        const title = order.listing?.title ?? 'Publicación';
                        return (
                            <li key={order.id} className="simple-row">
                                <span className="min-w-0 flex-1">
                                    <span className="simple-row__title">{title}</span>
                                    <span className="simple-row__detail">{[order.sectionLabel ?? sectionMeta[order.section]?.label, `del ${formatClDate(order.startAt)} al ${formatClDate(order.endAt)}`, order.price > 0 ? formatClCurrency(order.price) : 'gratis'].filter(Boolean).join(', ')}</span>
                                </span>
                                {order.status === 'ended' ? null : <span className={`simple-tag shrink-0 ${order.status === 'active' ? 'simple-tag--signal' : ''}`}>{statusLabel(order.status)}</span>}
                                <SimpleMenu
                                    label={`Opciones de ${title}`}
                                    items={[
                                        order.listing?.href ? { label: 'Ver publicación', icon: <IconExternalLink size={20} />, href: order.listing.href } : null,
                                        order.status === 'active' || order.status === 'scheduled' ? { label: 'Pausar', icon: <IconPlayerPause size={20} />, onSelect: () => void togglePause(order) } : null,
                                        order.status === 'paused' ? { label: 'Reanudar', icon: <IconPlayerPlay size={20} />, onSelect: () => void togglePause(order) } : null,
                                        order.status !== 'ended' ? { label: 'Terminar', icon: <IconX size={20} />, onSelect: () => void endBoost(order) } : null,
                                    ]}
                                />
                            </li>
                        );
                    })}
                </SimpleListCard>
            ))}
        </div>
    );
}
