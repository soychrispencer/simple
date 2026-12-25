'use client';

import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { IconCheck, IconCreditCard, IconClockHour4, IconLoader2, IconReceipt, IconShieldCheck } from '@tabler/icons-react';
import type {
    ConfirmCheckoutResponse,
    PaymentOrderStatus,
    PaymentOrderView,
    PublicProfileVertical,
    SubscriptionCatalogResponse,
    SubscriptionPlan,
    SubscriptionPlanId,
} from '@simple/utils';
import {
    AGENDA_PLAN_CATALOG,
    AGENDA_PRICING,
    CHILE_VAT_RATE_BPS,
    addChileVat,
    fetchAccountBusinessLegal,
    fetchAccountPublicProfile,
    isPlatformLaunchActive,
    PLATFORM_LAUNCH_APP_LABELS,
    type PlatformLaunchVertical,
} from '@simple/utils';
import { AccountSubscriptionBillingModal } from './account-subscription-billing-modal.js';
import { ACCOUNT_SUBSCRIPTION_BILLING_BUTTON } from './account-copy.js';
import { SUBSCRIPTION_BILLING_HISTORY } from './finance-copy.js';
import { PanelButton } from './panel-button';
import { PanelCard } from './panel-card';
import { usePanelConfirm } from './panel-confirm-provider';
import { PanelBlockHeader, PanelNotice, PanelStatusBadge } from './panel-primitives';
import { MarketplaceSubscriptionLaunchNotice } from './marketplace-subscription-launch-notice.js';

const AGENDA_BUSINESS_QUOTE_MESSAGE = 'Hola, quiero el plan Negocios de SimpleAgenda. Somos ___ profesionales.';
const BUSINESS_QUOTE_PHONE = '56978623828';
function businessQuoteHref(appLabel: string): string {
    return `https://wa.me/${BUSINESS_QUOTE_PHONE}?text=${encodeURIComponent(`Hola, quiero cotizar el plan Negocios de ${appLabel}. Somos ___ personas en el equipo y manejamos unos ___ avisos.`)}`;
}
const AGENDA_BUSINESS_WHATSAPP_HREF = `https://wa.me/56978623828?text=${encodeURIComponent(AGENDA_BUSINESS_QUOTE_MESSAGE)}`;

function formatMoney(value: number, currency: 'CLP' | 'USD' = 'CLP'): string {
    if (currency === 'USD') {
        return value.toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 2 });
    }
    return value.toLocaleString('es-CL');
}

function paymentProviderLabel(): string {
    return 'Mercado Pago';
}

function trialMeta(catalog: SubscriptionCatalogResponse | null, currentPlanId: string) {
    if (currentPlanId !== 'free' || !catalog?.currentSubscription?.planExpiresAt) return null;
    if (catalog.currentSubscription.providerStatus === 'free') return null;
    const expiresAt = new Date(catalog.currentSubscription.planExpiresAt);
    const rawDays = Math.max(0, Math.ceil((expiresAt.getTime() - Date.now()) / (1000 * 60 * 60 * 24)));
    const daysRemaining = Math.min(rawDays, 30);
    return { daysRemaining, isExpired: daysRemaining === 0, expiresAt };
}

function isPaidSubscriptionPlan(plan: SubscriptionPlan): boolean {
    return plan.id === 'pro' || (plan.priceMonthly > 0 && plan.id !== 'free');
}

function subscriptionTone(status: PaymentOrderStatus): 'success' | 'warning' | 'neutral' | 'info' {
    if (status === 'approved' || status === 'authorized') return 'success';
    if (status === 'pending') return 'warning';
    if (status === 'cancelled') return 'neutral';
    return 'info';
}

function subscriptionLabel(status: PaymentOrderStatus): string {
    if (status === 'approved') return 'Aprobado';
    if (status === 'authorized') return 'Activo';
    if (status === 'pending') return 'Pendiente';
    if (status === 'cancelled') return 'Cancelado';
    return 'Rechazado';
}

function isCompanyBillingComplete(legal: {
    businessLegalName: string | null;
    businessTaxId: string | null;
    billingAddressId: string | null;
} | null): boolean {
    return Boolean(
        legal?.businessLegalName?.trim()
        && legal?.businessTaxId?.trim()
        && legal?.billingAddressId,
    );
}

export type SubscriptionManagerPayments = {
    fetchSubscriptionCatalog: () => Promise<SubscriptionCatalogResponse | null>;
    confirmCheckout: (input: {
        orderId: string;
        paymentId?: string | null;
    }) => Promise<ConfirmCheckoutResponse>;
    startSubscriptionCheckout: (input: {
        planId: Exclude<SubscriptionPlanId, 'free'>;
        billingCycle?: 'monthly' | 'annual';
        returnUrl: string;
    }) => Promise<{ ok: boolean; orderId?: string; checkoutUrl?: string | null; error?: string; alreadyActive?: boolean; message?: string }>;
    /** Cancela Pro (preapproval MP + downgrade). Opcional: si falta, no se muestra el botón. */
    cancelSubscription?: () => Promise<{ ok: boolean; error?: string; message?: string }>;
    /** Estado y activación de la prueba Pro opcional (SimpleAgenda y SimpleSerenatas). */
    fetchAgendaTrialStatus?: () => Promise<{
        state: 'available' | 'active' | 'used';
        endsAt: string | null;
        remainingDays: number | null;
        canManage: boolean;
    } | null>;
    activateAgendaTrial?: () => Promise<{ ok: boolean; error?: string }>;
};

export type SubscriptionManagerProps = SubscriptionManagerPayments & {
    subscriptionsPath?: string;
    /** Muestra aviso de capacidad (avisos + perfil) vs identidad de operador. */
    marketplaceMode?: boolean;
    /** Vertical marketplace para detectar operador empresa. */
    marketplaceVertical?: PublicProfileVertical;
    /** Vertical con modo lanzamiento (Agenda, Serenatas, o marketplace). */
    launchVertical?: PlatformLaunchVertical;
    /** Apps sin perfil marketplace (ej. Agenda) pueden resolver si el operador es empresa. */
    fetchCompanyBillingContext?: () => Promise<{ isCompany: boolean } | null>;
    /** Días de la prueba Pro opcional. Por defecto, los de SimpleAgenda. */
    optionalTrialDays?: number;
    /** Qué incluye Gratis, en una frase corta («hasta 10 serenatas nuevas al mes»). */
    freePlanSummary?: string;
    /** SimpleAgenda: dónde se arma el equipo una vez activo el plan Negocios. */
    businessTeamHref?: string;
};

export function SubscriptionManager({
    fetchSubscriptionCatalog,
    confirmCheckout,
    startSubscriptionCheckout,
    cancelSubscription,
    fetchAgendaTrialStatus,
    activateAgendaTrial,
    subscriptionsPath = '/panel/mi-cuenta/suscripcion',
    businessTeamHref,
    marketplaceMode = false,
    marketplaceVertical,
    launchVertical,
    fetchCompanyBillingContext,
    optionalTrialDays,
    freePlanSummary,
}: SubscriptionManagerProps) {
    const optionalTrial = Boolean(fetchAgendaTrialStatus);
    const trialDays = optionalTrialDays ?? AGENDA_PRICING.trialDays;
    const freeSummary = freePlanSummary ?? `hasta ${AGENDA_PRICING.free.monthlyBookings} citas nuevas al mes`;
    const searchParams = useSearchParams();
    const requestedPlan = searchParams.get('plan');
    const [loading, setLoading] = useState(true);
    const [plans, setPlans] = useState<SubscriptionPlan[]>([]);
    const [cancelling, setCancelling] = useState(false);
    const [currentPlanId, setCurrentPlanId] = useState<string>('free');
    const [currentPlanName, setCurrentPlanName] = useState('Gratuito');
    const [billingCycle, setBillingCycle] = useState<'monthly' | 'annual'>('monthly');
    const [currentBillingCycle, setCurrentBillingCycle] = useState<'monthly' | 'annual'>('monthly');
    const [orders, setOrders] = useState<PaymentOrderView[]>([]);
    const [checkoutEnabled, setCheckoutEnabled] = useState(false);
    const paymentProvider = 'mercadopago' as const;
    const [message, setMessage] = useState('');
    const [error, setError] = useState('');
    const [busyPlanId, setBusyPlanId] = useState<string | null>(null);
    const [handledPurchaseId, setHandledPurchaseId] = useState<string | null>(null);
    const [catalog, setCatalog] = useState<SubscriptionCatalogResponse | null>(null);
    const [billingModalOpen, setBillingModalOpen] = useState(false);
    const [isCompanyOperator, setIsCompanyOperator] = useState(false);
    const [companyBillingComplete, setCompanyBillingComplete] = useState(false);
    const [agendaTrial, setAgendaTrial] = useState<{
        state: 'available' | 'active' | 'used';
        endsAt: string | null;
        remainingDays: number | null;
        canManage: boolean;
    } | null>(null);
    const [activatingTrial, setActivatingTrial] = useState(false);
    const { confirm } = usePanelConfirm();

    const load = async () => {
        setLoading(true);
        const [catalogData, trialStatus] = await Promise.all([
            fetchSubscriptionCatalog(),
            fetchAgendaTrialStatus
                ? fetchAgendaTrialStatus().catch(() => null)
                : Promise.resolve(null),
        ]);
        if (fetchAgendaTrialStatus) setAgendaTrial(trialStatus);
        if (!catalogData) {
            setError('No pudimos cargar tus suscripciones.');
            setLoading(false);
            return;
        }

        setCatalog(catalogData);
        setPlans(catalogData.plans.filter(isPaidSubscriptionPlan));
        setOrders(catalogData.orders);
        setCheckoutEnabled(Boolean(catalogData.checkoutEnabled));
        const rawPlanId = catalogData.currentSubscription?.planId ?? catalogData.freePlan?.id ?? 'free';
        // En Agenda los planes son Gratis, Pro y Negocios. Un «pro_plus» guardado (cuentas antiguas o
        // integrantes de un equipo) se muestra como Pro.
        const legacyProPlus = launchVertical === 'agenda' && rawPlanId === 'pro_plus';
        const currentPlanId = legacyProPlus ? 'pro' : rawPlanId;
        const currentBillingCycle = catalogData.currentSubscription?.billingCycle === 'annual' ? 'annual' : 'monthly';
        setCurrentPlanId(currentPlanId);
        setCurrentBillingCycle(currentBillingCycle);
        const requestedBillingCycle = searchParams.get('billingCycle');
        setBillingCycle(requestedBillingCycle === 'annual' || requestedBillingCycle === 'monthly'
            ? requestedBillingCycle
            : currentBillingCycle);
        setCurrentPlanName(
            legacyProPlus ? AGENDA_PLAN_CATALOG.pro.name : catalogData.currentSubscription?.planName ?? catalogData.freePlan?.name ?? 'Gratuito',
        );
        if (!catalogData.accountContext || catalogData.accountContext.canManageBilling) {
            await loadCompanyBillingContext(catalogData.accountContext);
        } else {
            setCompanyBillingComplete(false);
            setIsCompanyOperator(catalogData.accountContext?.accountKind === 'company');
        }
        setLoading(false);
    };

    const loadCompanyBillingContext = async (accountContext = catalog?.accountContext) => {
        const legal = await fetchAccountBusinessLegal();
        setCompanyBillingComplete(isCompanyBillingComplete(legal));

        if (accountContext) {
            setIsCompanyOperator(accountContext.accountKind === 'company');
            return;
        }

        if (fetchCompanyBillingContext) {
            const context = await fetchCompanyBillingContext();
            setIsCompanyOperator(Boolean(context?.isCompany));
            return;
        }

        if (marketplaceVertical) {
            const profileResponse = await fetchAccountPublicProfile(marketplaceVertical);
            setIsCompanyOperator(profileResponse?.profile?.accountKind === 'company');
            return;
        }

        setIsCompanyOperator(false);
    };

    useEffect(() => {
        void load();
    }, []);

    useEffect(() => {
        if (searchParams.get('billing') === '1') {
            setBillingModalOpen(true);
        }
    }, [searchParams]);

    const applyConfirmResult = async (result: Awaited<ReturnType<typeof confirmCheckout>>) => {
        if (!result.ok) {
            setError(result.error ?? 'No pudimos confirmar la suscripción.');
            return;
        }

        if (result.status === 'authorized' || result.status === 'approved') {
            setMessage('Suscripción activada correctamente.');
        } else if (result.status === 'pending') {
            setMessage(`Tu suscripción quedó pendiente de validación en ${paymentProviderLabel()}.`);
        } else if (result.status === 'cancelled') {
            setError('La suscripción fue cancelada.');
        } else {
            setError('La suscripción no pudo ser aprobada.');
        }

        await load();
    };

    useEffect(() => {
        const purchaseId = searchParams.get('purchaseId');
        if (!purchaseId || handledPurchaseId === purchaseId) return;

        setHandledPurchaseId(purchaseId);
        setError('');

        void (async () => {
            const paymentId = searchParams.get('payment_id') ?? searchParams.get('collection_id');
            const payload: { orderId: string; paymentId?: string } = {
                orderId: purchaseId,
            };
            if (paymentId) {
                payload.paymentId = paymentId;
            }
            await applyConfirmResult(await confirmCheckout(payload));
        })();
    }, [handledPurchaseId, paymentProvider, searchParams]);

    const agendaBilling = launchVertical === 'agenda';
    const paidPlans = useMemo(
        () => plans.filter((plan) => (
            plan.id === 'pro'
            || (marketplaceMode && !agendaBilling && plan.id === 'enterprise')
        )),
        [agendaBilling, marketplaceMode, plans],
    );

    const trial = useMemo(
        () => agendaBilling || optionalTrial ? null : trialMeta(catalog, currentPlanId),
        [agendaBilling, optionalTrial, catalog, currentPlanId],
    );
    const proPlan = paidPlans.find((plan) => plan.id === 'pro') ?? null;
    const currentPaidPlan = paidPlans.find((plan) => plan.id === currentPlanId) ?? proPlan;
    const isPaidCurrent = currentPlanId === 'pro' || currentPlanId === 'enterprise';
    const manualPlan = catalog?.currentSubscription?.providerStatus === 'manual';
    // Ya canceló: el plan sigue hasta el fin de lo pagado y no se renueva.
    const renewalCancelled = catalog?.currentSubscription?.providerStatus === 'renewal_cancelled';
    const paidUntilLabel = catalog?.currentSubscription?.planExpiresAt
        ? new Intl.DateTimeFormat('es-CL', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'America/Santiago' })
            .format(new Date(catalog.currentSubscription.planExpiresAt))
        : null;
    const renewalCancelledNotice = renewalCancelled
        ? `No se renueva. Tu plan sigue activo${paidUntilLabel ? ` hasta el ${paidUntilLabel}` : ''} y después tu cuenta pasa a Gratis.`
        : null;
    const enterprisePlan = paidPlans.find((plan) => plan.id === 'enterprise') ?? null;
    const planCardCount = [proPlan, enterprisePlan].filter(Boolean).length;
    const selectedBillingCycle = agendaBilling ? billingCycle : 'monthly';
    const isAnnualBilling = selectedBillingCycle === 'annual';
    const subscriptionPromotion = currentPlanId === 'free' && !isAnnualBilling ? proPlan?.promotion ?? null : null;
    const summaryPlanPrice = currentPaidPlan?.priceMonthly ?? proPlan?.priceMonthly ?? 0;
    const selectedProPrice = isAnnualBilling
        ? AGENDA_PRICING.proAnnualTotalNetClp
        : subscriptionPromotion?.priceMonthly ?? proPlan?.priceMonthly ?? 0;
    const summaryBillingPrice = currentPlanId === 'enterprise'
        ? enterprisePlan?.priceMonthly ?? selectedProPrice
        : selectedProPrice;
    const currentCycleLabel = currentBillingCycle === 'annual' ? 'anual' : 'mensual';
    const selectedCycleLabel = isAnnualBilling ? 'anual' : 'mensual';
    const canManageBilling = catalog?.accountContext
        ? Boolean(catalog.accountContext.canManageBilling)
        : !marketplaceMode;
    const marketplaceIndividual = marketplaceMode && catalog?.accountContext?.accountKind === 'individual';
    const canSelfServeEnterprise = marketplaceMode && catalog?.accountContext?.accountKind === 'company';
    const marketplaceEntitlements = marketplaceMode ? catalog?.entitlements ?? null : null;

    const activateOptionalTrial = async () => {
        if (!activateAgendaTrial) return;
        setActivatingTrial(true);
        setError('');
        setMessage('');
        try {
            const result = await activateAgendaTrial();
            if (!result.ok) {
                setError(result.error ?? 'No pudimos activar la prueba Pro.');
                const status = await fetchAgendaTrialStatus?.().catch(() => null);
                if (status) setAgendaTrial(status);
                return;
            }
            setMessage(`Prueba Pro activada por ${trialDays} días.`);
            await load();
        } catch {
            setError('No pudimos conectar para activar la prueba Pro. Inténtalo nuevamente.');
        } finally {
            setActivatingTrial(false);
        }
    };

    const startCheckout = async (planId: Exclude<SubscriptionPlanId, 'free'>, cycleOverride?: 'monthly' | 'annual') => {
        setBusyPlanId(planId);
        setError('');
        setMessage('');

        const result = await startSubscriptionCheckout({
            planId,
            billingCycle: cycleOverride ?? selectedBillingCycle,
            returnUrl: `${window.location.origin}${subscriptionsPath}`,
        });

        if (result.alreadyActive) {
            setMessage(result.message ?? 'Tu plan ya está activo.');
            setBusyPlanId(null);
            await load();
            return;
        }

        if (!result.ok || !result.checkoutUrl) {
            setError(result.error ?? 'No pudimos iniciar la suscripción.');
            setBusyPlanId(null);
            return;
        }

        try {
            const target = new URL(result.checkoutUrl, window.location.href);
            const purchaseId = target.searchParams.get('purchaseId') ?? result.orderId;
            const isDevReturn =
                target.origin === window.location.origin
                && target.searchParams.get('checkout') === 'return'
                && Boolean(purchaseId);

            if (isDevReturn && purchaseId) {
                await applyConfirmResult(await confirmCheckout({ orderId: purchaseId }));
                setBusyPlanId(null);
                return;
            }
        } catch {
            // Si la URL no es parseable, seguimos con redirección clásica.
        }

        window.location.assign(result.checkoutUrl);
    };

    const handleCancelSubscription = async () => {
        if (
            !cancelSubscription
            || currentPlanId === 'free'
            || (currentPlanId !== 'enterprise' && !plans.some((plan) => plan.id === currentPlanId && plan.id !== 'free'))
            || cancelling
        ) return;
        const confirmed = await confirm({
            title: `Cancelar tu plan ${currentPlanName}`,
            message: agendaBilling
                ? `No se renovará el cobro y mantienes el plan hasta el fin del período que ya pagaste (no hay devoluciones). Después tu cuenta pasa a Gratis: conservas tus datos, tu perfil público y hasta ${AGENDA_PRICING.free.monthlyBookings} citas nuevas al mes.${currentPlanId === 'enterprise' ? ' Las agendas de los demás profesionales de tu centro quedarán en pausa (sin borrar nada) hasta que vuelvas a contratar Negocios.' : ''}`
                : `Dejarás de renovar el cobro en Mercado Pago y el acceso a funciones pagadas terminará. Tu configuración se mantiene guardada.`,
            confirmLabel: 'Cancelar plan',
            cancelLabel: 'Mantener plan',
            tone: 'danger',
        });
        if (!confirmed) return;

        setCancelling(true);
        setError('');
        setMessage('');
        try {
            const result = await cancelSubscription();
            if (!result.ok) {
                setError(result.error ?? 'No pudimos cancelar la suscripción.');
                return;
            }
            setMessage(result.message ?? 'Suscripción cancelada.');
            await load();
        } catch {
            setError('No pudimos comprobar la cancelación. Actualiza la página para revisar el estado de tu plan.');
        } finally {
            setCancelling(false);
        }
    };

    const effectiveLaunchVertical: PlatformLaunchVertical | null =
        launchVertical
        ?? (marketplaceVertical === 'autos' || marketplaceVertical === 'propiedades'
            ? marketplaceVertical
            : null);

    if (effectiveLaunchVertical && isPlatformLaunchActive(effectiveLaunchVertical)) {
        return (
            <MarketplaceSubscriptionLaunchNotice
                appLabel={PLATFORM_LAUNCH_APP_LABELS[effectiveLaunchVertical]}
            />
        );
    }

    return (
        <div className="space-y-6">
            {catalog?.accountContext && !loading && !canManageBilling ? (
                <PanelNotice tone="neutral">
                    {marketplaceMode
                        ? 'Puedes revisar el plan del espacio. Solo quienes lo administran pueden gestionar pagos o suscripciones.'
                        : `El plan de ${catalog.accountContext.accountName || 'este espacio'} se gestiona desde la cuenta. Pide a su dueño o administrador que haga cambios de plan o facturación.`}
                </PanelNotice>
            ) : null}
            {message ? <PanelNotice tone="success">{message}</PanelNotice> : null}
            {error ? <PanelNotice tone="error">{error}</PanelNotice> : null}
            {!checkoutEnabled && !loading ? (
                <PanelNotice tone="warning">
                    No pudimos iniciar el pago en línea. Contacta a soporte para completar tu suscripción.
                </PanelNotice>
            ) : null}
            {!loading && catalog?.checkoutEnabled && catalog.mercadoPagoEnabled === false ? (
                <PanelNotice tone="info">
                    Modo desarrollo: al suscribirte se simula el pago y el plan queda activo sin ir a Mercado Pago. En producción el cobro es real.
                </PanelNotice>
            ) : null}
            {marketplaceEntitlements ? (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-(--border) bg-(--bg-subtle) px-4 py-3 text-sm">
                    <span className="text-(--fg-secondary)">Publicaciones en uso</span>
                    <strong className="text-(--fg)">
                        {marketplaceEntitlements.usage.activeListings}
                        {marketplaceEntitlements.limits.activeListings === null
                            ? ' · sin límite'
                            : ' de ' + marketplaceEntitlements.limits.activeListings}
                    </strong>
                    {marketplaceEntitlements.listingLimitReason ? (
                        <span className="basis-full text-xs text-(--fg-muted)">{marketplaceEntitlements.listingLimitReason}</span>
                    ) : null}
                </div>
            ) : null}
            {marketplaceEntitlements && catalog?.accountContext?.accountKind === 'company' ? (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-(--border) bg-(--bg-subtle) px-4 py-3 text-sm">
                    <span className="text-(--fg-secondary)">Equipo en uso</span>
                    <strong className="text-(--fg)">
                        {marketplaceEntitlements.usage.teamMembers} integrantes · sin tope por ahora
                    </strong>
                    <span className="basis-full text-xs text-(--fg-muted)">
                        Incluye integrantes activos e invitaciones vigentes. Cada persona conserva los permisos de su rol.
                    </span>
                </div>
            ) : null}

            {!loading && optionalTrial && currentPlanId === 'free' && agendaTrial ? (
                <div className="flex flex-col gap-4 rounded-2xl border border-(--accent-border) bg-(--accent-subtle) p-5 sm:flex-row sm:items-center sm:justify-between sm:p-6">
                    <div className="max-w-2xl">
                        <div className="mb-2 flex flex-wrap items-center gap-2">
                            <PanelStatusBadge
                                label={agendaTrial.state === 'available'
                                    ? `Prueba Pro · ${trialDays} días`
                                    : agendaTrial.state === 'active' ? 'Prueba Pro activa' : 'Prueba Pro utilizada'}
                                tone={agendaTrial.state === 'active' ? 'info' : 'neutral'}
                            />
                            {agendaTrial.state === 'active' && agendaTrial.remainingDays !== null ? (
                                <span className="rounded-full border border-(--border) bg-(--surface) px-2.5 py-0.5 text-xs font-semibold text-(--fg-secondary)">
                                    {agendaTrial.remainingDays} {agendaTrial.remainingDays === 1 ? 'día restante' : 'días restantes'}
                                </span>
                            ) : null}
                        </div>
                        <h3 className="text-lg font-semibold text-(--fg)">
                            {agendaTrial.state === 'available'
                                ? `Prueba Pro gratis por ${trialDays} días, cuando estés listo`
                                : agendaTrial.state === 'active'
                                    ? 'Tienes acceso completo a Pro'
                                    : 'Este espacio ya utilizó la prueba Pro'}
                        </h3>
                        <p className="mt-1 text-sm text-(--fg-secondary)">
                            {agendaTrial.state === 'available'
                                ? 'Este espacio sigue en Gratis hasta que lo actives. No pide tarjeta y, al terminar, vuelve a Gratis sin cobro automático.'
                                : agendaTrial.state === 'active'
                                    ? 'Al terminar el período, este espacio vuelve a Gratis. No se realiza ningún cobro automático.'
                                    : `Tu perfil público sigue disponible en Gratis, con ${freeSummary}.`}
                        </p>
                        {agendaTrial.state === 'available' && !agendaTrial.canManage ? (
                            <p className="mt-2 text-sm font-medium text-(--fg-muted)">
                                Pide al dueño o administrador de este espacio que active la prueba.
                            </p>
                        ) : null}
                    </div>
                    {agendaTrial.state === 'available' && agendaTrial.canManage && activateAgendaTrial ? (
                        <PanelButton
                            variant="primary"
                            loading={activatingTrial}
                            disabled={activatingTrial || busyPlanId !== null || cancelling}
                            onClick={() => void activateOptionalTrial()}
                            className="shrink-0"
                        >
                            Activar prueba Pro
                        </PanelButton>
                    ) : null}
                </div>
            ) : null}

            {!loading && trial ? (
                <div
                    className={`rounded-2xl border p-5 ${trial.isExpired ? 'border-error-border bg-error-subtle' : 'border-(--accent-border) bg-(--accent-subtle)'}`}
                >
                    <div className="flex flex-wrap items-center gap-2 mb-2">
                        <PanelStatusBadge
                            label={trial.isExpired ? (agendaBilling ? 'Ahora estás en Gratis' : 'Prueba expirada') : 'Prueba gratuita activa'}
                            tone={trial.isExpired ? (agendaBilling ? 'neutral' : 'warning') : 'info'}
                        />
                        {!trial.isExpired ? (
                            <span className="rounded-full border border-(--border) bg-(--surface) px-2.5 py-0.5 text-xs font-semibold text-(--fg-secondary)">
                                {trial.daysRemaining} {trial.daysRemaining === 1 ? 'día restante' : 'días restantes'}
                            </span>
                        ) : null}
                    </div>
                    <h3 className="text-lg font-semibold text-(--fg)">
                        {trial.isExpired
                            ? (agendaBilling ? 'Tu cuenta sigue disponible en Gratis' : 'Activa Pro para seguir usando el panel')
                            : 'Tienes acceso completo durante tu prueba'}
                    </h3>
                    <p className="mt-1 text-sm text-(--fg-secondary)">
                        {trial.isExpired
                            ? (agendaBilling
                                ? `Tu perfil público y tus datos se mantienen. Gratis incluye hasta ${AGENDA_PRICING.free.monthlyBookings} citas nuevas al mes (las canceladas también cuentan), ${AGENDA_PRICING.free.activeServices} servicios y ${AGENDA_PRICING.free.activeLocations} ubicación; no hay cobro automático.`
                                : 'Tu configuración se mantiene guardada. Solo falta activar Pro para volver a operar.')
                            : 'Puedes activar Pro ahora o esperar al fin de la prueba. Sin permanencia.'}
                    </p>
                </div>
            ) : null}

            <PanelCard size="lg">
                <PanelBlockHeader
                    title={currentPlanId === 'pro'
                        ? 'Tu plan Pro'
                            : currentPlanId === 'enterprise'
                                ? 'Tu plan Negocios'
                                : marketplaceIndividual ? 'Plan particular' : 'Elige tu plan'}
                    description={
                        isPaidCurrent
                            ? manualPlan
                                ? 'Plan activo asignado por Simple. No tiene cobro automático.'
                                : `Suscripción ${currentCycleLabel} activa. El cobro se gestiona con ${paymentProviderLabel()}.`
                            : marketplaceIndividual
                                ? 'Tu cuenta puede seguir publicando en el plan gratuito. La oferta profesional se muestra al configurar otro tipo de actividad.'
                                : canSelfServeEnterprise
                                    ? 'Elige la capacidad que necesita la cartera y el equipo de este espacio. El plan se comparte entre sus integrantes.'
                                : agendaBilling
                                ? 'Elige Pro o Negocios con pago mensual o anual y cancela cuando quieras.'
                                : marketplaceMode
                                    ? 'Pro reúne las herramientas profesionales para administrar tus publicaciones y oportunidades en un solo espacio.'
                                    : 'Un plan con todo incluido. Facturación mensual y cancelación cuando quieras.'
                    }
                />

                {marketplaceMode ? (
                    <p className="mt-3 max-w-3xl text-sm leading-relaxed text-(--fg-secondary)">
                        Simple también reúne las consultas y su seguimiento en el CRM del mismo espacio
                        {marketplaceVertical === 'propiedades'
                            ? ', y conecta las visitas con tus propiedades mediante SimpleAgenda.'
                            : '.'}
                    </p>
                ) : null}

                {agendaBilling ? (
                    <div className="mt-5 flex flex-col gap-3 rounded-xl border border-(--border) bg-(--bg-subtle) p-4 sm:flex-row sm:items-center sm:justify-between">
                        <div>
                            <p className="text-sm font-semibold text-(--fg)">Frecuencia de pago</p>
                            <p className="mt-1 text-xs leading-relaxed text-(--fg-muted)">
                                {isAnnualBilling
                                    ? 'El plan anual se cobra por adelantado cada 12 meses.'
                                    : 'El pago mensual se renueva cada mes.'}
                            </p>
                        </div>
                        <div className="inline-flex w-full rounded-xl border border-(--border) bg-(--surface) p-1 sm:w-auto" role="group" aria-label="Frecuencia de pago">
                            <button
                                type="button"
                                aria-pressed={!isAnnualBilling}
                                onClick={() => setBillingCycle('monthly')}
                                className={`min-h-10 flex-1 rounded-lg px-4 text-sm font-semibold sm:flex-none ${!isAnnualBilling ? 'bg-(--accent-subtle) text-(--fg)' : 'text-(--fg-secondary)'}`}
                            >
                                Mensual
                            </button>
                            <button
                                type="button"
                                aria-pressed={isAnnualBilling}
                                onClick={() => setBillingCycle('annual')}
                                className={`min-h-10 flex-1 rounded-lg px-4 text-sm font-semibold sm:flex-none ${isAnnualBilling ? 'bg-(--accent-subtle) text-(--fg)' : 'text-(--fg-secondary)'}`}
                            >
                                Anual · Ahorra 20%
                            </button>
                        </div>
                    </div>
                ) : null}

                {loading ? (
                    <p className="mt-5 text-sm text-(--fg-muted)" role="status">Cargando planes…</p>
                ) : proPlan || enterprisePlan ? (
                    <div className="@container mt-5">
                    <div className={`grid gap-5 lg:items-stretch ${
                        marketplaceMode
                            ? proPlan && enterprisePlan ? 'lg:grid-cols-2' : 'lg:grid-cols-1'
                            // Según el ancho real del bloque (el menú de configuración le quita espacio).
                            : planCardCount >= 2
                                ? '@2xl:grid-cols-2'
                                : '@2xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]'
                    }`}>
                        {proPlan ? (
                            <article
                            className={`flex h-full flex-col rounded-card border p-5 sm:p-6 ${
                                        currentPlanId === 'pro'
                                            ? 'border-(--accent-border) bg-(--accent-subtle)'
                                            : requestedPlan === 'pro' && currentPlanId === 'free'
                                              ? 'border-(--accent) bg-(--surface) ring-2 ring-(--accent)/25'
                                              : 'border-(--border) bg-(--surface)'
                            }`}
                        >
                            <div className="flex items-start justify-between gap-3">
                                <div>
                                    <p className="text-xs font-semibold uppercase tracking-wide text-(--fg-muted)">Plan {selectedCycleLabel}</p>
                                    <h3 className="mt-1 text-2xl font-semibold text-(--fg)">{proPlan.name}</h3>
                                    <p className="mt-2 text-sm leading-relaxed text-(--fg-secondary)">{proPlan.description}</p>
                                </div>
                                {currentPlanId === 'pro' ? (
                                    <PanelStatusBadge label="Activo" tone="success" />
                                ) : currentPlanId === 'enterprise' ? (
                                    <PanelStatusBadge label="Incluido en Negocios" tone="neutral" size="sm" />
                                ) : requestedPlan === 'pro' && currentPlanId === 'free' ? (
                                    <PanelStatusBadge label="Elegido" tone="info" size="sm" />
                                ) : (
                                    <PanelStatusBadge label="Recomendado" tone="info" size="sm" />
                                )}
                            </div>

                            <div className="mt-6 rounded-xl border border-(--border) bg-(--bg-subtle) p-4">
                                <p className="text-3xl font-bold tracking-tight text-(--fg)">
                                    {proPlan.currency === 'USD' ? 'US$' : '$'}
                                    {formatMoney(selectedProPrice, proPlan.currency)}
                                    <span className="ml-1 whitespace-nowrap text-base font-medium text-(--fg-muted)">
                                        {isAnnualBilling ? '+ IVA / año' : proPlan.currency === 'USD' ? '/ mes' : '+ IVA / mes'}
                                    </span>
                                </p>
                                {agendaBilling && isAnnualBilling ? (
                                    <p className="mt-1 text-sm leading-relaxed text-(--fg-secondary)">
                                        Equivale a ${formatMoney(AGENDA_PRICING.proAnnualMonthlyEquivalentNetClp)} + IVA / mes. Total anual estimado: ${formatMoney(addChileVat(selectedProPrice))}. Ahorras {AGENDA_PRICING.proAnnualDiscountPct}%.
                                    </p>
                                ) : proPlan.currency === 'CLP' && subscriptionPromotion ? (
                                    <p className="mt-1 text-sm leading-relaxed text-(--fg-secondary)">
                                        Precio promocional por {subscriptionPromotion.durationMonths} meses. Luego, ${formatMoney(proPlan.priceMonthly, 'CLP')} + IVA / mes.
                                        <br />
                                        Total estimado: ${formatMoney(addChileVat(subscriptionPromotion.priceMonthly), 'CLP')} / mes durante la promoción; después, ${formatMoney(addChileVat(proPlan.priceMonthly), 'CLP')} / mes.
                                    </p>
                                ) : proPlan.currency === 'CLP' ? (
                                    <p className="mt-1 text-sm text-(--fg-secondary)">
                                        {marketplaceMode ? 'Total mensual con IVA:' : 'Total estimado:'} ${formatMoney(addChileVat(selectedProPrice), 'CLP')} / mes
                                    </p>
                                ) : (
                                    <p className="mt-1 text-sm text-(--fg-secondary)">
                                        Cobro en CLP vía Mercado Pago (tarjetas chilenas e internacionales según tu medio de pago).
                                    </p>
                                )}
                            </div>

                            <div className="mt-5 grid flex-1 content-start gap-2">
                                {proPlan.features.map((feature) => (
                                    <div key={feature} className="flex items-start gap-2 text-sm">
                                        <IconCheck size={14} className="mt-0.5 shrink-0 text-accent-ink" />
                                        <span className="text-(--fg-secondary)">{feature}</span>
                                    </div>
                                ))}
                            </div>

                            <div className="mt-6 space-y-2 pt-2">
                                <PanelButton
                                    className="w-full"
                                    variant={currentPlanId === 'pro' ? 'secondary' : 'primary'}
                                    disabled={
                                        currentPlanId !== 'free'
                                        || busyPlanId === proPlan.id
                                        || !checkoutEnabled
                                        || !canManageBilling
                                        || cancelling
                                    }
                                        onClick={() => void startCheckout('pro')}
                                >
                                    {busyPlanId === proPlan.id ? (
                                        <IconLoader2 size={14} className="animate-spin" />
                                    ) : (
                                        <IconCreditCard size={14} />
                                    )}
                                    {currentPlanId === 'pro' && currentBillingCycle === selectedBillingCycle
                                        ? `Plan Pro ${selectedCycleLabel} activo`
                                        : currentPlanId === 'pro'
                                            ? `Cancela tu Pro ${currentCycleLabel} para cambiar a ${selectedCycleLabel}`
                                            : currentPlanId === 'enterprise'
                                                ? 'Incluido en Negocios'
                                            : `Contratar Pro ${selectedCycleLabel} con ${paymentProviderLabel()}`}
                                </PanelButton>
                                {currentPlanId === 'pro' && renewalCancelledNotice ? (
                                    <p className="text-xs leading-relaxed text-(--fg-muted)">{renewalCancelledNotice}</p>
                                ) : null}
                                {currentPlanId === 'pro' && cancelSubscription && !renewalCancelled ? (
                                    <PanelButton
                                        className="w-full"
                                        variant="danger"
                                        disabled={cancelling || busyPlanId !== null || !canManageBilling}
                                        loading={cancelling}
                                        onClick={() => void handleCancelSubscription()}
                                    >
                                            Cancelar Pro {currentCycleLabel}
                                    </PanelButton>
                                ) : null}
                            </div>
                            </article>
                        ) : null}

                        {enterprisePlan ? (
                            <article
                                className={`flex h-full flex-col rounded-card border p-5 sm:p-6 ${
                                    currentPlanId === 'enterprise' ? 'border-(--accent-border) bg-(--accent-subtle)' : 'border-(--border) bg-(--surface)'
                                }`}
                            >
                                <div className="flex items-start justify-between gap-3">
                                    <div>
                                        <p className="text-xs font-semibold uppercase tracking-wide text-(--fg-muted)">Para operaciones de mayor escala</p>
                                        <h3 className="mt-1 text-2xl font-semibold text-(--fg)">{enterprisePlan.name}</h3>
                                        <p className="mt-2 text-sm leading-relaxed text-(--fg-secondary)">{enterprisePlan.description}</p>
                                    </div>
                                    {currentPlanId === 'enterprise' ? (
                                        <PanelStatusBadge label="Activo" tone="success" />
                                    ) : (
                                        <PanelStatusBadge label="Más capacidad" tone="info" size="sm" />
                                    )}
                                </div>

                                <div className="mt-6 rounded-xl border border-(--border) bg-(--bg-subtle) p-4">
                                    {currentPlanId !== 'enterprise' ? (
                                        <>
                                            <p className="text-2xl font-bold tracking-tight text-(--fg)">Precio a cotizar</p>
                                            <p className="mt-1 text-sm text-(--fg-secondary)">Según el tamaño de tu equipo y tu cartera. Te respondemos por WhatsApp.</p>
                                        </>
                                    ) : (<>
                                    <p className="text-3xl font-bold tracking-tight text-(--fg)">
                                        {enterprisePlan.currency === 'USD' ? 'US$' : '$'}{formatMoney(enterprisePlan.priceMonthly, enterprisePlan.currency)}
                                        <span className="ml-1 whitespace-nowrap text-base font-medium text-(--fg-muted)">
                                            {enterprisePlan.currency === 'CLP' ? '+ IVA / mes' : '/ mes'}
                                        </span>
                                    </p>
                                    {enterprisePlan.currency === 'CLP' ? (
                                        <p className="mt-1 text-sm text-(--fg-secondary)">
                                        {marketplaceMode ? 'Total mensual con IVA:' : 'Total estimado:'} ${formatMoney(addChileVat(enterprisePlan.priceMonthly), 'CLP')} / mes
                                        </p>
                                    ) : null}
                                    </>)}
                                </div>

                                <div className="mt-5 grid flex-1 content-start gap-2">
                                    {enterprisePlan.features.map((feature) => (
                                        <div key={feature} className="flex items-start gap-2 text-sm">
                                            <IconCheck size={14} className="mt-0.5 shrink-0 text-accent-ink" />
                                            <span className="text-(--fg-secondary)">{feature}</span>
                                        </div>
                                    ))}
                                </div>

                                <div className="mt-6 space-y-2 pt-2">
                                    {currentPlanId === 'enterprise' ? (
                                        <PanelButton className="w-full" variant="secondary" disabled>
                                            <IconCreditCard size={14} />
                                            Plan Negocios activo
                                        </PanelButton>
                                    ) : (
                                        <a
                                            href={businessQuoteHref(effectiveLaunchVertical ? PLATFORM_LAUNCH_APP_LABELS[effectiveLaunchVertical] : 'Simple')}
                                            target="_blank"
                                            rel="noopener noreferrer"
                                            className="inline-flex min-h-11 w-full items-center justify-center rounded-button bg-(--accent) px-4 text-sm font-semibold text-(--accent-contrast,#fff)"
                                        >
                                            Cotizar por WhatsApp
                                        </a>
                                    )}
                                    {currentPlanId === 'enterprise' && cancelSubscription ? (
                                        <PanelButton
                                            className="w-full"
                                            variant="danger"
                                            disabled={cancelling || busyPlanId !== null || !canManageBilling}
                                            loading={cancelling}
                                            onClick={() => void handleCancelSubscription()}
                                        >
                                            Cancelar Negocios
                                        </PanelButton>
                                    ) : null}
                                </div>
                            </article>
                        ) : null}

                        {!marketplaceMode ? (
                            <aside className={`flex h-full flex-col gap-4 rounded-card border border-(--border) bg-(--bg-subtle) p-5 sm:p-6 ${planCardCount >= 2 ? '@2xl:col-span-2' : ''}`}>
                            <div>
                                <p className="text-xs font-semibold uppercase tracking-wide text-(--fg-muted)">Resumen</p>
                                <h4 className="mt-1 text-lg font-semibold text-(--fg)">
                                    {isPaidCurrent ? 'Tu suscripción' : 'Antes de activar'}
                                </h4>
                            </div>

                            <div className={planCardCount >= 2 ? 'grid grid-cols-1 gap-3 @2xl:grid-cols-3' : 'space-y-3'}>
                                <div className="flex gap-3 rounded-xl border border-(--border) bg-(--surface) p-3">
                                    <div className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-(--accent-subtle) text-accent-ink">
                                        <IconClockHour4 size={18} />
                                    </div>
                                    <div>
                                        <p className="text-sm font-medium text-(--fg)">{isPaidCurrent ? 'Renovación' : agendaBilling || optionalTrial ? `Prueba Pro de ${trialDays} días` : 'Prueba de 30 días'}</p>
                                        <p className="text-xs leading-relaxed text-(--fg-muted)">
                                            {isPaidCurrent
                                                ? manualPlan
                                                    ? 'Tu plan no se renueva con cobro automático.'
                                                    : currentBillingCycle === 'annual'
                                                        ? `Se renueva cada 12 meses con ${paymentProviderLabel()}.`
                                                        : `Se renueva cada mes con ${paymentProviderLabel()}.`
                                                : trial?.isExpired
                                                ? (agendaBilling
                                                    ? `Tu cuenta continúa en Gratis, con perfil público y ${AGENDA_PRICING.free.monthlyBookings} citas nuevas al mes; las canceladas también cuentan.`
                                                    : 'Tu prueba terminó. Pro reactiva el acceso completo.')
                                                : trial
                                                    ? `Te quedan ${trial.daysRemaining} días con todo incluido.`
                                                    : (agendaBilling || optionalTrial) && currentPlanId === 'free'
                                                        ? agendaTrial?.state === 'available'
                                                            ? `Activa la prueba Pro de ${trialDays} días cuando estés listo; tu cuenta empieza en Gratis.`
                                                            : agendaTrial?.state === 'active'
                                                                ? `Te quedan ${agendaTrial.remainingDays ?? 0} días de Pro. Después vuelves a Gratis sin cobro automático.`
                                                                : 'Tu cuenta sigue en Gratis. No hay cobro automático.'
                                                        : 'Al registrarte tuviste acceso completo para configurar tu cuenta.'}
                                        </p>
                                    </div>
                                </div>

                                <div className="flex gap-3 rounded-xl border border-(--border) bg-(--surface) p-3">
                                    <div className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-(--accent-subtle) text-accent-ink">
                                        <IconShieldCheck size={18} />
                                    </div>
                                    <div>
                                        <p className="text-sm font-medium text-(--fg)">Sin permanencia</p>
                                        <p className="text-xs leading-relaxed text-(--fg-muted)">
                                            {cancelSubscription
                                                ? 'Cancela cuando quieras desde este panel. Tus datos permanecen en tu cuenta.'
                                                : `Cancela cuando quieras desde ${paymentProviderLabel()}. Tus datos permanecen en tu cuenta.`}
                                        </p>
                                    </div>
                                </div>

                                <div className="flex gap-3 rounded-xl border border-(--border) bg-(--surface) p-3">
                                    <div className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-(--accent-subtle) text-accent-ink">
                                        <IconReceipt size={18} />
                                    </div>
                                    <div>
                                        <p className="text-sm font-medium text-(--fg)">Cobro transparente</p>
                                        <p className="text-xs leading-relaxed text-(--fg-muted)">
                                            {subscriptionPromotion ? (
                                                <>Neto ${formatMoney(subscriptionPromotion.priceMonthly)} + IVA {CHILE_VAT_RATE_BPS / 100}% por {subscriptionPromotion.durationMonths} meses; luego ${formatMoney(summaryPlanPrice)} + IVA al mes.</>
                                            ) : agendaBilling && isAnnualBilling ? (
                                                <>Neto anual ${formatMoney(summaryBillingPrice)} + IVA {CHILE_VAT_RATE_BPS / 100}% (${formatMoney(addChileVat(summaryBillingPrice) - summaryBillingPrice)}). El cobro se renueva cada 12 meses.</>
                                            ) : (
                                                <>Neto mensual ${formatMoney(summaryBillingPrice)} + IVA {CHILE_VAT_RATE_BPS / 100}% (${formatMoney(addChileVat(summaryBillingPrice) - summaryBillingPrice)}).</>
                                            )}
                                            {manualPlan ? null : <>{' '}El checkout de Mercado Pago muestra el monto final.</>}
                                        </p>
                                    </div>
                                </div>
                            </div>

                            <div className="mt-auto rounded-xl border border-dashed border-(--border) p-4 text-xs leading-relaxed text-(--fg-muted)">
                                {isPaidCurrent ? (
                                    <>
                                        Estás en <strong className="text-(--fg)">{currentPlanName}</strong>{manualPlan ? '' : ` con pago ${currentCycleLabel}`}.
                                        {' '}El historial de órdenes aparece abajo.
                                    </>
                                ) : (
                                    <>
                                        Hoy estás en <strong className="text-(--fg)">{currentPlanName}</strong>.
                                        {' '}{agendaBilling
                                            ? 'Al activar Pro mantienes tu configuración y desbloqueas las funciones completas.'
                                            : 'Al activar Pro mantienes tu configuración y sigues operando sin límites.'}
                                    </>
                                )}
                            </div>
                            </aside>
                        ) : null}
                    </div>
                    </div>
                ) : marketplaceIndividual ? null : (
                    <PanelNotice tone="neutral">No hay planes de pago disponibles en este momento.</PanelNotice>
                )}
                {marketplaceMode && !marketplaceIndividual && !loading ? (
                    <p className="mt-5 text-sm leading-relaxed text-(--fg-muted)">
                        El plan pertenece a este espacio y sus capacidades se comparten con el equipo. Su dueño o administrador gestiona los cobros y cambios.
                    </p>
                ) : null}
            </PanelCard>

            {agendaBilling ? (
                <PanelCard size="lg">
                    <PanelBlockHeader
                        title="¿Tienes un equipo o varias sucursales?"
                        description={AGENDA_PLAN_CATALOG.business.description}
                    />
                    <div className="grid grid-cols-1 gap-5 md:grid-cols-[1fr_auto] md:items-end">
                        <ul className="grid grid-cols-1 gap-3 text-sm text-(--fg-secondary) sm:grid-cols-2">
                            {AGENDA_PLAN_CATALOG.business.features.map((feature) => (
                                <li key={feature} className="flex items-start gap-2">
                                    <IconCheck size={14} className="mt-0.5 shrink-0 text-(--fg-muted)" />
                                    <span>{feature}</span>
                                </li>
                            ))}
                        </ul>
                        <div className="flex flex-col gap-2 sm:flex-row md:flex-col md:min-w-56">
                            {currentPlanId === 'enterprise' ? (
                                <>
                                    <PanelButton className="w-full" variant="secondary" disabled>
                                        <IconCreditCard size={14} />
                                        Plan Negocios activo
                                    </PanelButton>
                                    {renewalCancelledNotice ? (
                                        <p className="text-xs leading-relaxed text-(--fg-muted)">{renewalCancelledNotice}</p>
                                    ) : cancelSubscription ? (
                                        <PanelButton
                                            className="w-full"
                                            variant="danger"
                                            disabled={cancelling || busyPlanId !== null || !canManageBilling}
                                            loading={cancelling}
                                            onClick={() => void handleCancelSubscription()}
                                        >
                                            Cancelar Negocios
                                        </PanelButton>
                                    ) : null}
                                    {businessTeamHref ? (
                                        <a href={businessTeamHref} className="inline-flex min-h-11 items-center justify-center rounded-button bg-(--accent) px-4 text-sm font-semibold text-(--accent-contrast,#fff)">
                                            Armar mi equipo
                                        </a>
                                    ) : null}
                                </>
                            ) : (
                                <>
                                    <p className="text-sm font-semibold text-(--fg)">
                                        ${formatMoney(AGENDA_PRICING.teamsMonthlyNetClp)} + IVA / mes
                                    </p>
                                    <PanelButton
                                        className="w-full"
                                        disabled={busyPlanId !== null || !canManageBilling}
                                        loading={busyPlanId === 'enterprise'}
                                        onClick={() => void startCheckout('enterprise', 'monthly')}
                                    >
                                        <IconCreditCard size={14} />
                                        Contratar Negocios
                                    </PanelButton>
                                    <a href={AGENDA_BUSINESS_WHATSAPP_HREF} target="_blank" rel="noopener noreferrer" className="text-center text-xs font-medium text-(--fg-muted) underline-offset-2 hover:underline">
                                        ¿Pago anual o dudas? Escríbenos
                                    </a>
                                </>
                            )}
                        </div>
                    </div>
                    {currentPlanId === 'pro' || currentPlanId === 'pro_plus' ? (
                        <p className="mt-4 text-xs leading-relaxed text-(--fg-muted)">
                            Si ya tienes Pro, no pagas doble: Negocios se activa hoy, tu cobro de Pro se corta y el primer cobro de Negocios llega
                            cuando termina el período de Pro que ya pagaste.
                        </p>
                    ) : null}
                </PanelCard>
            ) : null}

            {canManageBilling ? (
                <PanelCard size="lg">
                    <PanelBlockHeader
                        title={SUBSCRIPTION_BILLING_HISTORY.title}
                        description={SUBSCRIPTION_BILLING_HISTORY.description}
                        actions={(
                            <PanelButton variant="secondary" size="sm" onClick={() => setBillingModalOpen(true)}>
                                {ACCOUNT_SUBSCRIPTION_BILLING_BUTTON}
                            </PanelButton>
                        )}
                    />

                    {isCompanyOperator && !companyBillingComplete && !loading ? (
                        <PanelNotice tone="warning" className="mb-4">
                            Operas como empresa: completa tus datos de facturación para boletas o facturas de tu suscripción.
                        </PanelNotice>
                    ) : null}

                    {loading ? null : orders.length === 0 ? (
                        <PanelNotice tone="neutral">Aún no tienes órdenes de suscripción.</PanelNotice>
                    ) : (
                        <div className="space-y-3">
                            {orders.map((order) => (
                                <article
                                    key={order.id}
                                    className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-(--border) bg-(--bg-subtle) p-4"
                                >
                                    <div>
                                        <p className="font-medium text-(--fg)">{order.title}</p>
                                        <p className="mt-1 text-xs text-(--fg-secondary)">
                                            {order.currency === 'USD' ? 'US$' : '$'}{formatMoney(order.amount, order.currency)}
                                            {order.currency === 'CLP' && order.metadata?.vatIncluded === true ? ' (IVA incluido)' : ' · Total cobrado'}
                                            {' · '}{new Date(order.createdAt).toLocaleString('es-CL')}
                                        </p>
                                    </div>
                                    <PanelStatusBadge label={subscriptionLabel(order.status)} tone={subscriptionTone(order.status)} />
                                </article>
                            ))}
                        </div>
                    )}
                </PanelCard>
            ) : null}

            <AccountSubscriptionBillingModal
                open={billingModalOpen && canManageBilling}
                onClose={() => setBillingModalOpen(false)}
                onSaved={() => void loadCompanyBillingContext()}
            />
        </div>
    );
}
