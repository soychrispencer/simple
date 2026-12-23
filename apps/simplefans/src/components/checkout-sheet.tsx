'use client';

import { useEffect, useMemo, useState } from 'react';
import {
    IconAlertTriangle,
    IconArrowRight,
    IconCheck,
    IconCircleCheck,
    IconClockHour4,
    IconCopy,
    IconExternalLink,
    IconPhotoUp,
    IconShieldCheck,
    IconSparkles,
    IconTag,
    IconWallet,
    IconX,
} from '@tabler/icons-react';
import {
    FANS_PREPAID_OPTIONS,
    type FansBankTransferData,
    type FansManualLocalAmount,
    type FansCreatorSummary,
    type FansCurrencyCode,
    type FansManualPaymentProviderId,
    type FansPaymentOption,
    type FansPaymentProviderId,
    type FansSaasPlanId,
    type FansTipMenuItem,
    type FansUpsellTier,
    type FansUsdcNetworkId,
    convertFansAmount,
    fansFetch,
    formatFansMoney,
    isManualPaymentProviderId,
    quoteFansPrepaid,
    resolveLocalCurrencyForCountry,
} from '@/lib/fans-api';
import { PAYMENT_METHOD_FEES_FOR_FAN, isPaymentMethodFeeId } from '@/lib/payment-method-fees';
import { PaymentFeeBadge } from '@/components/payment-fee-badge';

export type CheckoutTarget =
    | {
        kind: 'subscription';
        creator: FansCreatorSummary;
        tierId: string;
        tierName: string;
        amount: number;
        currency: FansCurrencyCode;
        promoCode?: string;
        upgradeFromPostId?: string;
        returnPath?: string;
    }
    | {
        kind: 'ppv_post';
        creator: FansCreatorSummary;
        postId: string;
        amount: number;
        currency: FansCurrencyCode;
        promoCode?: string;
        title?: string;
        returnPath?: string;
    }
    | {
        kind: 'collection';
        creator: FansCreatorSummary;
        collectionId: string;
        title: string;
        itemsCount: number;
        amount: number;
        currency: FansCurrencyCode;
        promoCode?: string;
        returnPath?: string;
    }
    | {
        kind: 'tip';
        creator: FansCreatorSummary;
        amount?: number;
        currency?: FansCurrencyCode;
        tipMenuItemId?: string;
        postId?: string;
        conversationId?: string;
        liveRoomId?: string;
        tipMenu?: FansTipMenuItem[];
        title?: string;
        returnPath?: string;
    }
    | {
        kind: 'ppv_dm';
        creator: FansCreatorSummary;
        conversationId: string;
        messageId: string;
        amount: number;
        currency: FansCurrencyCode;
        returnPath?: string;
    }
    | {
        kind: 'custom_request';
        creator: FansCreatorSummary;
        prompt: string;
        offeredAmount: number;
        currency?: FansCurrencyCode;
        returnPath?: string;
    }
    | {
        kind: 'saas_plan';
        profileId: string;
        planId: FansSaasPlanId;
        planName: string;
        amountUsd: number;
        paymentOptions: FansPaymentOption[];
        returnPath?: string;
    }
    | {
        kind: 'capacity_pack';
        profileId: string;
        packId: string;
        packName: string;
        amountUsd: number;
        addonId?: string;
        paymentOptions: FansPaymentOption[];
        returnPath?: string;
    }
    | {
        kind: 'featured_boost';
        profileId: string;
        boostId: string;
        boostName: string;
        amountUsd: number;
        paymentOptions: FansPaymentOption[];
        returnPath?: string;
    };

type UsdcOrderState = {
    orderId: string;
    amount: number;
    currency: FansCurrencyCode;
    amountUsd: number;
    network: FansUsdcNetworkId;
    networkLabel: string;
    walletAddress: string;
    tokenContract: string;
    explorerTxPrefix: string;
};

type ManualOrderState = {
    orderId: string;
    provider: FansManualPaymentProviderId;
    providerLabel: string;
    reference: string;
    amount: number;
    currency: FansCurrencyCode;
    local: FansManualLocalAmount | null;
    bankTransferData: FansBankTransferData | null;
    paymentLinkUrl: string | null;
};

const PROOF_MAX_BYTES = 8 * 1024 * 1024;

type Props = {
    target: CheckoutTarget | null;
    paymentOptions?: FansPaymentOption[];
    displayCurrency?: FansCurrencyCode;
    onClose: () => void;
    onSuccess: (message: string, upsellTier?: FansUpsellTier | null) => void;
};

const EVM_CHAIN_IDS: Partial<Record<FansUsdcNetworkId, number>> = {
    base: 8453,
    polygon: 137,
    arbitrum: 42161,
    optimism: 10,
};

function deriveFallbackCreatorOptions(creator: FansCreatorSummary): FansPaymentOption[] {
    if (creator.paymentOptions && creator.paymentOptions.length > 0) {
        return creator.paymentOptions;
    }
    const isAdult = creator.contentLane === 'adult_verified';
    return [
        {
            id: 'mercadopago',
            label: 'Mercado Pago',
            description: 'Tarjeta, débito o saldo Mercado Pago directo al creador.',
            available: Boolean(creator.mpConnected) && !isAdult,
            unavailableReason: isAdult
                ? 'Mercado Pago no admite contenido +18.'
                : !creator.mpConnected
                    ? 'El creador aún no conectó su cuenta de Mercado Pago.'
                    : undefined,
        },
        {
            id: 'usdc_direct',
            label: 'Dólar Digital (USDC)',
            description: 'Transferencia directa sin fronteras.',
            available: Boolean(creator.usdcConnected && creator.usdcWalletAddress),
            network: creator.usdcNetwork ?? 'base',
            walletAddress: creator.usdcWalletAddress ?? undefined,
            unavailableReason: !creator.usdcConnected
                ? 'El creador aún no configuró su billetera USDC.'
                : undefined,
        },
    ];
}

export function CheckoutBottomSheet({ target, paymentOptions, onClose, onSuccess }: Props) {
    const [selectedMethod, setSelectedMethod] = useState<FansPaymentProviderId>('mercadopago');
    const [aiAck, setAiAck] = useState(false);
    const [tipAmount, setTipAmount] = useState<number>(10);
    const [selectedMenuId, setSelectedMenuId] = useState<string | null>(null);
    const [tipNote, setTipNote] = useState('');
    const [promoInput, setPromoInput] = useState('');
    const [appliedPromo, setAppliedPromo] = useState<{ code: string; discountPct: number } | null>(null);
    const [promoMsg, setPromoMsg] = useState<string | null>(null);
    const [submitting, setSubmitting] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [redirectUrl, setRedirectUrl] = useState<string | null>(null);
    const [usdcOrder, setUsdcOrder] = useState<UsdcOrderState | null>(null);
    const [txHash, setTxHash] = useState('');
    const [copiedField, setCopiedField] = useState<string | null>(null);
    const [manualOrder, setManualOrder] = useState<ManualOrderState | null>(null);
    const [proofFile, setProofFile] = useState<File | null>(null);
    const [prepaidMonths, setPrepaidMonths] = useState<number>(1);
    // Pantalla final dentro del panel: celebra el pago (o explica que quedó pendiente) antes de cerrar.
    const [success, setSuccess] = useState<{
        tone: 'done' | 'pending';
        title: string;
        body: string;
        message: string;
        upsell?: FansUpsellTier | null;
    } | null>(null);
    const finishSuccess = () => {
        if (!success) return;
        onSuccess(success.message, success.upsell ?? null);
    };

    const creator: FansCreatorSummary | null = useMemo(() => {
        if (!target) return null;
        if (target.kind === 'saas_plan' || target.kind === 'capacity_pack' || target.kind === 'featured_boost') return null;
        return target.creator;
    }, [target]);

    const resolvedOptions: FansPaymentOption[] = useMemo(() => {
        if (!target) return [];
        if (target.kind === 'saas_plan' || target.kind === 'capacity_pack' || target.kind === 'featured_boost') {
            return target.paymentOptions;
        }
        if (paymentOptions && paymentOptions.length > 0) return paymentOptions;
        return creator ? deriveFallbackCreatorOptions(creator) : [];
    }, [target, paymentOptions, creator]);

    useEffect(() => {
        if (!target) return;
        const firstAvailable = resolvedOptions.find((o) => o.available)?.id ?? resolvedOptions[0]?.id ?? 'mercadopago';
        setSelectedMethod(firstAvailable);
        setAiAck(false);
        setSelectedMenuId(target.kind === 'tip' ? (target.tipMenuItemId ?? null) : null);
        setTipNote('');
        setError(null);
        setPromoMsg(null);
        setRedirectUrl(null);
        setUsdcOrder(null);
        setTxHash('');
        setCopiedField(null);
        setManualOrder(null);
        setProofFile(null);
        setPrepaidMonths(1);

        if (target.kind === 'tip') {
            setTipAmount(target.amount ?? (target.creator.currency === 'USD' ? 10 : 5000));
        }

        const initialCode =
            (target.kind === 'subscription' || target.kind === 'ppv_post' || target.kind === 'collection') ? target.promoCode : undefined;
        setPromoInput(initialCode ?? '');
        setAppliedPromo(null);
        if (initialCode && creator) {
            void validatePromoCode(initialCode, creator.id);
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [target]);

    const walletDeepLink = useMemo(() => {
        if (!usdcOrder) return null;
        if (usdcOrder.network === 'solana') {
            return `solana:${usdcOrder.walletAddress}?amount=${usdcOrder.amountUsd}&spl-token=${usdcOrder.tokenContract}`;
        }
        const chainId = EVM_CHAIN_IDS[usdcOrder.network];
        if (!chainId) return null;
        const rawUnits = Math.round(usdcOrder.amountUsd * 1_000_000);
        return `ethereum:${usdcOrder.tokenContract}@${chainId}/transfer?address=${usdcOrder.walletAddress}&uint256=${rawUnits}`;
    }, [usdcOrder]);

    if (!target) return null;

    const currency: FansCurrencyCode = target.kind === 'saas_plan' || target.kind === 'capacity_pack' || target.kind === 'featured_boost'
        ? 'USD'
        : target.kind === 'custom_request'
            ? (target.currency ?? target.creator.currency)
            : target.kind === 'tip'
                ? (target.currency ?? target.creator.currency)
                : target.currency;

    let baseAmount = 0;
    let heading = '';
    let subheading = '';

    const prepaidAvailable = target.kind === 'subscription' && target.creator.prepaidPlansEnabled !== false;
    const effectiveMonths = prepaidAvailable ? prepaidMonths : 1;

    if (target.kind === 'subscription') {
        baseAmount = quoteFansPrepaid(target.amount, effectiveMonths);
        heading = `Suscripción · ${target.tierName}`;
        subheading = effectiveMonths > 1
            ? `${effectiveMonths} meses · Pago directo a @${target.creator.handle}`
            : `Pago directo a @${target.creator.handle}`;
    } else if (target.kind === 'ppv_post') {
        baseAmount = target.amount;
        heading = target.title || 'Desbloquear publicación';
        subheading = `Pago directo a @${target.creator.handle}`;
    } else if (target.kind === 'collection') {
        baseAmount = target.amount;
        heading = `Pack · ${target.title}`;
        subheading = `${target.itemsCount} archivos para Mi actividad · Pago directo a @${target.creator.handle}`;
    } else if (target.kind === 'tip') {
        const chosenItem = target.tipMenu?.find((i) => i.id === selectedMenuId);
        baseAmount = chosenItem ? chosenItem.priceAmount : (target.tipMenuItemId && target.amount ? target.amount : tipAmount);
        heading = target.title || `Aporte para @${target.creator.handle}`;
        subheading = chosenItem ? chosenItem.title : 'Transferencia directa al creador';
    } else if (target.kind === 'ppv_dm') {
        baseAmount = target.amount;
        heading = 'Desbloquear contenido privado';
        subheading = `Mensaje directo de @${target.creator.handle}`;
    } else if (target.kind === 'custom_request') {
        baseAmount = target.offeredAmount;
        heading = `Pedido personalizado · @${target.creator.handle}`;
        subheading = target.prompt.slice(0, 72) + (target.prompt.length > 72 ? '...' : '');
    } else if (target.kind === 'saas_plan') {
        baseAmount = target.amountUsd;
        heading = `Plan SimpleFans · ${target.planName}`;
        subheading = 'Suscripción mensual de software · 0% comisión en tus ventas';
    } else if (target.kind === 'capacity_pack') {
        baseAmount = target.amountUsd;
        heading = target.packName;
        subheading = 'Ampliación única de capacidad SimpleFans';
    } else if (target.kind === 'featured_boost') {
        baseAmount = target.amountUsd;
        heading = target.boostName;
        subheading = 'Promoción en Creadores destacados de Explorar';
    }

    // Igual que el servidor: en suscripciones el código aplica al precio mensual y luego el descuento de prepago.
    const promoDiscounted = appliedPromo && target.kind === 'subscription'
        ? quoteFansPrepaid(Math.max(1, Math.round(target.amount * (1 - appliedPromo.discountPct / 100))), effectiveMonths)
        : appliedPromo && (target.kind === 'ppv_post' || target.kind === 'collection')
            ? Math.max(1, Math.round(baseAmount * (1 - appliedPromo.discountPct / 100)))
            : baseAmount;

    const noMethodAvailable = resolvedOptions.every((o) => !o.available);
    // En los planes la comisión del medio la absorbe SimpleFans: solo se muestra en pagos a creadores.
    const isPlatformTarget = target?.kind === 'saas_plan' || target?.kind === 'capacity_pack' || target?.kind === 'featured_boost';
    const chosenOption = resolvedOptions.find((o) => o.id === selectedMethod);

    async function validatePromoCode(codeRaw: string, creatorProfileId: string) {
        const code = codeRaw.trim().toUpperCase();
        if (!code) {
            setAppliedPromo(null);
            setPromoMsg(null);
            return;
        }
        const res = await fansFetch<{
            valid?: boolean;
            expiredOrExhausted?: boolean;
            promoCode?: string;
            discountPct?: number;
            remainingUses?: number | null;
        }>(
            `/api/fans/promo/validate?creatorProfileId=${encodeURIComponent(creatorProfileId)}&code=${encodeURIComponent(code)}`,
        );
        if (res.ok && res.valid && res.promoCode && typeof res.discountPct === 'number') {
            setAppliedPromo({ code: res.promoCode, discountPct: res.discountPct });
            const quotaLabel = res.remainingUses !== null && res.remainingUses !== undefined
                ? ` · quedan ${res.remainingUses} cupos`
                : '';
            setPromoMsg(`Código ${res.promoCode} aplicado (-${res.discountPct}%${quotaLabel})`);
        } else {
            setAppliedPromo(null);
            setPromoMsg(res.expiredOrExhausted ? 'Este código ya venció o agotó sus cupos.' : (res.error ?? 'Código no encontrado.'));
        }
    }

    async function handleCopy(label: string, text: string) {
        try {
            await navigator.clipboard.writeText(text);
            setCopiedField(label);
            setTimeout(() => setCopiedField(null), 1800);
        } catch {
            // Ignored
        }
    }

    async function handleInitiate() {
        if (!target) return;
        setError(null);
        if (creator?.isAiProfile && !aiAck) {
            setError('Confirma que entiendes que se trata de un perfil IA antes de continuar.');
            return;
        }
        if (!chosenOption?.available) {
            setError(chosenOption?.unavailableReason || 'Selecciona un método de pago habilitado.');
            return;
        }

        setSubmitting(true);
        try {
            let endpoint = '';
            let payload: Record<string, unknown> = {};

            if (target.kind === 'subscription') {
                endpoint = '/api/fans/checkout/subscribe';
                payload = {
                    creatorProfileId: target.creator.id,
                    tierId: target.tierId,
                    paymentMethodId: selectedMethod,
                    aiAcknowledged: aiAck,
                    promoCode: appliedPromo?.code,
                    upgradeFromPostId: target.upgradeFromPostId,
                    prepaidMonths: effectiveMonths,
                    returnPath: target.returnPath ?? (typeof window !== 'undefined' ? window.location.pathname : '/'),
                };
            } else if (target.kind === 'ppv_post') {
                endpoint = '/api/fans/checkout/unlock-post';
                payload = {
                    postId: target.postId,
                    paymentMethodId: selectedMethod,
                    aiAcknowledged: aiAck,
                    promoCode: appliedPromo?.code,
                    returnPath: target.returnPath ?? (typeof window !== 'undefined' ? window.location.pathname : '/'),
                };
            } else if (target.kind === 'collection') {
                endpoint = '/api/fans/checkout/collection';
                payload = {
                    collectionId: target.collectionId,
                    paymentMethodId: selectedMethod,
                    aiAcknowledged: aiAck,
                    promoCode: appliedPromo?.code,
                    returnPath: target.returnPath ?? `/creador/${target.creator.handle}`,
                };
            } else if (target.kind === 'tip') {
                endpoint = target.liveRoomId
                    ? `/api/fans/live/${target.liveRoomId}/tip`
                    : '/api/fans/checkout/tip';
                const activeMenuId = selectedMenuId ?? target.tipMenuItemId;
                payload = target.liveRoomId
                    ? {
                        amount: baseAmount,
                        paymentMethodId: selectedMethod,
                        note: tipNote.trim() || undefined,
                        returnPath: target.returnPath ?? '/live',
                    }
                    : {
                        creatorProfileId: target.creator.id,
                        amount: activeMenuId ? undefined : tipAmount,
                        tipMenuItemId: activeMenuId ?? undefined,
                        postId: target.postId,
                        conversationId: target.conversationId,
                        paymentMethodId: selectedMethod,
                        aiAcknowledged: aiAck,
                        note: tipNote.trim() || undefined,
                        returnPath: target.returnPath ?? (typeof window !== 'undefined' ? window.location.pathname : '/'),
                    };
            } else if (target.kind === 'ppv_dm') {
                endpoint = `/api/fans/messages/conversations/${target.conversationId}/unlock-ppv/${target.messageId}`;
                payload = {
                    paymentMethodId: selectedMethod,
                    aiAcknowledged: aiAck,
                    returnPath: target.returnPath ?? '/mensajes',
                };
            } else if (target.kind === 'custom_request') {
                endpoint = '/api/fans/custom-requests';
                payload = {
                    creatorProfileId: target.creator.id,
                    prompt: target.prompt,
                    offeredAmount: target.offeredAmount,
                    paymentMethodId: selectedMethod,
                    aiAcknowledged: aiAck,
                    returnPath: target.returnPath ?? (typeof window !== 'undefined' ? window.location.pathname : '/'),
                };
            } else if (target.kind === 'saas_plan') {
                endpoint = `/api/fans/studio/profiles/${target.profileId}/saas/upgrade`;
                payload = {
                    planId: target.planId,
                    paymentMethodId: selectedMethod,
                    returnPath: target.returnPath ?? '/studio?tab=wallet',
                };
            } else if (target.kind === 'capacity_pack') {
                if (target.addonId === 'studio_extra_profile' || target.packId === 'studio_extra_profile') {
                    endpoint = `/api/fans/studio/profiles/${target.profileId}/studio/extra-slot`;
                    payload = {
                        paymentMethodId: selectedMethod,
                        returnPath: target.returnPath ?? '/studio?tab=wallet',
                    };
                } else {
                    endpoint = `/api/fans/studio/profiles/${target.profileId}/packs/buy`;
                    payload = {
                        packId: target.packId,
                        paymentMethodId: selectedMethod,
                        returnPath: target.returnPath ?? '/studio?tab=wallet',
                    };
                }
            } else if (target.kind === 'featured_boost') {
                endpoint = `/api/fans/studio/profiles/${target.profileId}/boost`;
                payload = {
                    boostId: target.boostId,
                    paymentMethodId: selectedMethod,
                    returnPath: target.returnPath ?? '/studio?tab=wallet',
                };
            }

            const res = await fansFetch<any>(endpoint, {
                method: 'POST',
                body: JSON.stringify(payload),
            });

            if (!res.ok) {
                setError(res.error || 'No pudimos iniciar el cobro.');
                return;
            }

            if (res.alreadyUnlocked || res.mode === 'immediate') {
                setSuccess({
                    tone: 'done',
                    title: '¡Listo!',
                    body: 'Tu acceso ya está activo.',
                    message: 'Actualización aplicada.',
                });
                return;
            }

            if (res.mode === 'mercadopago_redirect' && res.checkoutUrl) {
                setRedirectUrl(res.checkoutUrl);
                window.location.href = res.checkoutUrl;
                return;
            }

            if (res.mode === 'manual') {
                setManualOrder({
                    orderId: res.orderId,
                    provider: res.provider,
                    providerLabel: res.providerLabel,
                    reference: res.reference,
                    amount: res.amount,
                    currency: res.currency,
                    local: res.local ?? null,
                    bankTransferData: res.bankTransferData ?? null,
                    paymentLinkUrl: res.paymentLinkUrl ?? null,
                });
                return;
            }

            if (res.mode === 'usdc_direct') {
                setUsdcOrder({
                    orderId: res.orderId,
                    amount: res.amount,
                    currency: res.currency,
                    amountUsd: res.amountUsd,
                    network: res.network,
                    networkLabel: res.networkLabel,
                    walletAddress: res.walletAddress,
                    tokenContract: res.tokenContract,
                    explorerTxPrefix: res.explorerTxPrefix,
                });
                return;
            }

            setError('Respuesta inesperada al iniciar el pago.');
        } finally {
            setSubmitting(false);
        }
    }

    async function handleSubmitProof() {
        if (!manualOrder) return;
        if (!proofFile) {
            setError('Adjunta una captura o foto del comprobante.');
            return;
        }
        if (proofFile.size > PROOF_MAX_BYTES) {
            setError('El comprobante debe pesar menos de 8 MB.');
            return;
        }
        setError(null);
        setSubmitting(true);
        try {
            const form = new FormData();
            form.append('file', proofFile);
            const res = await fansFetch<{ order?: { provisionalUntil?: string | null } }>(`/api/fans/checkout/orders/${manualOrder.orderId}/proof`, {
                method: 'POST',
                body: form,
            });
            if (!res.ok) {
                setError(res.error || 'No pudimos enviar tu comprobante.');
                return;
            }
            const handle = creator?.handle ? `@${creator.handle}` : 'El creador';
            const provisional = Boolean(res.order?.provisionalUntil);
            setSuccess({
                tone: provisional ? 'done' : 'pending',
                title: provisional ? '¡Ya tienes acceso!' : 'Comprobante recibido',
                body: provisional
                    ? `Puedes ver el contenido ahora mientras ${handle} confirma tu pago.`
                    : `${handle} revisará tu transferencia y te avisaremos apenas se confirme. Suele tardar pocas horas.`,
                message: provisional
                    ? `Comprobante enviado. Ya tienes acceso mientras ${handle} confirma tu pago.`
                    : `Comprobante enviado. ${handle} confirmará tu pago y te avisaremos cuando tengas acceso.`,
            });
        } finally {
            setSubmitting(false);
        }
    }

    async function handleVerifyUsdc() {
        if (!usdcOrder) return;
        const cleanTx = txHash.trim();
        if (!cleanTx) {
            setError('Pega el código o enlace de transacción para verificar en la blockchain.');
            return;
        }
        setError(null);
        setSubmitting(true);
        try {
            const res = await fansFetch<{
                upsellTier?: FansUpsellTier | null;
                txHash?: string;
                paidUsd?: number;
            }>(`/api/fans/checkout/orders/${usdcOrder.orderId}/verify-usdc`, {
                method: 'POST',
                body: JSON.stringify({ txHash: cleanTx }),
            });
            if (!res.ok) {
                setError(res.error || 'No pudimos verificar esa transacción en la blockchain.');
                return;
            }
            setSuccess({
                tone: 'done',
                title: '¡Pago confirmado!',
                body: `Recibimos tu transferencia USDC en ${usdcOrder.networkLabel}. Tu acceso ya está activo.`,
                message: `Transferencia USDC confirmada en ${usdcOrder.networkLabel}.`,
                upsell: res.upsellTier ?? null,
            });
        } finally {
            setSubmitting(false);
        }
    }

    return (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/55 p-0 backdrop-blur-sm sm:items-center sm:p-4">
            <div
                className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-t-3xl border p-5 shadow-2xl sm:rounded-3xl sm:p-6"
                style={{ borderColor: 'var(--border)', background: 'var(--surface)', color: 'var(--fg)' }}
            >
                <div className="flex items-start justify-between gap-3">
                    <div>
                        <span
                            className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-semibold"
                            style={{ background: 'var(--accent-soft)', color: 'var(--accent-ink)' }}
                        >
                            <IconShieldCheck className="h-3.5 w-3.5" />
                            {target.kind === 'saas_plan' || target.kind === 'capacity_pack' || target.kind === 'featured_boost'
                                ? 'SimpleFans · Cobro directo'
                                : 'Pago directo protegido'}
                        </span>
                        <h3 className="mt-2 text-lg font-semibold" style={{ color: 'var(--fg)' }}>{heading}</h3>
                        <p className="text-xs" style={{ color: 'var(--fg-muted)' }}>{subheading}</p>
                    </div>
                    <button
                        type="button"
                        onClick={success ? finishSuccess : onClose}
                        aria-label="Cerrar"
                        className="rounded-full p-1.5 transition hover:opacity-80"
                        style={{ color: 'var(--fg-muted)' }}
                    >
                        <IconX className="h-5 w-5" />
                    </button>
                </div>

                {success ? (
                    <div className="mt-5 text-center space-y-3 py-4 fans-pop-in">
                        <div
                            className={`mx-auto h-16 w-16 rounded-full flex items-center justify-center shadow-lg ${success.tone === 'done' ? 'fans-celebrate' : ''}`}
                            style={success.tone === 'done'
                                ? { background: 'var(--accent)', color: 'var(--accent-contrast)' }
                                : { background: 'rgba(245,158,11,0.15)', color: '#F59E0B' }}
                        >
                            {success.tone === 'done' ? <IconCheck className="h-8 w-8" strokeWidth={3} /> : <IconClockHour4 className="h-8 w-8" />}
                        </div>
                        <h4 className="text-xl font-extrabold tracking-tight">{success.title}</h4>
                        <p className="text-sm max-w-sm mx-auto" style={{ color: 'var(--fg-muted)' }}>{success.body}</p>
                        <button
                            type="button"
                            onClick={finishSuccess}
                            className="mt-2 inline-flex h-11 items-center gap-2 rounded-full px-6 text-sm font-bold shadow-lg transition hover:opacity-90 active:scale-95"
                            style={{ background: 'var(--accent)', color: 'var(--accent-contrast)' }}
                        >
                            {target.kind === 'saas_plan' || target.kind === 'capacity_pack' || target.kind === 'featured_boost'
                                ? 'Volver al Estudio'
                                : success.tone === 'done'
                                    ? 'Ver el contenido ahora'
                                    : 'Entendido'}
                            <IconArrowRight className="h-4 w-4" />
                        </button>
                    </div>
                ) : redirectUrl ? (
                    <div className="mt-5 rounded-2xl border p-5 text-center" style={{ borderColor: 'var(--border)', background: 'var(--bg)' }}>
                        <IconCircleCheck className="mx-auto h-9 w-9" style={{ color: 'var(--accent-ink)' }} />
                        <p className="mt-2 text-sm font-semibold">Redirigiendo a Mercado Pago...</p>
                        <p className="mt-1 text-xs" style={{ color: 'var(--fg-muted)' }}>
                            Si no te redirige automáticamente en un segundo, haz clic abajo para completar tu pago.
                        </p>
                        <a
                            href={redirectUrl}
                            className="mt-4 inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold transition hover:opacity-95"
                            style={{ background: 'var(--accent)', color: 'var(--accent-contrast)' }}
                        >
                            Ir a Mercado Pago
                            <IconExternalLink className="h-4 w-4" />
                        </a>
                    </div>
                ) : usdcOrder ? (
                    <div className="mt-4 space-y-4">
                        <div className="rounded-2xl border p-4" style={{ borderColor: 'var(--border)', background: 'var(--bg)' }}>
                            <div className="flex items-center justify-between gap-2">
                                <span className="text-xs font-medium" style={{ color: 'var(--fg-muted)' }}>Red de envío</span>
                                <span className="rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-600 dark:text-emerald-300">
                                    {usdcOrder.networkLabel}
                                </span>
                            </div>

                            <div className="mt-3 flex items-center justify-between gap-2 border-t pt-3" style={{ borderColor: 'var(--border)' }}>
                                <div>
                                    <div className="text-[11px]" style={{ color: 'var(--fg-muted)' }}>Monto exacto a transferir</div>
                                    <div className="text-lg font-bold">
                                        {usdcOrder.amountUsd} USDC
                                        <span className="ml-1.5 text-xs font-normal" style={{ color: 'var(--fg-muted)' }}>
                                            ({formatFansMoney(usdcOrder.amount, usdcOrder.currency)})
                                        </span>
                                    </div>
                                </div>
                                <button
                                    type="button"
                                    onClick={() => handleCopy('amount', String(usdcOrder.amountUsd))}
                                    className="inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-medium"
                                    style={{ borderColor: 'var(--border)', background: 'var(--surface)' }}
                                >
                                    {copiedField === 'amount' ? <IconCheck className="h-3.5 w-3.5 text-emerald-600" /> : <IconCopy className="h-3.5 w-3.5" />}
                                    {copiedField === 'amount' ? 'Copiado' : 'Copiar'}
                                </button>
                            </div>

                            <div className="mt-3 border-t pt-3" style={{ borderColor: 'var(--border)' }}>
                                <div className="text-[11px]" style={{ color: 'var(--fg-muted)' }}>Billetera de destino (directa)</div>
                                <div className="mt-1 flex items-center gap-2">
                                    <code
                                        className="flex-1 break-all rounded-lg border px-2.5 py-2 text-xs"
                                        style={{ borderColor: 'var(--border)', background: 'var(--surface)' }}
                                    >
                                        {usdcOrder.walletAddress}
                                    </code>
                                    <button
                                        type="button"
                                        onClick={() => handleCopy('wallet', usdcOrder.walletAddress)}
                                        className="inline-flex shrink-0 items-center gap-1 rounded-lg border px-2.5 py-2 text-xs font-medium"
                                        style={{ borderColor: 'var(--border)', background: 'var(--surface)' }}
                                    >
                                        {copiedField === 'wallet' ? <IconCheck className="h-3.5 w-3.5 text-emerald-600" /> : <IconCopy className="h-3.5 w-3.5" />}
                                        {copiedField === 'wallet' ? 'Copiado' : 'Copiar'}
                                    </button>
                                </div>
                            </div>

                            {walletDeepLink && (
                                <a
                                    href={walletDeepLink}
                                    className="mt-3 inline-flex w-full items-center justify-center gap-1.5 rounded-full border px-3 py-2 text-xs font-semibold transition hover:opacity-90"
                                    style={{ borderColor: 'var(--border)', background: 'var(--surface)' }}
                                >
                                    <IconWallet className="h-3.5 w-3.5" />
                                    Abrir en mi billetera
                                </a>
                            )}
                        </div>

                        <div>
                            <label className="text-xs font-medium" style={{ color: 'var(--fg-muted)' }}>
                                Código de transacción enviado (TX Hash / Firma)
                            </label>
                            <input
                                value={txHash}
                                onChange={(e) => setTxHash(e.target.value)}
                                placeholder={usdcOrder.network === 'solana' ? 'Firma de transacción Solana...' : '0x... (66 caracteres)'}
                                className="mt-1.5 w-full rounded-xl border px-3 py-2.5 font-mono text-xs"
                                style={{ borderColor: 'var(--border)', background: 'var(--bg)', color: 'var(--fg)' }}
                            />
                            <p className="mt-1 text-[11px]" style={{ color: 'var(--fg-muted)' }}>
                                Verificamos la transferencia en tiempo real en la red {usdcOrder.networkLabel} antes de activar el acceso.
                            </p>
                        </div>

                        {error && (
                            <div className="flex items-start gap-2 rounded-xl border border-red-500/30 bg-red-500/10 p-3 text-xs text-red-700 dark:text-red-300">
                                <IconAlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                                <span>{error}</span>
                            </div>
                        )}

                        <div className="flex gap-2">
                            <button
                                type="button"
                                onClick={() => {
                                    setUsdcOrder(null);
                                    setError(null);
                                }}
                                className="rounded-full border px-4 py-2.5 text-xs font-semibold transition hover:bg-(--bg-subtle)"
                                style={{ borderColor: 'var(--border)', color: 'var(--fg-muted)' }}
                            >
                                Cambiar método
                            </button>
                            <button
                                type="button"
                                disabled={submitting}
                                onClick={handleVerifyUsdc}
                                className="flex flex-1 items-center justify-center gap-2 rounded-full px-4 py-2.5 text-sm font-semibold transition hover:opacity-95 disabled:opacity-50 cursor-pointer"
                                style={{ background: 'var(--accent)', color: 'var(--accent-contrast)' }}
                            >
                                {submitting ? 'Verificando en blockchain...' : 'Verificar transferencia'}
                                <IconArrowRight className="h-4 w-4" />
                            </button>
                        </div>
                    </div>
                ) : manualOrder ? (
                    <div className="mt-4 space-y-4">
                        <div className="rounded-2xl border p-4 space-y-3" style={{ borderColor: 'var(--border)', background: 'var(--bg)' }}>
                            <div className="flex items-center justify-between gap-2">
                                <div>
                                    {manualOrder.local ? (
                                        <>
                                            <div className="text-[11px]" style={{ color: 'var(--fg-muted)' }}>Transfiere aprox.</div>
                                            <div className="text-lg font-bold">
                                                {formatFansMoney(manualOrder.local.localAmount, manualOrder.local.localCurrency)} {manualOrder.local.localCurrency}
                                            </div>
                                            <div className="text-[11px]" style={{ color: 'var(--fg-muted)' }}>
                                                Equivale a {formatFansMoney(manualOrder.amount, manualOrder.currency)} · tipo de cambio del día
                                            </div>
                                        </>
                                    ) : (
                                        <>
                                            <div className="text-[11px]" style={{ color: 'var(--fg-muted)' }}>Monto a pagar</div>
                                            <div className="text-lg font-bold">{formatFansMoney(manualOrder.amount, manualOrder.currency)}</div>
                                        </>
                                    )}
                                </div>
                                <span className="rounded-full px-2.5 py-0.5 text-[11px] font-semibold" style={{ background: 'var(--accent-soft)', color: 'var(--accent-ink)' }}>
                                    {manualOrder.providerLabel}
                                </span>
                            </div>

                            {manualOrder.bankTransferData ? (
                                <dl className="space-y-1.5 border-t pt-3 text-xs" style={{ borderColor: 'var(--border)' }}>
                                    {([
                                        ['Banco', manualOrder.bankTransferData.bank],
                                        ['Tipo de cuenta', manualOrder.bankTransferData.accountType],
                                        ['N° de cuenta', manualOrder.bankTransferData.accountNumber],
                                        ['Titular', manualOrder.bankTransferData.holderName],
                                        ['RUT', manualOrder.bankTransferData.holderRut],
                                        ['Correo', manualOrder.bankTransferData.holderEmail],
                                    ] as const).filter(([, value]) => Boolean(value)).map(([label, value]) => (
                                        <div key={label} className="flex items-center justify-between gap-2">
                                            <dt style={{ color: 'var(--fg-muted)' }}>{label}</dt>
                                            <dd className="flex items-center gap-1.5 font-medium text-right">
                                                <span className="break-all">{value}</span>
                                                <button
                                                    type="button"
                                                    onClick={() => handleCopy(label, value)}
                                                    aria-label={`Copiar ${label}`}
                                                    className="shrink-0 rounded-md p-1 transition hover:opacity-70"
                                                >
                                                    {copiedField === label ? <IconCheck className="h-3.5 w-3.5 text-emerald-600" /> : <IconCopy className="h-3.5 w-3.5" />}
                                                </button>
                                            </dd>
                                        </div>
                                    ))}
                                </dl>
                            ) : null}

                            {manualOrder.paymentLinkUrl ? (
                                <a
                                    href={manualOrder.paymentLinkUrl}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="flex w-full items-center justify-center gap-1.5 rounded-full px-4 py-2.5 text-sm font-semibold transition hover:opacity-95"
                                    style={{ background: 'var(--accent)', color: 'var(--accent-contrast)' }}
                                >
                                    Ir al link de pago
                                    <IconExternalLink className="h-4 w-4" />
                                </a>
                            ) : null}

                            <div className="flex items-center justify-between gap-2 border-t pt-3 text-xs" style={{ borderColor: 'var(--border)' }}>
                                <div>
                                    <div style={{ color: 'var(--fg-muted)' }}>Escribe esta referencia en el mensaje del pago</div>
                                    <div className="font-mono font-bold">{manualOrder.reference}</div>
                                </div>
                                <button
                                    type="button"
                                    onClick={() => handleCopy('reference', manualOrder.reference)}
                                    className="inline-flex shrink-0 items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-medium"
                                    style={{ borderColor: 'var(--border)', background: 'var(--surface)' }}
                                >
                                    {copiedField === 'reference' ? <IconCheck className="h-3.5 w-3.5 text-emerald-600" /> : <IconCopy className="h-3.5 w-3.5" />}
                                    {copiedField === 'reference' ? 'Copiado' : 'Copiar'}
                                </button>
                            </div>
                        </div>

                        <label
                            className="flex cursor-pointer flex-col items-center justify-center gap-1.5 rounded-2xl border border-dashed p-4 text-center text-xs transition hover:opacity-90"
                            style={{ borderColor: proofFile ? 'var(--accent)' : 'var(--border)', background: proofFile ? 'var(--accent-soft)' : 'var(--bg)' }}
                        >
                            <IconPhotoUp className="h-6 w-6" style={{ color: 'var(--accent-ink)' }} />
                            <span className="font-semibold">{proofFile ? proofFile.name : 'Sube la captura del comprobante'}</span>
                            <span style={{ color: 'var(--fg-muted)' }}>JPG, PNG o WEBP · máx. 8 MB</span>
                            <input
                                type="file"
                                accept="image/jpeg,image/png,image/webp"
                                className="sr-only"
                                onChange={(e) => setProofFile(e.target.files?.[0] ?? null)}
                            />
                        </label>

                        <p className="text-[11px]" style={{ color: 'var(--fg-muted)' }}>
                            @{creator?.handle ?? 'el creador'} revisa el pago y confirma tu acceso. Te avisamos apenas lo haga.
                        </p>

                        {error && (
                            <div className="flex items-start gap-2 rounded-xl border border-red-500/30 bg-red-500/10 p-3 text-xs text-red-700 dark:text-red-300">
                                <IconAlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                                <span>{error}</span>
                            </div>
                        )}

                        <div className="flex gap-2">
                            <button
                                type="button"
                                onClick={() => {
                                    setManualOrder(null);
                                    setProofFile(null);
                                    setError(null);
                                }}
                                className="rounded-full border px-4 py-2.5 text-xs font-semibold transition hover:bg-(--bg-subtle)"
                                style={{ borderColor: 'var(--border)', color: 'var(--fg-muted)' }}
                            >
                                Cambiar método
                            </button>
                            <button
                                type="button"
                                disabled={submitting || !proofFile}
                                onClick={handleSubmitProof}
                                className="flex flex-1 items-center justify-center gap-2 rounded-full px-4 py-2.5 text-sm font-semibold transition hover:opacity-95 disabled:opacity-50 cursor-pointer"
                                style={{ background: 'var(--accent)', color: 'var(--accent-contrast)' }}
                            >
                                {submitting ? 'Enviando...' : 'Enviar comprobante'}
                                <IconArrowRight className="h-4 w-4" />
                            </button>
                        </div>
                    </div>
                ) : (
                    <>
                        {prepaidAvailable && (
                            <div className="mt-4">
                                <div className="text-xs font-medium" style={{ color: 'var(--fg-muted)' }}>¿Por cuánto tiempo?</div>
                                <div className="mt-1.5 grid grid-cols-4 gap-1.5">
                                    {FANS_PREPAID_OPTIONS.map((option) => {
                                        const selected = prepaidMonths === option.months;
                                        return (
                                            <button
                                                key={option.months}
                                                type="button"
                                                onClick={() => setPrepaidMonths(option.months)}
                                                className="rounded-xl border px-1 py-2 text-center text-xs transition"
                                                style={
                                                    selected
                                                        ? { borderColor: 'var(--accent)', background: 'var(--accent-soft)', color: 'var(--accent-ink)' }
                                                        : { borderColor: 'var(--border)', background: 'var(--bg)', color: 'var(--fg)' }
                                                }
                                            >
                                                <div className="font-semibold">{option.months === 1 ? '1 mes' : `${option.months} meses`}</div>
                                                <div className="text-[10px]" style={{ color: selected ? 'var(--accent-ink)' : 'var(--fg-muted)' }}>
                                                    {option.discountPct > 0 ? `−${option.discountPct}%` : 'Mensual'}
                                                </div>
                                            </button>
                                        );
                                    })}
                                </div>
                            </div>
                        )}

                        {target.kind === 'tip' && (
                            <div className="mt-4 space-y-3">
                                {target.tipMenu && target.tipMenu.length > 0 && (
                                    <div className="space-y-1.5">
                                        <label className="text-xs font-medium" style={{ color: 'var(--fg-muted)' }}>Opciones sugeridas</label>
                                        <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                                            {target.tipMenu.map((item) => (
                                                <button
                                                    key={item.id}
                                                    type="button"
                                                    onClick={() => setSelectedMenuId(selectedMenuId === item.id ? null : item.id)}
                                                    className="rounded-xl border p-2.5 text-left text-xs transition"
                                                    style={
                                                        selectedMenuId === item.id
                                                            ? { borderColor: 'var(--accent)', background: 'var(--accent-soft)' }
                                                            : { borderColor: 'var(--border)', background: 'var(--bg)' }
                                                    }
                                                >
                                                    <div className="font-semibold">{item.title}</div>
                                                    <div className="mt-0.5 font-medium" style={{ color: 'var(--accent-ink)' }}>
                                                        {formatFansMoney(item.priceAmount, item.currency)}
                                                    </div>
                                                </button>
                                            ))}
                                        </div>
                                    </div>
                                )}

                                {!selectedMenuId && !target.tipMenuItemId && (
                                    <div>
                                        <label className="text-xs font-medium" style={{ color: 'var(--fg-muted)' }}>Monto libre ({currency})</label>
                                        <div className="mt-1.5 flex gap-2">
                                            {(currency === 'USD' ? [5, 10, 25, 50] : [2000, 5000, 10000, 25000]).map((preset) => (
                                                <button
                                                    key={preset}
                                                    type="button"
                                                    onClick={() => setTipAmount(preset)}
                                                    className="flex-1 rounded-lg border py-1.5 text-xs font-medium"
                                                    style={
                                                        tipAmount === preset
                                                            ? { borderColor: 'var(--accent)', background: 'var(--accent-soft)', color: 'var(--accent-ink)' }
                                                            : { borderColor: 'var(--border)', color: 'var(--fg-muted)' }
                                                    }
                                                >
                                                    {formatFansMoney(preset, currency)}
                                                </button>
                                            ))}
                                        </div>
                                        <input
                                            type="number"
                                            min={1}
                                            value={tipAmount}
                                            onChange={(e) => setTipAmount(Math.max(1, Number(e.target.value)))}
                                            className="mt-2 w-full rounded-xl border px-3 py-2 text-sm"
                                            style={{ borderColor: 'var(--border)', background: 'var(--bg)', color: 'var(--fg)' }}
                                        />
                                    </div>
                                )}

                                <input
                                    type="text"
                                    value={tipNote}
                                    onChange={(e) => setTipNote(e.target.value)}
                                    placeholder="Agrega un mensaje para el creador (opcional)"
                                    className="w-full rounded-xl border px-3 py-2 text-xs"
                                    style={{ borderColor: 'var(--border)', background: 'var(--bg)', color: 'var(--fg)' }}
                                />
                            </div>
                        )}

                        {(target.kind === 'subscription' || target.kind === 'ppv_post' || target.kind === 'collection') && creator && (
                            <div className="mt-4">
                                <label className="text-xs font-medium" style={{ color: 'var(--fg-muted)' }}>¿Tienes un código de descuento?</label>
                                <div className="mt-1.5 flex gap-2">
                                    <div className="relative flex-1">
                                        <IconTag className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5" style={{ color: 'var(--fg-muted)' }} />
                                        <input
                                            value={promoInput}
                                            onChange={(e) => setPromoInput(e.target.value.toUpperCase())}
                                            placeholder="Ej. VIP15"
                                            className="w-full rounded-xl border py-2 pl-8 pr-3 text-xs uppercase"
                                            style={{ borderColor: 'var(--border)', background: 'var(--bg)', color: 'var(--fg)' }}
                                        />
                                    </div>
                                    <button
                                        type="button"
                                        onClick={() => validatePromoCode(promoInput, creator.id)}
                                        className="rounded-full border px-3.5 py-2 text-xs font-semibold transition hover:bg-(--bg-subtle)"
                                        style={{ borderColor: 'var(--border)', background: 'var(--bg)' }}
                                    >
                                        Aplicar
                                    </button>
                                </div>
                                {promoMsg && (
                                    <p className={`mt-1 text-[11px] font-medium ${appliedPromo ? 'text-emerald-600' : 'text-amber-600'}`}>
                                        {promoMsg}
                                    </p>
                                )}
                            </div>
                        )}

                        {creator?.isAiProfile && (
                            <label className="mt-4 flex cursor-pointer items-start gap-2.5 rounded-2xl border border-violet-500/30 bg-violet-500/10 p-3 text-xs">
                                <input
                                    type="checkbox"
                                    checked={aiAck}
                                    onChange={(e) => setAiAck(e.target.checked)}
                                    className="mt-0.5 h-4 w-4 rounded accent-violet-600"
                                />
                                <div>
                                    <div className="flex items-center gap-1 font-semibold">
                                        <IconSparkles className="h-3.5 w-3.5 text-violet-500" />
                                        Perfil IA transparente
                                    </div>
                                    <p className="mt-0.5 text-[11px]" style={{ color: 'var(--fg-muted)' }}>
                                        {creator.aiDisclosureText || 'Confirmo que entiendo que este es un perfil gestionado con inteligencia artificial.'}
                                    </p>
                                </div>
                            </label>
                        )}

                        <div className="mt-4">
                            <div className="text-xs font-medium" style={{ color: 'var(--fg-muted)' }}>Elige cómo pagar</div>
                            {noMethodAvailable ? (
                                <div className="mt-2 rounded-2xl border border-amber-500/30 bg-amber-500/10 p-4 text-xs text-amber-800 dark:text-amber-200">
                                    <div className="font-semibold">Cobro directo aún no disponible</div>
                                    <p className="mt-1">
                                        {target.kind === 'saas_plan' || target.kind === 'capacity_pack' || target.kind === 'featured_boost'
                                            ? 'Aún no hay un método de cobro real habilitado en este entorno para planes SimpleFans.'
                                            : `@${creator?.handle ?? 'Este creador'} aún no configuró cómo recibir pagos.`}
                                    </p>
                                </div>
                            ) : (
                                <div className="mt-2 grid grid-cols-1 gap-2">
                                    {resolvedOptions.map((opt) => {
                                        const isSelected = selectedMethod === opt.id && opt.available;
                                        return (
                                            <button
                                                key={opt.id}
                                                type="button"
                                                disabled={!opt.available}
                                                onClick={() => opt.available && setSelectedMethod(opt.id)}
                                                className={`flex items-start justify-between gap-3 rounded-2xl border p-3.5 text-left transition ${
                                                    !opt.available ? 'cursor-not-allowed opacity-55' : ''
                                                }`}
                                                style={
                                                    !opt.available
                                                        ? { borderColor: 'var(--border)', background: 'var(--bg)' }
                                                        : isSelected
                                                            ? { borderColor: 'var(--accent)', background: 'var(--accent-soft)' }
                                                            : { borderColor: 'var(--border)', background: 'var(--bg)' }
                                                }
                                            >
                                                <div className="flex items-start gap-2.5">
                                                    <span
                                                        className="mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full border"
                                                        style={
                                                            isSelected
                                                                ? { borderColor: 'var(--accent)', background: 'var(--accent)', color: 'var(--accent-contrast)' }
                                                                : { borderColor: 'var(--border)' }
                                                        }
                                                    >
                                                        {isSelected && <IconCheck className="h-2.5 w-2.5" />}
                                                    </span>
                                                    <div>
                                                        <div className="text-xs font-semibold">{opt.label}</div>
                                                        <div className="mt-0.5 text-[11px]" style={{ color: 'var(--fg-muted)' }}>
                                                            {opt.available ? opt.description : opt.unavailableReason || opt.description}
                                                        </div>
                                                        {opt.available && !isPlatformTarget && isPaymentMethodFeeId(opt.id) ? (
                                                            <div className="mt-1.5">
                                                                <PaymentFeeBadge fee={PAYMENT_METHOD_FEES_FOR_FAN[opt.id]} />
                                                            </div>
                                                        ) : null}
                                                    </div>
                                                </div>
                                                {opt.available && opt.confirmation ? (
                                                    <span
                                                        className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                                                            opt.confirmation === 'automatic'
                                                                ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                                                                : 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                                                        }`}
                                                    >
                                                        {opt.confirmation === 'automatic' ? 'Acceso inmediato' : 'Confirma el creador'}
                                                    </span>
                                                ) : null}
                                            </button>
                                        );
                                    })}
                                </div>
                            )}
                        </div>

                        <div className="mt-4 rounded-2xl bg-(--bg-subtle) p-3.5 text-xs">
                            <div className="flex items-center justify-between" style={{ color: 'var(--fg-muted)' }}>
                                <span>Subtotal</span>
                                <span>
                                    {formatFansMoney(
                                        target.kind === 'subscription' ? target.amount * effectiveMonths : baseAmount,
                                        currency,
                                    )}
                                </span>
                            </div>
                            {target.kind === 'subscription' && effectiveMonths > 1 && (
                                <div className="mt-1 flex items-center justify-between text-emerald-600">
                                    <span>Ahorro por prepagar {effectiveMonths} meses</span>
                                    <span>-{formatFansMoney(target.amount * effectiveMonths - baseAmount, currency)}</span>
                                </div>
                            )}
                            {appliedPromo && promoDiscounted < baseAmount && (
                                <div className="mt-1 flex items-center justify-between text-emerald-600">
                                    <span>Descuento ({appliedPromo.code})</span>
                                    <span>-{formatFansMoney(baseAmount - promoDiscounted, currency)}</span>
                                </div>
                            )}
                            {!isPlatformTarget && (
                                <div className="mt-1 flex items-center justify-between" style={{ color: 'var(--fg-muted)' }}>
                                    <span>Comisión SimpleFans</span>
                                    <span className="font-semibold text-emerald-600 dark:text-emerald-400">
                                        0% ($0)
                                    </span>
                                </div>
                            )}
                            <div className="mt-2 flex items-center justify-between border-t pt-2 text-sm font-bold" style={{ borderColor: 'var(--border)' }}>
                                <span>Total</span>
                                <span>{formatFansMoney(promoDiscounted, currency)}</span>
                            </div>
                            {selectedMethod === 'mercadopago' && currency === 'USD' ? (() => {
                                const mpTargetCurrency = (
                                    target.kind === 'saas_plan' || target.kind === 'capacity_pack' || target.kind === 'featured_boost'
                                        ? 'CLP'
                                        : (creator?.mpSiteCurrency ?? resolveLocalCurrencyForCountry(creator?.countryCode))
                                );
                                if (mpTargetCurrency === 'USD') return null;
                                const convertedLocal = convertFansAmount(promoDiscounted, 'USD', mpTargetCurrency);
                                return (
                                    <div className="mt-1.5 flex items-center justify-between text-[11px]" style={{ color: 'var(--fg-muted)' }}>
                                        <span>Cobro en Mercado Pago ({mpTargetCurrency})</span>
                                        <span className="font-semibold">≈ {formatFansMoney(convertedLocal, mpTargetCurrency)}</span>
                                    </div>
                                );
                            })() : selectedMethod === 'usdc_direct' ? (
                                <div className="mt-1.5 flex items-center justify-between text-[11px]" style={{ color: 'var(--fg-muted)' }}>
                                    <span>Transferencia exacta</span>
                                    <span className="font-semibold">{promoDiscounted} USDC (1:1 USD)</span>
                                </div>
                            ) : null}
                        </div>

                        {error && (
                            <div className="mt-3 flex items-start gap-2 rounded-xl border border-red-500/30 bg-red-500/10 p-3 text-xs text-red-700 dark:text-red-300">
                                <IconAlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                                <span>{error}</span>
                            </div>
                        )}

                        <button
                            type="button"
                            disabled={submitting || noMethodAvailable || !chosenOption?.available}
                            onClick={handleInitiate}
                            className="mt-4 flex w-full items-center justify-center gap-2 rounded-full px-4 py-3 text-sm font-semibold transition hover:opacity-95 disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer"
                            style={{ background: 'var(--accent)', color: 'var(--accent-contrast)' }}
                        >
                            {submitting
                                ? 'Iniciando cobro...'
                                : selectedMethod === 'usdc_direct'
                                    ? 'Ver datos de transferencia USDC'
                                    : selectedMethod === 'bank_transfer'
                                        ? 'Ver datos de transferencia'
                                        : selectedMethod === 'payment_link'
                                            ? 'Continuar al link de pago'
                                            : 'Continuar con Mercado Pago'}
                            <IconArrowRight className="h-4 w-4" />
                        </button>
                    </>
                )}
            </div>
        </div>
    );
}
