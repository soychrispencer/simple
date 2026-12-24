import { and, eq, gt, sql } from 'drizzle-orm';
import type { DrizzleDb } from '../../db/index.js';
import {
    fansCheckoutOrders,
    fansCreatorProfiles,
    fansSubscriptions,
    fansTiers,
    type FansBankTransferData,
} from '../../db/schema/fans.js';
import { refreshMercadoPagoOperatorOAuthToken } from '../mercadopago/operator-oauth.js';
import {
    createCheckoutPreference,
    getMercadoPagoPaymentsWebhookUrl,
    getPaymentById,
    isMercadoPagoConfigured,
} from '../mercadopago/service.js';
import {
    USDC_NETWORKS,
    isValidUsdcWalletAddress,
    normalizeUsdcNetwork,
    verifyUsdcTransferOnChain,
    type DirectPaymentOption,
    type UsdcNetworkId,
} from './adapters/direct-payments.js';
import {
    convertAmountUsingRates,
    fetchMercadoPagoSiteCurrency,
    getLiveUsdFxRates,
} from './fx-rates.js';
import { getAllowedOrigins } from '../../lib/cors.js';
import { FANS_CURRENCY_META, resolveCreatorBillingState, type FansCurrencyCode } from './pricing.js';
import { fulfillFansCheckoutOrder } from './service.js';
import {
    MANUAL_PAYMENT_LABELS,
    buildManualPaymentReference,
    quoteManualLocalAmount,
    isManualPaymentProvider,
    normalizeBankTransferData,
    type FansManualPaymentProvider,
} from './manual-payments.js';

export type FansCheckoutOrderKind =
    | 'subscription'
    | 'ppv_post'
    | 'ppv_dm'
    | 'collection'
    | 'tip'
    | 'tip_menu'
    | 'custom_request'
    | 'saas_plan'
    | 'capacity_pack'
    | 'featured_boost';

export type FansPaymentProviderId = 'mercadopago' | 'usdc_direct' | FansManualPaymentProvider;

export function isFansPaymentProviderId(value: unknown): value is FansPaymentProviderId {
    return value === 'mercadopago' || value === 'usdc_direct' || isManualPaymentProvider(value);
}

/**
 * Origen al que vuelve el fan tras pagar. El de la petición solo se acepta si es un
 * origen propio (lista CORS) o el dominio propio verificado del creador; si no, FANS_APP_URL.
 * Así nadie puede usar el pago para redirigir a un sitio ajeno.
 */
export function resolveSafeReturnOrigin(originHeader?: string | null, extraAllowedHosts: string[] = []): string {
    const fallback = (process.env.FANS_APP_URL ?? 'http://localhost:3008').trim().replace(/\/+$/, '');
    if (!originHeader) return fallback;
    try {
        const parsed = new URL(originHeader);
        if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return fallback;
        if (getAllowedOrigins().has(parsed.origin)) return parsed.origin;
        if (parsed.protocol === 'https:' && extraAllowedHosts.includes(parsed.hostname.toLowerCase())) return parsed.origin;
    } catch {
        return fallback;
    }
    return fallback;
}

function resolveSafeReturnPath(rawPath?: string | null, fallbackPath = '/'): string {
    if (!rawPath || !rawPath.startsWith('/') || rawPath.startsWith('//')) {
        return fallbackPath;
    }
    return rawPath;
}

function resolveFansWebhookUrl(): string | undefined {
    const apiBase = (process.env.API_BASE_URL ?? '').trim();
    if (!apiBase) return getMercadoPagoPaymentsWebhookUrl();
    try {
        const url = new URL('/api/fans/payments/mercadopago/webhook', apiBase.endsWith('/') ? apiBase : `${apiBase}/`);
        if (process.env.NODE_ENV === 'production' && url.protocol !== 'https:') {
            return undefined;
        }
        return url.toString();
    } catch {
        return getMercadoPagoPaymentsWebhookUrl();
    }
}

/**
 * Cuenta bancaria de la plataforma (Artestudio SpA) para cobrar planes por transferencia.
 * Se configura con FANS_PLATFORM_BANK_TRANSFER (JSON con los mismos campos que el creador).
 * Plan B si Mercado Pago objeta los cobros de planes.
 */
export function getFansPlatformBankTransferData(): FansBankTransferData | null {
    const raw = process.env.FANS_PLATFORM_BANK_TRANSFER?.trim();
    if (!raw) return null;
    try {
        const parsed = normalizeBankTransferData(JSON.parse(raw));
        return parsed.ok ? parsed.data : null;
    } catch {
        return null;
    }
}

/**
 * Returns real billing capabilities configured for SimpleFans platform plans and packs.
 */
export function getFansPlatformBillingConfig() {
    const mercadoPagoConfigured = isMercadoPagoConfigured();
    const rawCurrency = (process.env.FANS_PLATFORM_MP_CURRENCY ?? 'CLP').trim().toUpperCase();
    const mercadoPagoCurrency: FansCurrencyCode = rawCurrency in FANS_CURRENCY_META
        ? (rawCurrency as FansCurrencyCode)
        : 'CLP';
    const treasuryAddressRaw = (process.env.FANS_TREASURY_USDC_ADDRESS ?? '').trim();
    const treasuryUsdcNetwork = normalizeUsdcNetwork(process.env.FANS_TREASURY_USDC_NETWORK);
    const treasuryUsdcAddress = treasuryAddressRaw && isValidUsdcWalletAddress(treasuryAddressRaw, treasuryUsdcNetwork)
        ? treasuryAddressRaw
        : null;

    const platformPaymentOptions: DirectPaymentOption[] = [
        {
            id: 'mercadopago',
            label: 'Mercado Pago',
            description: mercadoPagoConfigured
                ? `Pago seguro de tu plan SimpleFans en ${mercadoPagoCurrency}.`
                : 'Mercado Pago de plataforma no habilitado en este entorno.',
            available: mercadoPagoConfigured,
            unavailableReason: mercadoPagoConfigured ? undefined : 'Mercado Pago de plataforma no habilitado en este entorno.',
        },
        {
            id: 'usdc_direct',
            label: 'Dólar Digital (USDC)',
            description: treasuryUsdcAddress
                ? `Transferencia directa a tesorería Simple (${USDC_NETWORKS[treasuryUsdcNetwork].label}).`
                : 'Aún no hay billetera USDC de tesorería configurada.',
            available: Boolean(treasuryUsdcAddress),
            unavailableReason: treasuryUsdcAddress ? undefined : 'Aún no hay billetera USDC de tesorería configurada.',
            network: treasuryUsdcAddress ? treasuryUsdcNetwork : undefined,
            networkLabel: treasuryUsdcAddress ? USDC_NETWORKS[treasuryUsdcNetwork].label : undefined,
            walletAddress: treasuryUsdcAddress ?? undefined,
        },
    ];

    const platformBank = getFansPlatformBankTransferData();
    if (platformBank) {
        platformPaymentOptions.push({
            id: 'bank_transfer',
            label: 'Transferencia bancaria',
            description: 'Transfiere a la cuenta de SimpleFans y sube tu comprobante. Activamos tu plan al confirmarlo.',
            available: true,
            feeLabel: 'Sin comisión',
            confirmation: 'manual',
        });
    }

    return {
        mercadoPagoConfigured,
        mercadoPagoCurrency,
        treasuryUsdcAddress,
        treasuryUsdcNetwork,
        treasuryUsdcNetworkLabel: USDC_NETWORKS[treasuryUsdcNetwork].label,
        platformPaymentOptions,
    };
}

async function runWithCreatorMpToken<T>(
    db: DrizzleDb,
    creator: {
        id: string;
        mpAccessToken: string | null;
        mpRefreshToken: string | null;
    },
    fn: (accessToken: string) => Promise<T>,
): Promise<T> {
    if (!creator.mpAccessToken) {
        throw new Error('Este creador aún no ha conectado su cuenta de Mercado Pago.');
    }
    try {
        return await fn(creator.mpAccessToken);
    } catch (err) {
        if (!creator.mpRefreshToken) throw err;
        const refreshed = await refreshMercadoPagoOperatorOAuthToken(creator.mpRefreshToken);
        if (!refreshed?.accessToken) throw err;

        await db
            .update(fansCreatorProfiles)
            .set({
                mpAccessToken: refreshed.accessToken,
                mpRefreshToken: refreshed.refreshToken ?? creator.mpRefreshToken,
                mpPublicKey: refreshed.publicKey,
                mpUserId: refreshed.userId,
                updatedAt: new Date(),
            })
            .where(eq(fansCreatorProfiles.id, creator.id));

        return await fn(refreshed.accessToken);
    }
}

/**
 * Creates a real pending checkout order and initiates either a Mercado Pago preference
 * or returns verified USDC direct-transfer instructions. Never simulates approval.
 */
export async function initiateFansCheckoutOrder(input: {
    db: DrizzleDb;
    payerUserId: string;
    payerEmail: string;
    payerName: string;
    creatorProfileId: string;
    orderKind: FansCheckoutOrderKind;
    provider: FansPaymentProviderId;
    amount: number;
    currency: FansCurrencyCode;
    title: string;
    description?: string;
    originHeader?: string | null;
    returnPath?: string | null;
    aiAcknowledged?: boolean;
    metadata?: Record<string, unknown>;
}) {
    const { db } = input;
    const isPlatformOrder = input.orderKind === 'saas_plan' || input.orderKind === 'capacity_pack' || input.orderKind === 'featured_boost';
    const [creator] = await db
        .select()
        .from(fansCreatorProfiles)
        .where(eq(fansCreatorProfiles.id, input.creatorProfileId))
        .limit(1);

    if (!creator) {
        return { ok: false as const, status: 404, error: 'Perfil creador no encontrado.' };
    }

    if (!isPlatformOrder) {
        const billingState = resolveCreatorBillingState(creator);
        if (!billingState.canPublishAndSell) {
            return {
                ok: false as const,
                status: 402,
                code: 'CREATOR_PLAN_PAUSED',
                error: billingState.effectiveStatus === 'pending_verification'
                    ? 'Este creador está completando su verificación antes de habilitar ventas.'
                    : 'Las nuevas ventas de este perfil están pausadas temporalmente.',
            };
        }
    }

    if (!isPlatformOrder && creator.creatorKind !== 'human_verified' && !input.aiAcknowledged) {
        return {
            ok: false as const,
            status: 422,
            code: 'AI_DISCLOSURE_ACK_REQUIRED',
            error: 'Debes confirmar que este es un perfil IA antes de continuar al pago.',
        };
    }

    const platformBilling = getFansPlatformBillingConfig();
    const { rates: fxRates, updatedAt: fxUpdatedAt } = await getLiveUsdFxRates();
    const baseCurrency: FansCurrencyCode = input.currency;
    const baseAmount = Math.max(1, Math.round(input.amount));
    const { convertedAmount: amountUsd } = convertAmountUsingRates(baseAmount, baseCurrency, 'USD', fxRates);
    let chargeAmount = baseAmount;
    let chargeCurrency: FansCurrencyCode = baseCurrency;
    let fxRateApplied = 1;
    let targetWalletAddress: string | null = null;
    let targetUsdcNetwork: UsdcNetworkId = 'base';

    const platformBank = isPlatformOrder ? getFansPlatformBankTransferData() : null;
    if (isPlatformOrder && input.provider === 'payment_link') {
        return {
            ok: false as const,
            status: 400,
            code: 'PROVIDER_NOT_ALLOWED',
            error: 'Los planes de SimpleFans se pagan con Mercado Pago, USDC o transferencia.',
        };
    }
    if (isPlatformOrder && input.provider === 'bank_transfer' && !platformBank) {
        return {
            ok: false as const,
            status: 503,
            code: 'PLATFORM_TRANSFER_UNAVAILABLE',
            error: 'La transferencia para planes aún no está habilitada.',
        };
    }

    // Cuenta de destino de la transferencia: la del creador o, en planes, la de la plataforma.
    const transferTarget: FansBankTransferData | null = isPlatformOrder ? platformBank : creator.bankTransferData;

    if (isPlatformOrder && isManualPaymentProvider(input.provider)) {
        // Plan pagado por transferencia a la plataforma: mismo monto en USD, lo confirma un admin.
    } else if (isManualPaymentProvider(input.provider)) {
        // Cobro directo al creador: mismo monto y moneda que fijó el creador.
        if (input.provider === 'bank_transfer' && !(creator.acceptsTransfer && creator.bankTransferData)) {
            return {
                ok: false as const,
                status: 422,
                code: 'CREATOR_TRANSFER_NOT_CONFIGURED',
                error: 'Este creador no recibe transferencias.',
            };
        }
        if (input.provider === 'payment_link' && !(creator.acceptsPaymentLink && creator.paymentLinkUrl)) {
            return {
                ok: false as const,
                status: 422,
                code: 'CREATOR_PAYMENT_LINK_NOT_CONFIGURED',
                error: 'Este creador no tiene link de pago.',
            };
        }
    } else if (isPlatformOrder) {
        if (input.provider === 'mercadopago') {
            if (!platformBilling.mercadoPagoConfigured) {
                return {
                    ok: false as const,
                    status: 503,
                    code: 'PLATFORM_MP_UNAVAILABLE',
                    error: 'Mercado Pago de plataforma no está configurado en este entorno para cobros reales.',
                };
            }
            chargeCurrency = platformBilling.mercadoPagoCurrency;
            if (baseCurrency !== chargeCurrency) {
                const converted = convertAmountUsingRates(baseAmount, baseCurrency, chargeCurrency, fxRates);
                chargeAmount = Math.max(1, Math.round(converted.convertedAmount));
                fxRateApplied = converted.fxRate;
            }
        } else {
            if (!platformBilling.treasuryUsdcAddress) {
                return {
                    ok: false as const,
                    status: 503,
                    code: 'PLATFORM_USDC_UNAVAILABLE',
                    error: 'SimpleFans aún no tiene una billetera USDC de tesorería configurada en este entorno.',
                };
            }
            targetWalletAddress = platformBilling.treasuryUsdcAddress;
            targetUsdcNetwork = platformBilling.treasuryUsdcNetwork;
        }
    } else {
        if (input.provider === 'mercadopago') {
            if (creator.contentLane === 'adult_verified') {
                return {
                    ok: false as const,
                    status: 422,
                    code: 'MP_NOT_ALLOWED_FOR_ADULT',
                    error: 'Los perfiles +18 cobran por transferencia, link de pago o Dólar Digital (USDC).',
                };
            }
            if (!creator.mpAccessToken) {
                return {
                    ok: false as const,
                    status: 422,
                    code: 'CREATOR_MP_NOT_CONNECTED',
                    error: 'Este creador aún no ha conectado su cuenta de Mercado Pago.',
                };
            }
            const creatorMpCurrency = await fetchMercadoPagoSiteCurrency(creator.mpAccessToken, creator.countryCode);
            chargeCurrency = creatorMpCurrency;
            if (baseCurrency !== chargeCurrency) {
                const converted = convertAmountUsingRates(baseAmount, baseCurrency, chargeCurrency, fxRates);
                chargeAmount = Math.max(1, Math.round(converted.convertedAmount));
                fxRateApplied = converted.fxRate;
            }
        } else {
            const net = normalizeUsdcNetwork(creator.usdcNetwork);
            if (!creator.usdcWalletAddress || !isValidUsdcWalletAddress(creator.usdcWalletAddress, net)) {
                return {
                    ok: false as const,
                    status: 422,
                    code: 'CREATOR_USDC_NOT_CONFIGURED',
                    error: 'Este creador aún no ha configurado una billetera de Dólar Digital (USDC) válida.',
                };
            }
            targetWalletAddress = creator.usdcWalletAddress.trim();
            targetUsdcNetwork = net;
        }
    }

    const creatorDomain = creator.customDomainVerified && creator.customDomain ? [creator.customDomain.trim().toLowerCase()] : [];
    const origin = resolveSafeReturnOrigin(input.originHeader, creatorDomain);
    const safePath = resolveSafeReturnPath(input.returnPath, isPlatformOrder ? '/studio?tab=wallet' : '/');
    const backUrlObj = new URL(safePath, origin);

    const networkMeta = USDC_NETWORKS[targetUsdcNetwork];

    // Transferencia: equivalente aproximado en la moneda de la cuenta del creador.
    const manualLocal = input.provider === 'bank_transfer'
        ? quoteManualLocalAmount({
            amount: chargeAmount,
            currency: chargeCurrency,
            bankCurrency: transferTarget?.currency,
            rates: fxRates,
            fxUpdatedAt,
        })
        : null;

    const [order] = await db.insert(fansCheckoutOrders).values({
        payerUserId: input.payerUserId,
        creatorProfileId: creator.id,
        orderKind: input.orderKind,
        provider: input.provider,
        amount: chargeAmount,
        currency: chargeCurrency,
        status: 'pending',
        returnUrl: backUrlObj.toString(),
        metadataJson: {
            ...(input.metadata ?? {}),
            isPlatformOrder,
            baseAmount,
            baseCurrency,
            chargedAmount: chargeAmount,
            chargedCurrency: chargeCurrency,
            fxRateApplied,
            amountUsd,
            network: input.provider === 'usdc_direct' ? targetUsdcNetwork : null,
            walletAddress: input.provider === 'usdc_direct' ? targetWalletAddress : null,
            ...(manualLocal
                ? {
                    localAmount: manualLocal.localAmount,
                    localCurrency: manualLocal.localCurrency,
                    localFxRate: manualLocal.fxRate,
                    localFxUpdatedAt: manualLocal.fxUpdatedAt,
                }
                : {}),
        },
    }).returning();

    backUrlObj.searchParams.set('fans_order', order.id);
    const finalBackUrl = backUrlObj.toString();

    if (isManualPaymentProvider(input.provider)) {
        return {
            ok: true as const,
            mode: 'manual' as const,
            provider: input.provider,
            providerLabel: MANUAL_PAYMENT_LABELS[input.provider],
            orderId: order.id,
            reference: buildManualPaymentReference(order.id),
            amount: chargeAmount,
            currency: chargeCurrency,
            local: manualLocal,
            bankTransferData: input.provider === 'bank_transfer' ? transferTarget : null,
            paymentLinkUrl: input.provider === 'payment_link' ? creator.paymentLinkUrl : null,
        };
    }

    if (input.provider === 'usdc_direct') {
        return {
            ok: true as const,
            mode: 'usdc_direct' as const,
            orderId: order.id,
            amount: chargeAmount,
            currency: chargeCurrency,
            amountUsd,
            network: targetUsdcNetwork,
            networkLabel: networkMeta.label,
            walletAddress: targetWalletAddress!,
            tokenSymbol: 'USDC' as const,
            tokenContract: networkMeta.usdcContracts[0],
            explorerTxPrefix: networkMeta.explorerTxPrefix,
            decimals: networkMeta.decimals,
        };
    }

    try {
        const prefInput = {
            externalReference: order.id,
            title: input.title.slice(0, 120),
            description: input.description?.slice(0, 200),
            amount: chargeAmount,
            currencyId: chargeCurrency,
            payerEmail: input.payerEmail,
            payerName: input.payerName,
            backUrls: {
                success: finalBackUrl,
                failure: finalBackUrl,
                pending: finalBackUrl,
            },
            notificationUrl: resolveFansWebhookUrl(),
            metadata: {
                orderId: order.id,
                orderKind: input.orderKind,
                creatorProfileId: creator.id,
            },
        };

        const preference = isPlatformOrder
            ? await createCheckoutPreference(prefInput)
            : await runWithCreatorMpToken(db, creator, (accessToken) =>
                createCheckoutPreference({ ...prefInput, accessToken }),
            );

        const isTestToken = isPlatformOrder
            ? (process.env.MERCADO_PAGO_ACCESS_TOKEN ?? '').trim().startsWith('TEST-')
            : Boolean(creator.mpAccessToken?.startsWith('TEST-'));
        const checkoutUrl = isTestToken
            ? (preference.sandboxInitPoint || preference.initPoint)
            : (preference.initPoint || preference.sandboxInitPoint);

        if (!checkoutUrl) {
            await db.update(fansCheckoutOrders).set({ status: 'failed', updatedAt: new Date() }).where(eq(fansCheckoutOrders.id, order.id));
            return {
                ok: false as const,
                status: 502,
                error: 'Mercado Pago no devolvió un enlace de pago válido.',
            };
        }

        await db
            .update(fansCheckoutOrders)
            .set({
                providerPreferenceId: preference.id,
                returnUrl: finalBackUrl,
                updatedAt: new Date(),
            })
            .where(eq(fansCheckoutOrders.id, order.id));

        return {
            ok: true as const,
            mode: 'mercadopago_redirect' as const,
            orderId: order.id,
            preferenceId: preference.id,
            checkoutUrl,
            amount: chargeAmount,
            currency: chargeCurrency,
            baseAmount,
            baseCurrency,
            fxRateApplied,
        };
    } catch (err) {
        await db.update(fansCheckoutOrders).set({ status: 'failed', updatedAt: new Date() }).where(eq(fansCheckoutOrders.id, order.id));
        const message = err instanceof Error ? err.message : 'No pudimos iniciar el cobro con Mercado Pago.';
        return {
            ok: false as const,
            status: 502,
            error: `Error al conectar con Mercado Pago: ${message}`,
        };
    }
}

async function computePpvPostUpsellTier(db: DrizzleDb, payerUserId: string, creatorProfileId: string, ppvPriceAmount: number) {
    const [activeSub] = await db.select().from(fansSubscriptions).where(and(
        eq(fansSubscriptions.fanUserId, payerUserId),
        eq(fansSubscriptions.creatorProfileId, creatorProfileId),
        eq(fansSubscriptions.status, 'active'),
        gt(fansSubscriptions.expiresAt, new Date()),
    )).limit(1);

    if (activeSub) return null;

    const [firstTier] = await db.select().from(fansTiers)
        .where(and(eq(fansTiers.creatorProfileId, creatorProfileId), eq(fansTiers.isActive, true)))
        .orderBy(fansTiers.priceAmount)
        .limit(1);
    if (!firstTier) return null;

    const creditApplied = Math.min(Math.round(firstTier.priceAmount * 0.5), ppvPriceAmount);
    return {
        tierId: firstTier.id,
        tierName: firstTier.name,
        originalPrice: firstTier.priceAmount,
        discountedPrice: Math.max(1, firstTier.priceAmount - creditApplied),
        creditApplied,
        currency: firstTier.currency as FansCurrencyCode,
    };
}

/**
 * Verifies a Mercado Pago payment ID directly against Mercado Pago API before fulfilling an order.
 */
/** Lee la orden a la que pertenece un pago. Devuelve null si el pago no existe o no es de Fans. */
export async function findFansOrderIdForMpPayment(input: { db: DrizzleDb; paymentId: string; collectorId: string }): Promise<string | null> {
    const readReference = async (load: () => Promise<Record<string, unknown>>) => {
        try {
            const payment = await load();
            return typeof payment.external_reference === 'string' ? payment.external_reference.trim() || null : null;
        } catch (error) {
            if ((error as { status?: number }).status === 404) return null;
            throw error;
        }
    };

    if (input.collectorId) {
        const [creator] = await input.db
            .select()
            .from(fansCreatorProfiles)
            .where(eq(fansCreatorProfiles.mpUserId, input.collectorId))
            .limit(1);
        if (creator?.mpAccessToken) {
            const orderId = await readReference(() => runWithCreatorMpToken(input.db, creator, (accessToken) =>
                getPaymentById(input.paymentId, { accessToken })));
            if (orderId) return orderId;
        }
    }
    return isMercadoPagoConfigured() ? readReference(() => getPaymentById(input.paymentId)) : null;
}

export async function confirmMercadoPagoOrder(input: {
    db: DrizzleDb;
    orderId: string;
    paymentId: string;
    actingUserId?: string | null;
}) {
    const { db } = input;
    const [order] = await db
        .select()
        .from(fansCheckoutOrders)
        .where(eq(fansCheckoutOrders.id, input.orderId))
        .limit(1);

    if (!order) {
        return { ok: false as const, status: 404, error: 'Orden de pago no encontrada.' };
    }
    if (input.actingUserId && order.payerUserId !== input.actingUserId) {
        return { ok: false as const, status: 403, error: 'No autorizado para confirmar esta orden.' };
    }
    if (order.status === 'approved') {
        const meta = (order.metadataJson ?? {}) as Record<string, unknown>;
        const upsellTier = order.orderKind === 'ppv_post' && order.creatorProfileId
            ? await computePpvPostUpsellTier(db, order.payerUserId, order.creatorProfileId, order.amount)
            : null;
        return { ok: true as const, alreadyApproved: true, order, upsellTier: upsellTier ? { ...upsellTier, postId: String(meta.postId ?? '') } : null };
    }
    if (order.provider !== 'mercadopago') {
        return { ok: false as const, status: 400, error: 'Esta orden no usa Mercado Pago.' };
    }

    const isPlatformOrder = order.orderKind === 'saas_plan' || order.orderKind === 'capacity_pack' || order.orderKind === 'featured_boost';
    if (isPlatformOrder && !isMercadoPagoConfigured()) {
        return { ok: false as const, status: 503, error: 'Mercado Pago de plataforma no está configurado.' };
    }

    let mpPayment: Record<string, unknown>;
    try {
        if (isPlatformOrder) {
            mpPayment = await getPaymentById(input.paymentId);
        } else {
            if (!order.creatorProfileId) {
                return { ok: false as const, status: 400, error: 'La orden no tiene perfil creador asociado.' };
            }
            const [creator] = await db
                .select()
                .from(fansCreatorProfiles)
                .where(eq(fansCreatorProfiles.id, order.creatorProfileId))
                .limit(1);
            if (!creator?.mpAccessToken) {
                return { ok: false as const, status: 422, error: 'El creador ya no tiene Mercado Pago conectado.' };
            }
            mpPayment = await runWithCreatorMpToken(db, creator, (accessToken) =>
                getPaymentById(input.paymentId, { accessToken }),
            );
        }
    } catch (err) {
        const msg = err instanceof Error ? err.message : 'No pudimos consultar el pago en Mercado Pago.';
        return { ok: false as const, status: 502, error: msg };
    }

    const mpStatus = typeof mpPayment.status === 'string' ? mpPayment.status.toLowerCase() : '';
    const externalRef = typeof mpPayment.external_reference === 'string' ? mpPayment.external_reference.trim() : '';
    if (externalRef !== order.id) {
        return { ok: false as const, status: 422, error: 'El pago consultado no corresponde a esta orden.' };
    }

    if (mpStatus === 'pending' || mpStatus === 'in_process' || mpStatus === 'authorized') {
        return {
            ok: false as const,
            status: 409,
            code: 'MP_PAYMENT_PENDING',
            error: 'Tu pago en Mercado Pago aún se está procesando. Vuelve a verificar en unos segundos.',
        };
    }

    if (mpStatus !== 'approved') {
        await db
            .update(fansCheckoutOrders)
            .set({ status: 'declined', providerPaymentId: String(input.paymentId), updatedAt: new Date() })
            .where(eq(fansCheckoutOrders.id, order.id));
        return {
            ok: false as const,
            status: 422,
            code: 'MP_PAYMENT_REJECTED',
            error: `Mercado Pago no aprobó este cobro (estado: ${mpStatus || 'desconocido'}).`,
        };
    }

    // Un primer intento rechazado deja la orden declinada; si el siguiente se aprueba, hay que entregarla.
    if (order.status === 'declined') {
        await db
            .update(fansCheckoutOrders)
            .set({ status: 'pending', updatedAt: new Date() })
            .where(and(eq(fansCheckoutOrders.id, order.id), eq(fansCheckoutOrders.status, 'declined')));
    }

    const fulfilled = await fulfillFansCheckoutOrder(db, order.id, {
        providerReference: `mp_${input.paymentId}`,
        paymentMethodLabel: 'Mercado Pago',
        mpPaymentId: String(input.paymentId),
    });
    if (!fulfilled.ok) return fulfilled;

    const meta = (order.metadataJson ?? {}) as Record<string, unknown>;
    const upsellTier = order.orderKind === 'ppv_post' && order.creatorProfileId
        ? await computePpvPostUpsellTier(db, order.payerUserId, order.creatorProfileId, order.amount)
        : null;

    return {
        ok: true as const,
        alreadyApproved: fulfilled.alreadyApproved,
        order: fulfilled.order,
        upsellTier: upsellTier ? { ...upsellTier, postId: String(meta.postId ?? '') } : null,
    };
}

/**
 * Verifies an on-chain USDC transfer via real mainnet JSON-RPC before fulfilling an order.
 */
export async function verifyUsdcOrder(input: {
    db: DrizzleDb;
    orderId: string;
    txHash: string;
    actingUserId: string;
}) {
    const { db } = input;
    const [order] = await db
        .select()
        .from(fansCheckoutOrders)
        .where(eq(fansCheckoutOrders.id, input.orderId))
        .limit(1);

    if (!order) {
        return { ok: false as const, status: 404, error: 'Orden de pago no encontrada.' };
    }
    if (order.payerUserId !== input.actingUserId) {
        return { ok: false as const, status: 403, error: 'No autorizado para verificar esta orden.' };
    }
    if (order.provider !== 'usdc_direct') {
        return { ok: false as const, status: 400, error: 'Esta orden no usa Dólar Digital (USDC).' };
    }

    const meta = (order.metadataJson ?? {}) as Record<string, unknown>;
    if (order.status === 'approved') {
        const upsellTier = order.orderKind === 'ppv_post' && order.creatorProfileId
            ? await computePpvPostUpsellTier(db, order.payerUserId, order.creatorProfileId, order.amount)
            : null;
        return {
            ok: true as const,
            alreadyApproved: true,
            order,
            upsellTier: upsellTier ? { ...upsellTier, postId: String(meta.postId ?? '') } : null,
        };
    }

    const normalizedTxHash = input.txHash.trim().toLowerCase();
    const [duplicateTx] = await db
        .select({ id: fansCheckoutOrders.id })
        .from(fansCheckoutOrders)
        .where(sql`lower(${fansCheckoutOrders.txHash}) = ${normalizedTxHash}`)
        .limit(1);

    if (duplicateTx && duplicateTx.id !== order.id) {
        return {
            ok: false as const,
            status: 409,
            error: 'Esta transferencia ya fue utilizada para confirmar otra orden.',
        };
    }

    const network = normalizeUsdcNetwork(typeof meta.network === 'string' ? meta.network : 'base');
    const recipientAddress = typeof meta.walletAddress === 'string' ? meta.walletAddress : '';
    const expectedUsd = typeof meta.amountUsd === 'number' && meta.amountUsd > 0
        ? meta.amountUsd
        : convertAmountUsingRates(
            order.amount,
            order.currency as FansCurrencyCode,
            'USD',
            (await getLiveUsdFxRates()).rates,
        ).convertedAmount;

    if (!recipientAddress || !isValidUsdcWalletAddress(recipientAddress, network)) {
        return { ok: false as const, status: 400, error: 'La orden no tiene una billetera USDC válida de destino.' };
    }

    const verification = await verifyUsdcTransferOnChain({
        network,
        txHash: input.txHash,
        recipientAddress,
        expectedUsd,
    });

    if (!verification.ok) {
        return { ok: false as const, status: 422, error: verification.error };
    }

    const networkLabel = USDC_NETWORKS[network].label;
    const fulfilled = await fulfillFansCheckoutOrder(db, order.id, {
        providerReference: verification.txHash,
        paymentMethodLabel: `Dólar Digital (USDC · ${networkLabel})`,
        txHash: verification.txHash,
        network,
        usdAmount: verification.paidUsd,
    });
    if (!fulfilled.ok) return fulfilled;

    const upsellTier = order.orderKind === 'ppv_post' && order.creatorProfileId
        ? await computePpvPostUpsellTier(db, order.payerUserId, order.creatorProfileId, order.amount)
        : null;

    return {
        ok: true as const,
        alreadyApproved: fulfilled.alreadyApproved,
        order: fulfilled.order,
        txHash: verification.txHash,
        paidUsd: verification.paidUsd,
        network,
        upsellTier: upsellTier ? { ...upsellTier, postId: String(meta.postId ?? '') } : null,
    };
}
