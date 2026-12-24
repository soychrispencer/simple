'use client';

import { useEffect, useMemo, useState } from 'react';
import {
    IconCheck,
    IconClockHour4,
    IconCopy,
    IconPhotoUp,
    IconWallet,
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
    quoteFansPrepaid,
    resolveLocalCurrencyForCountry,
} from '@/lib/fans-api';
import { SimpleAction } from '@simple/ui/layout';
import { PanelField, PanelScrollModal } from '@simple/ui/panel';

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
            label: 'Dólares digitales (USDC)',
            description: 'Desde cualquier país.',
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
        heading = target.tierName;
        subheading = effectiveMonths > 1
            ? `${effectiveMonths} meses con @${target.creator.handle}`
            : `Un mes con @${target.creator.handle}`;
    } else if (target.kind === 'ppv_post') {
        baseAmount = target.amount;
        heading = target.title || 'Ver publicación';
        subheading = `De @${target.creator.handle}`;
    } else if (target.kind === 'collection') {
        baseAmount = target.amount;
        heading = target.title;
        subheading = `${target.itemsCount} archivos de @${target.creator.handle}, tuyos para siempre`;
    } else if (target.kind === 'tip') {
        const chosenItem = target.tipMenu?.find((i) => i.id === selectedMenuId);
        baseAmount = chosenItem ? chosenItem.priceAmount : (target.tipMenuItemId && target.amount ? target.amount : tipAmount);
        heading = target.title || `Propina para @${target.creator.handle}`;
        subheading = chosenItem ? chosenItem.title : 'Le llega directo';
    } else if (target.kind === 'ppv_dm') {
        baseAmount = target.amount;
        heading = 'Ver archivo';
        subheading = `Te lo envió @${target.creator.handle}`;
    } else if (target.kind === 'custom_request') {
        baseAmount = target.offeredAmount;
        heading = `Pedido para @${target.creator.handle}`;
        subheading = target.prompt.slice(0, 72) + (target.prompt.length > 72 ? '...' : '');
    } else if (target.kind === 'saas_plan') {
        baseAmount = target.amountUsd;
        heading = `Plan ${target.planName}`;
        subheading = 'Se paga una vez al mes';
    } else if (target.kind === 'capacity_pack') {
        baseAmount = target.amountUsd;
        heading = target.packName;
        subheading = 'Más capacidad para tu cuenta';
    } else if (target.kind === 'featured_boost') {
        baseAmount = target.amountUsd;
        heading = target.boostName;
        subheading = 'Tu página aparece primero en Explorar';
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
                ? `, quedan ${res.remainingUses} cupos`
                : '';
            setPromoMsg(`Listo, ${res.discountPct}% menos${quotaLabel}`);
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
            setError('Marca que entiendes que es un personaje hecho con inteligencia artificial.');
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
                    message: 'Listo, ya tienes acceso.',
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
            setError('Pega el código de la transferencia.');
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
                setError(res.error || 'No encontramos esa transferencia. Revisa el código.');
                return;
            }
            setSuccess({
                tone: 'done',
                title: '¡Pago confirmado!',
                body: `Ya tienes acceso.`,
                message: `Pago confirmado.`,
                upsell: res.upsellTier ?? null,
            });
        } finally {
            setSubmitting(false);
        }
    }

    const errorNote = error ? <p className="simple-notice simple-notice--error" role="alert">{error}</p> : null;
    const copyButton = (label: string, value: string) => (
        <button type="button" onClick={() => void handleCopy(label, value)} aria-label={copiedField === label ? 'Copiado' : `Copiar ${label}`} className="simple-round bg-(--surface)!">
            {copiedField === label ? <IconCheck size={18} /> : <IconCopy size={18} />}
        </button>
    );
    const copyRow = (label: string, value: string, shown = value) => (
        <div key={label} className="simple-row">
            <dt className="sr-only">{label}</dt>
            <dd className="min-w-0 flex-1"><span className="block text-sm text-(--fg-muted)">{label}</span><span className="font-semibold break-all">{shown}</span></dd>
            {copyButton(label, value)}
        </div>
    );
    const changeMethod = (reset: () => void) => (
        <button type="button" onClick={() => { reset(); setError(null); }} className="simple-chip simple-chip--soft w-full">Pagar de otra forma</button>
    );
    const mpCurrency = isPlatformTarget ? 'CLP' : (creator?.mpSiteCurrency ?? resolveLocalCurrencyForCountry(creator?.countryCode));
    const hasDiscount = effectiveMonths > 1 || (appliedPromo && promoDiscounted < baseAmount);

    return (
        <PanelScrollModal title={heading} description={success ? undefined : subheading} onClose={success ? finishSuccess : onClose} height="tall">
            {success ? (
                <div className="simple-enter grid justify-items-center gap-4 py-8 text-center">
                    <div className="grid size-20 place-items-center rounded-full bg-(--app-color) text-black">
                        {success.tone === 'done' ? <IconCheck size={36} aria-hidden /> : <IconClockHour4 size={36} aria-hidden />}
                    </div>
                    <p className="text-[1.75rem] leading-tight font-semibold tracking-tight">{success.title}</p>
                    <p className="max-w-sm text-(--fg-muted)">{success.body}</p>
                    <SimpleAction onClick={finishSuccess}>{isPlatformTarget ? 'Volver al estudio' : success.tone === 'done' ? 'Continuar' : 'Entendido'}</SimpleAction>
                </div>
            ) : redirectUrl ? (
                <div className="grid gap-4 py-4">
                    <p>Te estamos llevando a Mercado Pago. Si no se abre, toca el botón.</p>
                    <a href={redirectUrl} className="simple-chip simple-chip--ink">Ir a Mercado Pago</a>
                </div>
            ) : usdcOrder ? (
                <div className="grid gap-5">
                    <p>Envía el monto exacto desde tu billetera, usando la red {usdcOrder.networkLabel}.</p>
                    <dl className="rounded-[1.25rem] bg-(--bg-subtle) px-5 py-2">
                        {copyRow('Monto exacto', String(usdcOrder.amountUsd), `${usdcOrder.amountUsd} USDC`)}
                        {copyRow('Billetera de destino', usdcOrder.walletAddress)}
                    </dl>
                    {walletDeepLink ? <a href={walletDeepLink} className="simple-chip simple-chip--soft"><IconWallet size={18} aria-hidden /> Abrir mi billetera</a> : null}
                    <PanelField label="Código de la transferencia" hint="Tu billetera te lo muestra al enviar. Con él confirmamos el pago al instante.">
                        <input value={txHash} onChange={(e) => setTxHash(e.target.value)} placeholder={usdcOrder.network === 'solana' ? 'Firma de la transferencia' : '0x…'} className="form-input" />
                    </PanelField>
                    {errorNote}
                    <SimpleAction disabled={submitting} onClick={() => void handleVerifyUsdc()}>{submitting ? 'Confirmando…' : 'Ya transferí'}</SimpleAction>
                    {changeMethod(() => setUsdcOrder(null))}
                </div>
            ) : manualOrder ? (
                <div className="grid gap-5">
                    <div>
                        <p className="text-[1.75rem] leading-tight font-semibold tracking-tight">{manualOrder.local ? formatFansMoney(manualOrder.local.localAmount, manualOrder.local.localCurrency) : formatFansMoney(manualOrder.amount, manualOrder.currency)}</p>
                        {manualOrder.local ? <p className="text-(--fg-muted)">Son {formatFansMoney(manualOrder.amount, manualOrder.currency)} al cambio de hoy.</p> : null}
                    </div>
                    <dl className="rounded-[1.25rem] bg-(--bg-subtle) px-5 py-2">
                        {manualOrder.bankTransferData ? ([
                            ['Banco', manualOrder.bankTransferData.bank],
                            ['Tipo de cuenta', manualOrder.bankTransferData.accountType],
                            ['Número de cuenta', manualOrder.bankTransferData.accountNumber],
                            ['Titular', manualOrder.bankTransferData.holderName],
                            ['RUT', manualOrder.bankTransferData.holderRut],
                            ['Correo', manualOrder.bankTransferData.holderEmail],
                        ] as const).filter(([, value]) => Boolean(value)).map(([label, value]) => copyRow(label, value)) : null}
                        {copyRow('Escribe esto en el mensaje del pago', manualOrder.reference)}
                    </dl>
                    {manualOrder.paymentLinkUrl ? <a href={manualOrder.paymentLinkUrl} target="_blank" rel="noopener noreferrer" className="simple-chip simple-chip--ink">Abrir la página de pago</a> : null}
                    <label className="simple-option cursor-pointer items-center! bg-(--bg-subtle)!">
                        <IconPhotoUp size={24} className="shrink-0" aria-hidden />
                        <span className="min-w-0"><span className="block truncate font-semibold">{proofFile ? proofFile.name : 'Sube el comprobante'}</span><span className="block text-sm text-(--fg-muted)">{proofFile ? 'Toca para cambiarlo' : 'Una captura o foto de hasta 8 MB'}</span></span>
                        <input type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" onChange={(e) => setProofFile(e.target.files?.[0] ?? null)} />
                    </label>
                    {errorNote}
                    <SimpleAction disabled={submitting || !proofFile} onClick={() => void handleSubmitProof()}>{submitting ? 'Enviando…' : 'Enviar comprobante'}</SimpleAction>
                    {changeMethod(() => { setManualOrder(null); setProofFile(null); })}
                </div>
            ) : (
                <div className="grid grid-cols-[minmax(0,1fr)] gap-6">
                    {prepaidAvailable ? (
                        <div className="grid gap-3">
                            <h3 className="font-semibold">Por cuánto tiempo</h3>
                            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                                {FANS_PREPAID_OPTIONS.map((option) => (
                                    <button key={option.months} type="button" aria-pressed={prepaidMonths === option.months} onClick={() => setPrepaidMonths(option.months)} className="simple-option block! bg-(--bg-subtle)! p-4!">
                                        <span className="block font-semibold">{option.months === 1 ? '1 mes' : `${option.months} meses`}</span>
                                        <span className="block text-sm text-(--fg-muted)">{option.discountPct > 0 ? `${option.discountPct}% menos` : 'Precio normal'}</span>
                                    </button>
                                ))}
                            </div>
                        </div>
                    ) : null}

                    {target.kind === 'tip' ? (
                        <div className="grid gap-4">
                            {target.tipMenu && target.tipMenu.length > 0 ? (
                                <div className="grid gap-2 sm:grid-cols-2">
                                    {target.tipMenu.map((item) => (
                                        <button key={item.id} type="button" aria-pressed={selectedMenuId === item.id} onClick={() => setSelectedMenuId(selectedMenuId === item.id ? null : item.id)} className="simple-option justify-between bg-(--bg-subtle)! p-4!">
                                            <span className="min-w-0">{item.title}</span>
                                            <span className="shrink-0 font-semibold">{formatFansMoney(item.priceAmount, item.currency)}</span>
                                        </button>
                                    ))}
                                </div>
                            ) : null}
                            {!selectedMenuId && !target.tipMenuItemId ? (
                                <div className="grid gap-3">
                                    <div className="flex flex-wrap gap-2">
                                        {(currency === 'USD' ? [5, 10, 25, 50] : [2000, 5000, 10000, 25000]).map((preset) => (
                                            <button key={preset} type="button" aria-pressed={tipAmount === preset} onClick={() => setTipAmount(preset)} className="simple-chip simple-chip--soft">{formatFansMoney(preset, currency)}</button>
                                        ))}
                                    </div>
                                    <PanelField label={`Otro monto, en ${currency}`}><input type="number" min={1} inputMode="numeric" value={tipAmount} onChange={(e) => setTipAmount(Math.max(1, Number(e.target.value)))} className="form-input" /></PanelField>
                                </div>
                            ) : null}
                            <input type="text" value={tipNote} onChange={(e) => setTipNote(e.target.value)} aria-label="Mensaje para el creador" placeholder="Agrega un mensaje si quieres" className="form-input" />
                        </div>
                    ) : null}

                    <div className="grid gap-3">
                        <h3 className="font-semibold">Cómo quieres pagar</h3>
                        {noMethodAvailable ? (
                            <p className="rounded-[1.25rem] bg-(--bg-subtle) p-5">{isPlatformTarget ? 'Por ahora no podemos cobrar este plan. Prueba más tarde.' : `@${creator?.handle ?? 'Este creador'} todavía no configura cómo recibir pagos.`}</p>
                        ) : (
                            <div role="radiogroup" aria-label="Cómo quieres pagar" className="grid gap-2">
                                {resolvedOptions.filter((option) => option.available).map((option) => (
                                    <button key={option.id} type="button" role="radio" aria-checked={selectedMethod === option.id} onClick={() => setSelectedMethod(option.id)} className="simple-option bg-(--bg-subtle)!">
                                        <span className="min-w-0 flex-1">
                                            <span className="block font-semibold">{option.label}</span>
                                            <span className="block text-sm text-(--fg-muted)">{option.confirmation === 'automatic' ? 'Acceso al instante' : option.confirmation ? 'El creador confirma tu pago' : option.description}</span>
                                        </span>
                                        {selectedMethod === option.id ? <IconCheck size={20} className="shrink-0" aria-hidden /> : null}
                                    </button>
                                ))}
                            </div>
                        )}
                    </div>

                    {(target.kind === 'subscription' || target.kind === 'ppv_post' || target.kind === 'collection') && creator ? (
                        <details open={Boolean(promoInput) || undefined}>
                            <summary className="flex min-h-11 cursor-pointer items-center font-semibold">Tengo un código de descuento</summary>
                            <div className="mt-2 flex gap-2">
                                <input value={promoInput} onChange={(e) => setPromoInput(e.target.value.toUpperCase())} aria-label="Código de descuento" className="form-input min-w-0 flex-1" />
                                <button type="button" onClick={() => void validatePromoCode(promoInput, creator.id)} className="simple-chip simple-chip--soft">Aplicar</button>
                            </div>
                            {promoMsg ? <p className="mt-2 text-sm" role="status">{promoMsg}</p> : null}
                        </details>
                    ) : null}

                    {creator?.isAiProfile ? (
                        <label className="flex cursor-pointer items-start gap-3">
                            <input type="checkbox" checked={aiAck} onChange={(e) => setAiAck(e.target.checked)} className="mt-1 size-5 shrink-0 accent-(--fg)" />
                            <span>{creator.aiDisclosureText || 'Entiendo que este perfil es un personaje hecho con inteligencia artificial.'}</span>
                        </label>
                    ) : null}

                    <div className="grid gap-1">
                        {hasDiscount ? (
                            <>
                                <p className="flex justify-between gap-4 text-(--fg-muted)"><span>Precio normal</span><span>{formatFansMoney(target.kind === 'subscription' ? target.amount * effectiveMonths : baseAmount, currency)}</span></p>
                                {target.kind === 'subscription' && effectiveMonths > 1 ? <p className="flex justify-between gap-4 text-(--fg-muted)"><span>Por pagar {effectiveMonths} meses</span><span>-{formatFansMoney(target.amount * effectiveMonths - baseAmount, currency)}</span></p> : null}
                                {appliedPromo && promoDiscounted < baseAmount ? <p className="flex justify-between gap-4 text-(--fg-muted)"><span>Código {appliedPromo.code}</span><span>-{formatFansMoney(baseAmount - promoDiscounted, currency)}</span></p> : null}
                            </>
                        ) : null}
                        <p className="flex items-baseline justify-between gap-4"><span className="font-semibold">Total</span><span className="text-[1.75rem] leading-tight font-semibold tracking-tight">{formatFansMoney(promoDiscounted, currency)}</span></p>
                        {selectedMethod === 'mercadopago' && currency === 'USD' && mpCurrency !== 'USD' ? <p className="text-right text-sm text-(--fg-muted)">Mercado Pago te cobrará cerca de {formatFansMoney(convertFansAmount(promoDiscounted, 'USD', mpCurrency), mpCurrency)}</p> : null}
                    </div>

                    {errorNote}
                    <SimpleAction disabled={submitting || noMethodAvailable || !chosenOption?.available} onClick={() => void handleInitiate()}>{submitting ? 'Un momento…' : selectedMethod === 'usdc_direct' || selectedMethod === 'bank_transfer' ? 'Ver datos para transferir' : 'Ir a pagar'}</SimpleAction>
                </div>
            )}
        </PanelScrollModal>
    );
}
