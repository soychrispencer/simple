'use client';

import { useEffect, useState } from 'react';
import {
    IconAlertCircle,
    IconBrandTelegram,
    IconCheck,
    IconCreditCard,
    IconDownload,
    IconExternalLink,
    IconLinkOff,
    IconShieldCheck,
    IconSparkles,
    IconWallet,
} from '@tabler/icons-react';
import {
    fansFetch,
    formatApproximateCurrency,
    formatBytes,
    formatFansMoney,
    type FansAnalyticsSummary,
    type FansCurrencyCode,
    type FansPlatformBillingConfig,
    type FansSaasPlanId,
    type FansUsdcNetworkConfig,
    type FansUsdcNetworkId,
} from '@/lib/fans-api';
import type { CheckoutTarget } from '@/components/checkout-sheet';
import { ManualPaymentMethodsCard, PendingManualPaymentsCard } from '@/components/studio-manual-payments';
import { PAYMENT_METHOD_FEES } from '@/lib/payment-method-fees';
import { PaymentFeeBadge } from '@/components/payment-fee-badge';

type Props = {
    profile: any;
    wallet: {
        grossTotal: number;
        simpleFeesTotal: number;
        competitorFeeSaved?: number;
        mercadoPagoTotal: number;
        usdcTotal: number;
        directEntriesCount: number;
        entries: Array<{
            id: string;
            entryType: string;
            recipientRole: string;
            grossAmount: number;
            gatewayFeeAmount: number;
            simpleFeeAmount: number;
            netAmount: number;
            currency: string;
            paymentLane: string;
            paymentMethod: string;
            referenceId?: string | null;
            status: string;
            metadataJson?: Record<string, unknown>;
            createdAt: string;
        }>;
    } | null;
    analytics?: FansAnalyticsSummary | null;
    plans: any[];
    packs: any[];
    featuredBoosts?: Array<{ id: string; name: string; days: number; priceUsd: number; description: string }>;
    studioCoverage?: {
        active: boolean;
        maxProfiles: number;
        extraProfileSlots: number;
        profilesCount: number;
        sharedStorageUsedBytes: number;
        sharedStorageQuotaBytes: number;
    } | null;
    studioExtraProfileAddon?: {
        id: string;
        name: string;
        priceUsd: number;
        extraProfiles: number;
        description: string;
    } | null;
    platformBilling?: FansPlatformBillingConfig | null;
    usdcNetworks?: FansUsdcNetworkConfig[];
    section?: 'wallet' | 'plan' | 'all';
    displayCurrency?: FansCurrencyCode;
    onGoToProfiles?: () => void;
    onRefresh: () => void;
    onNotice: (msg: string) => void;
    onOpenCheckout: (target: CheckoutTarget) => void;
};

const ENTRY_TYPE_ES: Record<string, string> = {
    subscription: 'Suscripción',
    ppv_post: 'Publicación de pago',
    ppv_dm: 'Archivo en mensaje',
    collection: 'Colección / Pack',
    tip: 'Aporte directo',
    tip_menu: 'Opción de aporte',
    custom_request: 'Pedido personalizado',
    saas_plan: 'Plan SimpleFans',
    capacity_pack: 'Ampliación de capacidad',
    featured_boost: 'Destacado en Explorar',
};

const PAYMENT_METHOD_ES: Record<string, string> = {
    mercadopago: 'Mercado Pago',
    usdc_direct: 'Dólar Digital (USDC)',
    bank_transfer: 'Transferencia bancaria',
    payment_link: 'Link de pago',
};

export function StudioWalletPricing({
    profile,
    wallet,
    analytics,
    plans,
    packs,
    featuredBoosts = [],
    studioCoverage = null,
    studioExtraProfileAddon = null,
    platformBilling,
    usdcNetworks = [],
    section = 'all',
    displayCurrency,
    onGoToProfiles,
    onRefresh,
    onNotice,
    onOpenCheckout,
}: Props) {
    const [usdcAddress, setUsdcAddress] = useState<string>(profile?.usdcWalletAddress ?? '');
    const [usdcNetwork, setUsdcNetwork] = useState<FansUsdcNetworkId>(profile?.usdcNetwork ?? 'base');
    const [savingUsdc, setSavingUsdc] = useState(false);
    const [disconnectingMp, setDisconnectingMp] = useState(false);
    const [simMonthlyUsd, setSimMonthlyUsd] = useState(1000);
    const [editingMp, setEditingMp] = useState(false);
    const [editingUsdc, setEditingUsdc] = useState(false);
    const [ledgerFilter, setLedgerFilter] = useState<'all' | 'mercadopago' | 'usdc_direct'>('all');
    const [ledgerSearch, setLedgerSearch] = useState('');

    useEffect(() => {
        setUsdcAddress(profile?.usdcWalletAddress ?? '');
        setUsdcNetwork(profile?.usdcNetwork ?? 'base');
    }, [profile?.id, profile?.usdcWalletAddress, profile?.usdcNetwork]);

    if (!profile) return null;
    const cur = (profile.currency || 'USD') as FansCurrencyCode;
    const fmt = (amt: number) => formatApproximateCurrency(amt, cur, displayCurrency ?? cur);
    const isAdultLane = profile.contentLane === 'adult_verified';
    const currentPlan = plans.find((p) => p.id === profile.saasPlan) ?? plans[0];
    const canEditPayouts = !profile.studioRole || profile.studioRole === 'owner';

    const competitorCut = Math.round(simMonthlyUsd * 0.20);
    const simpleFee = currentPlan?.priceMonthlyUsd ?? 0;
    const estimatedSavings = Math.max(0, competitorCut - simpleFee);

    const mpConnectHref = `/api/integrations/mercadopago/connect?vertical=fans&profileId=${encodeURIComponent(profile.id)}&returnTo=${encodeURIComponent('/studio?tab=payouts')}`;

    async function handleDisconnectMp() {
        setDisconnectingMp(true);
        const res = await fansFetch('/api/integrations/mercadopago/disconnect', {
            method: 'POST',
            body: JSON.stringify({ vertical: 'fans', profileId: profile.id }),
        });
        setDisconnectingMp(false);
        if (res.ok) {
            onNotice('Mercado Pago desconectado de este perfil.');
            onRefresh();
        } else {
            onNotice(res.error || 'No pudimos desconectar Mercado Pago.');
        }
    }

    async function handleSaveUsdc(clearWallet = false) {
        setSavingUsdc(true);
        const res = await fansFetch(`/api/fans/studio/profiles/${profile.id}/payments/usdc`, {
            method: 'PATCH',
            body: JSON.stringify({
                usdcWalletAddress: clearWallet ? '' : usdcAddress.trim(),
                usdcNetwork,
            }),
        });
        setSavingUsdc(false);
        if (res.ok) {
            if (clearWallet) setUsdcAddress('');
            onNotice((res as any).message || 'Billetera USDC actualizada.');
            onRefresh();
        } else {
            onNotice(res.error || 'No se pudo guardar la billetera USDC.');
        }
    }

    const billingState = profile.billingState;
    const isTrialOrActiveOnPlan = (planId: string) =>
        profile.saasPlan === planId
        && billingState?.effectiveStatus !== 'paused'
        && billingState?.effectiveStatus !== 'grace'
        && billingState?.effectiveStatus !== 'suspended';

    const showWallet = section === 'wallet' || section === 'all';
    const showPlan = section === 'plan' || section === 'all';

    function handleSelectPlan(plan: any) {
        if (isTrialOrActiveOnPlan(plan.id) && billingState?.effectiveStatus === 'active') return;
        onOpenCheckout({
            kind: 'saas_plan',
            profileId: profile.id,
            planId: plan.id,
            planName: plan.name,
            amountUsd: plan.priceMonthlyUsd,
            paymentOptions: platformBilling?.platformPaymentOptions ?? [],
            returnPath: '/cuenta?tab=plan',
        });
    }

    function handleSelectPack(pack: any) {
        onOpenCheckout({
            kind: 'capacity_pack',
            profileId: profile.id,
            packId: pack.id,
            packName: pack.name,
            amountUsd: pack.priceUsd,
            paymentOptions: platformBilling?.platformPaymentOptions ?? [],
            returnPath: '/cuenta?tab=plan',
        });
    }

    return (
        <div className="space-y-6">
            {showWallet ? (
            <>
            {/* Non-custodial model banner */}
            <div
                className="rounded-(--radius-card) border p-4 flex flex-wrap items-center justify-between gap-3"
                style={{ borderColor: 'var(--border)', background: 'var(--accent-soft)' }}
            >
                <div className="flex items-start gap-3">
                    <IconShieldCheck size={22} style={{ color: 'var(--accent-ink)' }} className="shrink-0 mt-0.5" />
                    <div>
                        <h3 className="text-sm font-bold">Tus ventas van directo a tus cuentas · 0% comisión siempre</h3>
                        <p className="text-xs mt-0.5" style={{ color: 'var(--fg-muted)' }}>
                            Cada pago de tus fans entra directo a tu <strong>Mercado Pago</strong>, tu <strong>cuenta bancaria</strong>,
                            tu <strong>link de pago</strong> o tu billetera de <strong>Dólar Digital (USDC)</strong>. SimpleFans nunca retiene tu dinero y cobra solo tu plan de software por separado.
                        </p>
                    </div>
                </div>
            </div>

            {/* Direct revenue summary */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                <div className="rounded-2xl border p-3.5" style={{ borderColor: 'var(--border)', background: 'var(--surface)' }}>
                    <div className="text-[11px] font-medium" style={{ color: 'var(--fg-muted)' }}>Ventas directas confirmadas</div>
                    <div className="mt-1 text-lg font-bold" style={{ color: 'var(--fg)' }}>
                        {fmt(wallet?.grossTotal ?? 0)}
                    </div>
                    <div className="text-[10px]" style={{ color: 'var(--fg-muted)' }}>
                        {wallet?.directEntriesCount ?? 0} cobro(s) directos
                    </div>
                </div>

                <div className="rounded-2xl border p-3.5" style={{ borderColor: 'var(--border)', background: 'var(--surface)' }}>
                    <div className="text-[11px] font-medium" style={{ color: 'var(--fg-muted)' }}>Vía Mercado Pago</div>
                    <div className="mt-1 text-lg font-bold" style={{ color: 'var(--accent-ink)' }}>
                        {fmt(wallet?.mercadoPagoTotal ?? 0)}
                    </div>
                    <div className="text-[10px]" style={{ color: 'var(--fg-muted)' }}>Liquidado directo en tu cuenta MP</div>
                </div>

                <div className="rounded-2xl border p-3.5" style={{ borderColor: 'var(--border)', background: 'var(--surface)' }}>
                    <div className="text-[11px] font-medium" style={{ color: 'var(--fg-muted)' }}>Vía Dólar Digital (USDC)</div>
                    <div className="mt-1 text-lg font-bold text-emerald-600 dark:text-emerald-400">
                        {fmt(wallet?.usdcTotal ?? 0)}
                    </div>
                    <div className="text-[10px]" style={{ color: 'var(--fg-muted)' }}>Recibido directo en tu billetera</div>
                </div>

                <div className="rounded-2xl border p-3.5" style={{ borderColor: 'var(--border)', background: 'var(--surface)' }}>
                    <div className="text-[11px] font-medium" style={{ color: 'var(--fg-muted)' }}>Ahorro real vs 20%</div>
                    <div className="mt-1 text-lg font-bold text-emerald-600 dark:text-emerald-400">
                        +{fmt(wallet?.competitorFeeSaved ?? Math.round((wallet?.grossTotal ?? 0) * 0.2))}
                    </div>
                    <div className="text-[10px]" style={{ color: 'var(--fg-muted)' }}>Conservado por 0% comisión</div>
                </div>
            </div>

            <PendingManualPaymentsCard
                profileId={profile.id}
                displayCurrency={displayCurrency}
                onRefresh={onRefresh}
                onNotice={onNotice}
            />

            {/* Direct payout connections */}
            {!canEditPayouts ? (
                <div className="rounded-(--radius-card) border p-4 text-xs" style={{ borderColor: 'var(--border)', background: 'var(--surface)', color: 'var(--fg-muted)' }}>
                    <strong>Cuentas de cobro protegidas:</strong> puedes revisar ingresos, analítica y repartos, pero solo el <strong>Titular</strong> puede conectar o desconectar Mercado Pago y billeteras USDC.
                </div>
            ) : (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                {/* Mercado Pago OAuth Card */}
                <div className="rounded-(--radius-card) border p-5 flex flex-col justify-between gap-4" style={{ borderColor: 'var(--border)', background: 'var(--surface)' }}>
                    <div className="space-y-2">
                        <div className="flex items-center justify-between gap-2">
                            <h3 className="text-sm font-bold flex items-center gap-2">
                                <IconCreditCard size={18} style={{ color: 'var(--accent-ink)' }} />
                                Mercado Pago directo
                            </h3>
                            {profile.mpConnected ? (
                                <span className="rounded-full bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 px-2.5 py-0.5 text-[11px] font-bold">
                                    Conectado ✓
                                </span>
                            ) : (
                                <span className="rounded-full bg-amber-500/15 text-amber-600 dark:text-amber-400 px-2.5 py-0.5 text-[11px] font-bold">
                                    Sin conectar
                                </span>
                            )}
                        </div>
                        <p className="text-xs leading-relaxed" style={{ color: 'var(--fg-muted)' }}>
                            Vincula tu propia cuenta de Mercado Pago para recibir suscripciones, aportes y compras de contenido general directamente.
                        </p>
                        <PaymentFeeBadge fee={PAYMENT_METHOD_FEES.mercadopago} />

                        {isAdultLane && (
                            <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-700 dark:text-amber-300 flex items-start gap-2">
                                <IconAlertCircle size={16} className="shrink-0 mt-0.5" />
                                <span>Mercado Pago no admite contenido +18. Para este perfil usa transferencia, link de pago o Dólar Digital (USDC).</span>
                            </div>
                        )}

                        {profile.mpConnected ? (
                            <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border px-3 py-2.5 text-xs" style={{ borderColor: 'var(--border)', background: 'var(--bg)' }}>
                                <div className="min-w-0 truncate">
                                    <span style={{ color: 'var(--fg-muted)' }}>ID cuenta:</span>{' '}
                                    <strong className="font-mono">{profile.mpUserId || 'Conectada'}</strong>
                                </div>
                                <button
                                    type="button"
                                    onClick={() => setEditingMp((v) => !v)}
                                    className="h-7 rounded-lg border px-2.5 text-[11px] font-bold shrink-0"
                                    style={{ borderColor: 'var(--border)', background: 'var(--surface)' }}
                                >
                                    {editingMp ? 'Ocultar' : 'Administrar'}
                                </button>
                            </div>
                        ) : null}
                    </div>

                    {(!profile.mpConnected || editingMp) ? (
                    <div className="flex flex-wrap gap-2">
                        {profile.mpConnected ? (
                            <button
                                type="button"
                                disabled={disconnectingMp}
                                onClick={handleDisconnectMp}
                                className="h-9 rounded-(--radius-button) border px-3.5 text-xs font-semibold inline-flex items-center gap-1.5 transition hover:opacity-80 disabled:opacity-50"
                                style={{ borderColor: 'var(--border)', color: 'var(--fg)' }}
                            >
                                <IconLinkOff size={14} />
                                {disconnectingMp ? 'Desconectando...' : 'Desconectar cuenta'}
                            </button>
                        ) : (
                            <a
                                href={isAdultLane ? undefined : mpConnectHref}
                                aria-disabled={isAdultLane}
                                onClick={(e) => {
                                    if (isAdultLane) {
                                        e.preventDefault();
                                        onNotice('Mercado Pago solo está disponible para contenido general.');
                                    }
                                }}
                                className={`h-9 rounded-(--radius-button) px-4 text-xs font-semibold inline-flex items-center gap-2 transition ${
                                    isAdultLane ? 'opacity-50 cursor-not-allowed' : 'hover:opacity-95'
                                }`}
                                style={{ background: 'var(--accent)', color: 'var(--accent-contrast)' }}
                            >
                                Conectar Mercado Pago
                                <IconExternalLink size={14} />
                            </a>
                        )}
                    </div>
                    ) : null}
                </div>

                {/* Direct USDC Wallet Card */}
                <div className="rounded-(--radius-card) border p-5 flex flex-col justify-between gap-3" style={{ borderColor: 'var(--border)', background: 'var(--surface)' }}>
                    <div className="space-y-2">
                        <div className="flex items-center justify-between gap-2">
                            <h3 className="text-sm font-bold flex items-center gap-2">
                                <IconWallet size={18} className="text-emerald-600 dark:text-emerald-400" />
                                Billetera Dólar Digital (USDC)
                            </h3>
                            {profile.usdcConnected ? (
                                <span className="rounded-full bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 px-2.5 py-0.5 text-[11px] font-bold">
                                    Activa ✓
                                </span>
                            ) : (
                                <span className="rounded-full bg-amber-500/15 text-amber-600 dark:text-amber-400 px-2.5 py-0.5 text-[11px] font-bold">
                                    Configura tu red
                                </span>
                            )}
                        </div>
                        <p className="text-xs leading-relaxed" style={{ color: 'var(--fg-muted)' }}>
                            Recibe pagos internacionales y para contenido +18 directo en dólares digitales verificados automáticamente en blockchain.
                        </p>
                        <PaymentFeeBadge fee={PAYMENT_METHOD_FEES.usdc_direct} />

                        {profile.usdcConnected && !editingUsdc ? (
                            <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border px-3 py-2.5 text-xs" style={{ borderColor: 'var(--border)', background: 'var(--bg)' }}>
                                <div className="min-w-0 truncate">
                                    <span className="uppercase font-bold mr-1.5" style={{ color: 'var(--accent-ink)' }}>{usdcNetwork}</span>
                                    <span className="font-mono">
                                        {usdcAddress.length > 16 ? `${usdcAddress.slice(0, 8)}…${usdcAddress.slice(-6)}` : usdcAddress}
                                    </span>
                                </div>
                                <button
                                    type="button"
                                    onClick={() => setEditingUsdc(true)}
                                    className="h-7 rounded-lg border px-2.5 text-[11px] font-bold shrink-0"
                                    style={{ borderColor: 'var(--border)', background: 'var(--surface)' }}
                                >
                                    Editar billetera
                                </button>
                            </div>
                        ) : null}
                    </div>

                    {(!profile.usdcConnected || editingUsdc) ? (
                    <div className="space-y-2.5">
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                            <select
                                value={usdcNetwork}
                                onChange={(e) => setUsdcNetwork(e.target.value as FansUsdcNetworkId)}
                                className="h-9 rounded-(--radius-button) border px-3 text-xs font-medium"
                                style={{ borderColor: 'var(--border)', background: 'var(--bg)', color: 'var(--fg)' }}
                            >
                                {(usdcNetworks.length > 0
                                    ? usdcNetworks
                                    : [
                                        { id: 'base', label: 'Base (Recomendada)' },
                                        { id: 'polygon', label: 'Polygon' },
                                        { id: 'arbitrum', label: 'Arbitrum' },
                                        { id: 'optimism', label: 'Optimism' },
                                        { id: 'solana', label: 'Solana' },
                                    ]
                                ).map((net) => (
                                    <option key={net.id} value={net.id}>{net.label}</option>
                                ))}
                            </select>
                            <input
                                type="text"
                                value={usdcAddress}
                                onChange={(e) => setUsdcAddress(e.target.value)}
                                placeholder={usdcNetwork === 'solana' ? 'Dirección Solana...' : '0x... dirección de tu billetera'}
                                className="sm:col-span-2 h-9 rounded-(--radius-button) border px-3 font-mono text-xs"
                                style={{ borderColor: 'var(--border)', background: 'var(--bg)', color: 'var(--fg)' }}
                            />
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                            <button
                                type="button"
                                disabled={savingUsdc}
                                onClick={() => {
                                    void handleSaveUsdc(false);
                                    setEditingUsdc(false);
                                }}
                                className="h-9 rounded-(--radius-button) px-4 text-xs font-semibold transition hover:opacity-95 disabled:opacity-50"
                                style={{ background: 'var(--accent)', color: 'var(--accent-contrast)' }}
                            >
                                {savingUsdc ? 'Guardando...' : 'Guardar billetera USDC'}
                            </button>
                            {profile.usdcConnected ? (
                                <>
                                    <button
                                        type="button"
                                        disabled={savingUsdc}
                                        onClick={() => handleSaveUsdc(true)}
                                        className="h-9 rounded-(--radius-button) border px-3 text-xs font-semibold text-rose-500 transition hover:opacity-80"
                                        style={{ borderColor: 'var(--border)' }}
                                    >
                                        Quitar billetera
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => setEditingUsdc(false)}
                                        className="h-9 rounded-(--radius-button) border px-3 text-xs font-semibold transition hover:opacity-80"
                                        style={{ borderColor: 'var(--border)', color: 'var(--fg-muted)' }}
                                    >
                                        Cancelar
                                    </button>
                                </>
                            ) : null}
                        </div>
                    </div>
                    ) : null}
                </div>

                <ManualPaymentMethodsCard profile={profile} onRefresh={onRefresh} onNotice={onNotice} />
            </div>
            )}

            </>
            ) : null}

            {/* SimpleFans Software Plans + Capacity Packs */}
            {showPlan ? (
            <>
            <div className="rounded-(--radius-card) border p-5 space-y-4" style={{ borderColor: 'var(--border)', background: 'var(--surface)' }}>
                <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                        <h3 className="text-base font-bold">Planes SimpleFans · 14 días de prueba sin pago adelantado</h3>
                        <p className="text-xs" style={{ color: 'var(--fg-muted)' }}>
                            Tus ventas tienen 0% comisión siempre. Elige tu plan según cupo de perfiles, espacio y herramientas de crecimiento.
                        </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                        {profile.saasPlan === 'studio' && studioCoverage && onGoToProfiles ? (
                            <button
                                type="button"
                                onClick={onGoToProfiles}
                                className="rounded-full border px-3 py-1 text-xs font-bold hover:opacity-85"
                                style={{ borderColor: 'var(--border)', background: 'var(--bg)' }}
                            >
                                Perfiles: {studioCoverage.profilesCount} / {studioCoverage.maxProfiles} →
                            </button>
                        ) : null}
                        <span
                            className="rounded-full px-3 py-1 text-xs font-bold"
                            style={{ background: 'var(--accent-subtle)', color: 'var(--accent-ink)' }}
                        >
                            {billingState?.effectiveStatus === 'trialing'
                                ? `Prueba gratis · ${billingState.daysRemaining ?? 14}d restantes`
                                : billingState?.effectiveStatus === 'pending_verification'
                                    ? 'Prueba 14d lista tras KYC'
                                    : billingState?.effectiveStatus === 'grace'
                                        ? `Gracia · ${billingState.daysRemaining ?? 0}d`
                                        : billingState?.effectiveStatus === 'paused'
                                            ? 'Pausado · Renueva tu plan'
                                            : `Plan activo: ${currentPlan?.name}`}
                        </span>
                    </div>
                </div>

                {billingState?.effectiveStatus === 'trialing' ? (
                    <div className="rounded-2xl border px-3.5 py-2.5 text-xs" style={{ borderColor: 'rgba(14,165,233,0.35)', background: 'rgba(14,165,233,0.08)' }}>
                        Tu período de prueba de <strong>14 días gratis</strong> está activo ({billingState.daysRemaining ?? 0} días restantes). Si pagas en USDC, la renovación mensual se realiza manualmente con 5 días de gracia; si no renuevas, tus fans conservan acceso a lo que ya compraron.
                    </div>
                ) : null}
                {billingState?.effectiveStatus === 'grace' || billingState?.effectiveStatus === 'paused' ? (
                    <div className="rounded-2xl border px-3.5 py-2.5 text-xs" style={{ borderColor: 'rgba(245,158,11,0.45)', background: 'rgba(245,158,11,0.1)' }}>
                        {billingState.effectiveStatus === 'grace'
                            ? `Tu ciclo venció y estás en período de gracia (${billingState.daysRemaining ?? 0} días restantes). Elige o renueva un plan por Mercado Pago o USDC para evitar la pausa comercial.`
                            : 'Tu perfil está pausado: nuevas ventas, publicaciones y visibilidad en Explorar están suspendidas hasta activar un plan. Tus fans mantienen acceso a contenido previamente adquirido.'}
                    </div>
                ) : null}

                {/* Quick transparent calculator */}
                <div className="rounded-2xl border p-3.5 text-xs space-y-2" style={{ borderColor: 'var(--border)', background: 'var(--bg)' }}>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-semibold">¿Cuánto vendes al mes? (US$ {simMonthlyUsd.toLocaleString('en-US')})</span>
                        <span className="font-bold text-emerald-600 dark:text-emerald-400">
                            Ahorro vs plataformas de 20%: US$ {estimatedSavings.toLocaleString('en-US')} / mes
                        </span>
                    </div>
                    <input
                        type="range"
                        min={500}
                        max={20000}
                        step={500}
                        value={simMonthlyUsd}
                        onChange={(e) => setSimMonthlyUsd(Number(e.target.value))}
                        className="w-full accent-sky-600 dark:accent-sky-400"
                    />
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                    {plans.map((p) => {
                        const isActivePlan = profile.saasPlan === p.id && billingState?.effectiveStatus === 'active';
                        const isTrialCurrent = profile.saasPlan === p.id && billingState?.effectiveStatus === 'trialing';
                        return (
                            <div
                                key={p.id}
                                className="rounded-2xl border p-4 flex flex-col justify-between gap-3"
                                style={{
                                    borderColor: isActivePlan || isTrialCurrent ? 'var(--accent)' : 'var(--border)',
                                    background: isActivePlan || isTrialCurrent ? 'var(--accent-soft)' : 'var(--bg)',
                                }}
                            >
                                <div>
                                    <div className="flex items-center justify-between">
                                        <span className="font-bold text-sm">{p.name}</span>
                                        {p.popular ? (
                                            <span className="rounded-full px-2 py-0.5 text-[10px] font-bold" style={{ background: 'var(--accent-subtle)', color: 'var(--accent-ink)' }}>
                                                Popular
                                            </span>
                                        ) : null}
                                    </div>
                                    <div className="mt-1 text-xl font-bold">
                                        US${p.priceMonthlyUsd}
                                        <span className="text-xs font-normal" style={{ color: 'var(--fg-muted)' }}>/mes</span>
                                    </div>
                                    <p className="mt-1.5 text-[11px] leading-snug" style={{ color: 'var(--fg-muted)' }}>
                                        {p.description}
                                    </p>
                                    <ul className="mt-3 space-y-1">
                                        {p.features.map((f: string) => (
                                            <li key={f} className="flex items-start gap-1.5 text-[11px]">
                                                <IconCheck size={13} className="shrink-0 mt-0.5 text-emerald-500" />
                                                <span>{f}</span>
                                            </li>
                                        ))}
                                    </ul>
                                </div>
                                <button
                                    type="button"
                                    disabled={isActivePlan}
                                    onClick={() => handleSelectPlan(p)}
                                    className="h-9 w-full rounded-xl text-xs font-bold transition disabled:opacity-50"
                                    style={{
                                        background: isActivePlan ? 'var(--surface)' : 'var(--accent)',
                                        color: isActivePlan ? 'var(--fg-muted)' : 'var(--accent-contrast)',
                                    }}
                                >
                                    {isActivePlan
                                        ? 'Plan activo'
                                        : isTrialCurrent
                                            ? `Activar ${p.name} (US$${p.priceMonthlyUsd})`
                                            : `Elegir ${p.name}`}
                                </button>
                            </div>
                        );
                    })}
                </div>

                {/* Progressive Storage Capacity Meter + Studio Shared Pool */}
                {(() => {
                    const isStudioShared = Boolean(profile.saasPlan === 'studio' && studioCoverage);
                    const used = isStudioShared ? Number(studioCoverage!.sharedStorageUsedBytes ?? 0) : Number(profile.vaultUsedBytes ?? 0);
                    const quota = Math.max(1, isStudioShared ? Number(studioCoverage!.sharedStorageQuotaBytes ?? 1) : Number(profile.storageQuotaBytes ?? 1));
                    const pct = Math.min(100, Math.round((used / quota) * 100));
                    return (
                        <div className="rounded-2xl border p-3.5 space-y-2.5" style={{ borderColor: 'var(--border)', background: 'var(--bg)' }}>
                            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                                <span className="font-bold">
                                    {isStudioShared ? 'Pool compartido Estudio / Agencia' : 'Espacio incluido en tu galería'}
                                </span>
                                <span className="font-semibold" style={{ color: pct >= 90 ? '#F59E0B' : 'var(--fg-muted)' }}>
                                    {formatBytes(used)} / {formatBytes(quota)} ({pct}%)
                                </span>
                            </div>
                            <div className="h-2 rounded-full overflow-hidden bg-black/10 dark:bg-white/10">
                                <div
                                    className="h-full rounded-full transition-all"
                                    style={{
                                        width: `${pct}%`,
                                        background: pct >= 100 ? '#F43F5E' : pct >= 80 ? '#F59E0B' : 'var(--accent)',
                                    }}
                                />
                            </div>
                            <p className="text-[11px]" style={{ color: 'var(--fg-muted)' }}>
                                {pct >= 100
                                    ? 'Alcanzaste el límite de tu plan (margen de gracia activo). Tus fans mantienen acceso completo a todo el contenido que ya compraron.'
                                    : isStudioShared
                                        ? `Compartido entre ${studioCoverage!.profilesCount} / ${studioCoverage!.maxProfiles} perfiles activos de tu Estudio.`
                                        : 'Las fotografías se optimizan automáticamente al subir. Tu plan incluye capacidad generosa sin cobros sorpresa.'}
                            </p>
                            {isStudioShared && studioExtraProfileAddon ? (
                                <div className="pt-1 border-t flex flex-wrap items-center justify-between gap-2" style={{ borderColor: 'var(--border)' }}>
                                    <div className="text-[11px]">
                                        <strong>{studioExtraProfileAddon.name}</strong>
                                        <span className="block" style={{ color: 'var(--fg-muted)' }}>{studioExtraProfileAddon.description}</span>
                                    </div>
                                    <button
                                        type="button"
                                        onClick={() => onOpenCheckout({
                                            kind: 'capacity_pack',
                                            profileId: profile.id,
                                            packId: studioExtraProfileAddon.id,
                                            addonId: studioExtraProfileAddon.id,
                                            packName: studioExtraProfileAddon.name,
                                            amountUsd: studioExtraProfileAddon.priceUsd,
                                            paymentOptions: platformBilling?.platformPaymentOptions ?? [],
                                            returnPath: '/cuenta?tab=plan',
                                        })}
                                        className="h-8 rounded-(--radius-button) px-3 text-[11px] font-semibold shrink-0"
                                        style={{ background: 'var(--accent)', color: 'var(--accent-contrast)' }}
                                    >
                                        + Perfil extra (US${studioExtraProfileAddon.priceUsd}/mes)
                                    </button>
                                </div>
                            ) : null}
                        </div>
                    );
                })()}
            </div>

            {/* Featured Boost in Explorar */}
            {featuredBoosts.length > 0 ? (
                <div className="rounded-(--radius-card) border p-4 space-y-3" style={{ borderColor: 'var(--border)', background: 'var(--surface)' }}>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                            <h4 className="text-sm font-bold flex items-center gap-1.5">
                                <IconSparkles size={16} style={{ color: 'var(--accent-ink)' }} /> Destaca tu perfil en Explorar
                            </h4>
                            <p className="text-xs" style={{ color: 'var(--fg-muted)' }}>
                                Aparece primero en la vitrina principal de Creadores destacados y capta nuevos fans.
                            </p>
                        </div>
                        {profile.featuredUntil && new Date(profile.featuredUntil).getTime() > Date.now() ? (
                            <span className="rounded-full bg-amber-500/15 text-amber-600 dark:text-amber-400 px-3 py-1 text-[11px] font-bold">
                                Destacado hasta {new Date(profile.featuredUntil).toLocaleDateString('es-CL')}
                            </span>
                        ) : null}
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        {featuredBoosts.map((boost) => (
                            <div
                                key={boost.id}
                                className="rounded-2xl border p-3.5 flex items-center justify-between gap-3"
                                style={{ borderColor: 'var(--border)', background: 'var(--bg)' }}
                            >
                                <div>
                                    <div className="font-bold text-xs">{boost.name}</div>
                                    <div className="text-[11px]" style={{ color: 'var(--fg-muted)' }}>{boost.description}</div>
                                </div>
                                <button
                                    type="button"
                                    onClick={() => onOpenCheckout({
                                        kind: 'featured_boost',
                                        profileId: profile.id,
                                        boostId: boost.id,
                                        boostName: boost.name,
                                        amountUsd: boost.priceUsd,
                                        paymentOptions: platformBilling?.platformPaymentOptions ?? [],
                                        returnPath: '/cuenta?tab=plan',
                                    })}
                                    className="h-8 shrink-0 rounded-(--radius-button) px-3 text-xs font-semibold"
                                    style={{ background: 'var(--accent)', color: 'var(--accent-contrast)' }}
                                >
                                    US${boost.priceUsd}
                                </button>
                            </div>
                        ))}
                    </div>
                </div>
            ) : null}
            </>
            ) : null}

            {/* Direct Payments History */}
            {showWallet ? (() => {
                const baseEntries = (wallet?.entries ?? [])
                    .filter((e) => e.entryType !== 'saas_plan' && e.entryType !== 'capacity_pack' && e.entryType !== 'featured_boost');
                const query = ledgerSearch.trim().toLowerCase();
                const filteredEntries = baseEntries
                    .filter((e) => ledgerFilter === 'all' || e.paymentMethod === ledgerFilter)
                    .filter((e) => {
                        if (!query) return true;
                        const label = (ENTRY_TYPE_ES[e.entryType] ?? e.entryType).toLowerCase();
                        const method = (PAYMENT_METHOD_ES[e.paymentMethod] ?? e.paymentMethod).toLowerCase();
                        const ref = (e.referenceId ?? '').toLowerCase();
                        return label.includes(query) || method.includes(query) || ref.includes(query);
                    });

                function handleExportCsv() {
                    const header = 'Fecha,Concepto,Metodo,Referencia,Monto,Moneda,ComisionSimple\n';
                    const rows = filteredEntries.map((e) => {
                        const dt = e.createdAt ? new Date(e.createdAt).toISOString() : '';
                        const concept = (ENTRY_TYPE_ES[e.entryType] ?? e.entryType).replace(/"/g, '""');
                        const method = (PAYMENT_METHOD_ES[e.paymentMethod] ?? e.paymentMethod).replace(/"/g, '""');
                        const ref = (e.referenceId ?? '').replace(/"/g, '""');
                        return `"${dt}","${concept}","${method}","${ref}",${e.grossAmount},"${e.currency}",0`;
                    }).join('\n');
                    const blob = new Blob([`\uFEFF${header}${rows}`], { type: 'text/csv;charset=utf-8;' });
                    const url = URL.createObjectURL(blob);
                    const a = document.createElement('a');
                    a.href = url;
                    a.download = `finanzas-${profile.handle || 'simplefans'}.csv`;
                    a.click();
                    URL.revokeObjectURL(url);
                    onNotice('Historial exportado en CSV.');
                }

                return (
                <div className="rounded-(--radius-card) border p-4 space-y-3" style={{ borderColor: 'var(--border)', background: 'var(--surface)' }}>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                        <h4 className="text-sm font-bold flex items-center gap-2">
                            <IconBrandTelegram size={16} style={{ color: 'var(--accent-ink)' }} />
                            Historial de pagos directos confirmados ({filteredEntries.length})
                        </h4>
                        <div className="flex flex-wrap items-center gap-1.5">
                            {([
                                { id: 'all', label: 'Todos' },
                                { id: 'mercadopago', label: 'Mercado Pago' },
                                { id: 'usdc_direct', label: 'USDC' },
                            ] as const).map((f) => (
                                <button
                                    key={f.id}
                                    type="button"
                                    onClick={() => setLedgerFilter(f.id)}
                                    className="h-7 rounded-full border px-2.5 text-[11px] font-bold transition"
                                    style={{
                                        borderColor: ledgerFilter === f.id ? 'var(--accent)' : 'var(--border)',
                                        background: ledgerFilter === f.id ? 'var(--accent-subtle)' : 'var(--bg)',
                                        color: ledgerFilter === f.id ? 'var(--accent-ink)' : 'var(--fg-muted)',
                                    }}
                                >
                                    {f.label}
                                </button>
                            ))}
                            {filteredEntries.length > 0 ? (
                                <button
                                    type="button"
                                    onClick={handleExportCsv}
                                    className="h-7 rounded-full border px-2.5 text-[11px] font-bold inline-flex items-center gap-1"
                                    style={{ borderColor: 'var(--border)', background: 'var(--bg)' }}
                                >
                                    <IconDownload size={12} /> CSV
                                </button>
                            ) : null}
                        </div>
                    </div>

                    {baseEntries.length > 0 ? (
                        <input
                            type="search"
                            value={ledgerSearch}
                            onChange={(e) => setLedgerSearch(e.target.value)}
                            placeholder="Buscar por concepto, método o referencia..."
                            className="w-full h-8 rounded-(--radius-button) border px-3 text-xs outline-none"
                            style={{ borderColor: 'var(--border)', background: 'var(--bg)' }}
                        />
                    ) : null}

                    {filteredEntries.length === 0 ? (
                        <p className="text-xs py-2" style={{ color: 'var(--fg-muted)' }}>
                            Aún no hay movimientos para este filtro. Conecta tu Mercado Pago o billetera USDC para cobrar directo.
                        </p>
                    ) : (
                        <div className="divide-y" style={{ borderColor: 'var(--border)' }}>
                            {filteredEntries.slice(0, 20).map((entry) => {
                                const when = entry.createdAt
                                    ? new Date(entry.createdAt).toLocaleString('es-CL', {
                                        day: '2-digit',
                                        month: 'short',
                                        hour: '2-digit',
                                        minute: '2-digit',
                                    })
                                    : '';
                                return (
                                    <div key={entry.id} className="py-2.5 flex items-center justify-between gap-3 text-xs">
                                        <div className="min-w-0">
                                            <div className="flex flex-wrap items-center gap-x-2">
                                                <span className="font-bold">{ENTRY_TYPE_ES[entry.entryType] ?? entry.entryType}</span>
                                                {when ? (
                                                    <span className="text-[11px]" style={{ color: 'var(--fg-muted)' }}>
                                                        {when}
                                                    </span>
                                                ) : null}
                                            </div>
                                            <div className="text-[11px] truncate" style={{ color: 'var(--fg-muted)' }}>
                                                {PAYMENT_METHOD_ES[entry.paymentMethod] ?? entry.paymentMethod}
                                                {entry.referenceId ? ` · ${entry.referenceId.slice(0, 18)}${entry.referenceId.length > 18 ? '…' : ''}` : ''}
                                            </div>
                                        </div>
                                        <div className="text-right shrink-0">
                                            <div className="font-bold text-emerald-600 dark:text-emerald-400">
                                                {formatApproximateCurrency(entry.grossAmount, (entry.currency as FansCurrencyCode) || cur, displayCurrency ?? cur)}
                                            </div>
                                            <div className="text-[10px]" style={{ color: 'var(--fg-muted)' }}>
                                                0% comisión
                                            </div>
                                        </div>
                                    </div>
                                );
                            })}
                        </div>
                    )}
                </div>
                );
            })() : null}
        </div>
    );
}
