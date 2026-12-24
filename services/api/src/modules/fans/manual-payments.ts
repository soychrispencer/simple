import { logger } from '@simple/logger';
import { and, desc, eq, gt, gte, inArray, isNull, lt, lte, or, sql } from 'drizzle-orm';
import type { DrizzleDb } from '../../db/index.js';
import {
    fansCheckoutOrders,
    fansCreatorProfiles,
    fansNotifications,
    fansSubscriptions,
    fansUserSettings,
    type FansBankTransferData,
} from '../../db/schema/fans.js';
import { users } from '../../db/schema/users.js';
import type { FansMediaStoragePort } from './ports.js';
import { fulfillFansCheckoutOrder } from './service.js';

/**
 * Cobros manuales directos al creador (estilo SimpleAgenda).
 * El dinero nunca pasa por SimpleFans: el fan paga por transferencia o por el
 * link de pago del creador, sube su comprobante y el creador confirma.
 */
export const MANUAL_PAYMENT_PROVIDERS = ['bank_transfer', 'payment_link'] as const;
export type FansManualPaymentProvider = (typeof MANUAL_PAYMENT_PROVIDERS)[number];

export function isManualPaymentProvider(value: unknown): value is FansManualPaymentProvider {
    return typeof value === 'string' && (MANUAL_PAYMENT_PROVIDERS as readonly string[]).includes(value);
}

export const MANUAL_PAYMENT_LABELS: Record<FansManualPaymentProvider, string> = {
    bank_transfer: 'Transferencia bancaria',
    payment_link: 'Link de pago',
};

// ─── Prepago (1, 3, 6, 12 meses) ─────────────────────────────────────────────

export const PREPAID_PERIOD_OPTIONS = [
    { months: 1, discountPct: 0 },
    { months: 3, discountPct: 10 },
    { months: 6, discountPct: 15 },
    { months: 12, discountPct: 20 },
] as const;

export type PrepaidQuote = {
    months: number;
    discountPct: number;
    totalAmount: number;
    billingPeriodDays: number;
};

/** Calcula el total de un prepago. Devuelve null si los meses no son válidos o el creador no ofrece prepago. */
export function quotePrepaidSubscription(input: {
    monthlyPrice: number;
    billingPeriodDays: number;
    months?: number | null;
    prepaidEnabled: boolean;
}): PrepaidQuote | null {
    const months = input.months ?? 1;
    const option = PREPAID_PERIOD_OPTIONS.find((o) => o.months === months);
    if (!option) return null;
    if (months > 1 && !input.prepaidEnabled) return null;
    const gross = Math.max(1, Math.round(input.monthlyPrice)) * months;
    const totalAmount = Math.max(1, Math.round(gross * (1 - option.discountPct / 100)));
    return {
        months,
        discountPct: option.discountPct,
        totalAmount,
        billingPeriodDays: Math.max(1, input.billingPeriodDays) * months,
    };
}

// ─── Configuración del creador ───────────────────────────────────────────────

const BANK_FIELD_LIMITS: Record<keyof FansBankTransferData, number> = {
    bank: 80,
    accountType: 40,
    accountNumber: 40,
    holderName: 120,
    holderRut: 20,
    holderEmail: 160,
    alias: 60,
    currency: 3,
};

export const BANK_ACCOUNT_CURRENCIES = ['USD', 'CLP', 'MXN', 'COP', 'ARS', 'BRL', 'PEN'] as const;
export type BankAccountCurrency = (typeof BANK_ACCOUNT_CURRENCIES)[number];

function isBankAccountCurrency(value: unknown): value is BankAccountCurrency {
    return typeof value === 'string' && (BANK_ACCOUNT_CURRENCIES as readonly string[]).includes(value);
}

export type ManualLocalAmount = {
    localAmount: number;
    localCurrency: BankAccountCurrency;
    fxRate: number;
    fxUpdatedAt: string;
};

/**
 * Monto aproximado que el fan debe transferir en la moneda de la cuenta del creador.
 * Null cuando la cuenta está en la misma moneda del precio (no hay conversión).
 */
export function quoteManualLocalAmount(input: {
    amount: number;
    currency: string;
    bankCurrency: string | null | undefined;
    rates: Partial<Record<string, number>>;
    fxUpdatedAt: string;
}): ManualLocalAmount | null {
    const target = input.bankCurrency;
    if (!isBankAccountCurrency(target) || target === input.currency) return null;
    const fromRate = input.rates[input.currency];
    const toRate = input.rates[target];
    if (!fromRate || !toRate || !(fromRate > 0) || !(toRate > 0)) return null;
    const raw = (input.amount / fromRate) * toRate;
    const noDecimals = target === 'CLP' || target === 'COP' || target === 'ARS';
    const localAmount = noDecimals ? Math.max(1, Math.round(raw)) : Math.max(0.01, Math.round(raw * 100) / 100);
    return { localAmount, localCurrency: target, fxRate: toRate / fromRate, fxUpdatedAt: input.fxUpdatedAt };
}

export function readManualLocalAmount(metadata: unknown): ManualLocalAmount | null {
    const meta = (metadata ?? {}) as Record<string, unknown>;
    if (typeof meta.localAmount !== 'number' || !isBankAccountCurrency(meta.localCurrency)) return null;
    return {
        localAmount: meta.localAmount,
        localCurrency: meta.localCurrency,
        fxRate: typeof meta.localFxRate === 'number' ? meta.localFxRate : 0,
        fxUpdatedAt: typeof meta.localFxUpdatedAt === 'string' ? meta.localFxUpdatedAt : '',
    };
}

export function normalizeBankTransferData(raw: unknown):
    | { ok: true; data: FansBankTransferData }
    | { ok: false; error: string } {
    if (!raw || typeof raw !== 'object') {
        return { ok: false, error: 'Completa los datos de transferencia.' };
    }
    const source = raw as Record<string, unknown>;
    const read = (key: keyof FansBankTransferData) => {
        const value = typeof source[key] === 'string' ? (source[key] as string).trim() : '';
        return value.slice(0, BANK_FIELD_LIMITS[key]);
    };
    const data: FansBankTransferData = {
        bank: read('bank'),
        accountType: read('accountType'),
        accountNumber: read('accountNumber'),
        holderName: read('holderName'),
        holderRut: read('holderRut'),
        holderEmail: read('holderEmail'),
    };
    const alias = read('alias');
    if (alias) data.alias = alias;
    const currency = read('currency').toUpperCase();
    data.currency = isBankAccountCurrency(currency) ? currency : 'USD';

    if (!data.bank || !data.accountType || !data.accountNumber || !data.holderName) {
        return { ok: false, error: 'Indica banco, tipo de cuenta, número de cuenta y titular.' };
    }
    if (data.holderEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(data.holderEmail)) {
        return { ok: false, error: 'El correo del titular no es válido.' };
    }
    return { ok: true, data };
}

export function normalizePaymentLinkUrl(raw: unknown):
    | { ok: true; url: string }
    | { ok: false; error: string } {
    const value = typeof raw === 'string' ? raw.trim() : '';
    if (!value) return { ok: false, error: 'Pega el link de pago que usas para cobrar.' };
    if (value.length > 500) return { ok: false, error: 'El link de pago es demasiado largo.' };
    try {
        const parsed = new URL(value);
        if (parsed.protocol !== 'https:') {
            return { ok: false, error: 'El link de pago debe comenzar con https://' };
        }
        return { ok: true, url: parsed.toString() };
    } catch {
        return { ok: false, error: 'El link de pago no es una dirección válida.' };
    }
}

/** Referencia corta que el fan escribe en el mensaje de la transferencia. */
export function buildManualPaymentReference(orderId: string): string {
    return `SF-${orderId.replace(/-/g, '').slice(0, 8).toUpperCase()}`;
}

// ─── Comprobante del fan ─────────────────────────────────────────────────────

export const PROOF_MAX_BYTES = 8 * 1024 * 1024;
export const PROOF_ALLOWED_MIME = ['image/jpeg', 'image/png', 'image/webp'] as const;

export async function submitManualPaymentProof(input: {
    db: DrizzleDb;
    media: FansMediaStoragePort;
    orderId: string;
    payerUserId: string;
    fileName: string;
    mimeType: string;
    buffer: Buffer;
}) {
    const { db } = input;
    if (!(PROOF_ALLOWED_MIME as readonly string[]).includes(input.mimeType)) {
        return { ok: false as const, status: 400, error: 'Sube una imagen JPG, PNG o WEBP del comprobante.' };
    }
    if (input.buffer.byteLength === 0 || input.buffer.byteLength > PROOF_MAX_BYTES) {
        return { ok: false as const, status: 400, error: 'El comprobante debe pesar menos de 8 MB.' };
    }

    const [order] = await db.select().from(fansCheckoutOrders).where(eq(fansCheckoutOrders.id, input.orderId)).limit(1);
    if (!order) return { ok: false as const, status: 404, error: 'Orden de pago no encontrada.' };
    if (order.payerUserId !== input.payerUserId) {
        return { ok: false as const, status: 403, error: 'No autorizado para esta orden.' };
    }
    if (!isManualPaymentProvider(order.provider)) {
        return { ok: false as const, status: 400, error: 'Esta orden no usa transferencia ni link de pago.' };
    }
    if (order.status !== 'pending') {
        return { ok: false as const, status: 409, error: 'Esta orden ya fue revisada por el creador.' };
    }
    if (!order.creatorProfileId) {
        return { ok: false as const, status: 400, error: 'La orden no tiene perfil creador asociado.' };
    }

    const saved = await input.media.savePrivateAsset({
        creatorProfileId: order.creatorProfileId,
        fileName: input.fileName || 'comprobante.jpg',
        mimeType: input.mimeType,
        mediaType: 'image',
        buffer: input.buffer,
    });

    const now = new Date();
    const [updated] = await db.update(fansCheckoutOrders).set({
        proofStorageKey: saved.storageKey,
        proofMimeType: saved.mimeType ?? input.mimeType,
        proofSubmittedAt: now,
        rejectionReason: null,
        updatedAt: now,
    }).where(and(
        eq(fansCheckoutOrders.id, order.id),
        eq(fansCheckoutOrders.status, 'pending'),
    )).returning();

    if (!updated) {
        return { ok: false as const, status: 409, error: 'Esta orden ya fue revisada por el creador.' };
    }

    const [creator] = await db
        .select({
            userId: fansCreatorProfiles.userId,
            handle: fansCreatorProfiles.handle,
            manualInstantAccess: fansCreatorProfiles.manualInstantAccess,
        })
        .from(fansCreatorProfiles)
        .where(eq(fansCreatorProfiles.id, order.creatorProfileId))
        .limit(1);

    // Pagos de planes a la plataforma: los revisa un admin desde SimpleAdmin, no el creador.
    if (isPlatformManualOrder(updated)) {
        return { ok: true as const, order: serializeManualOrderForFan(updated) };
    }

    let finalOrder = updated;
    if (creator?.manualInstantAccess && updated.orderKind === 'subscription') {
        finalOrder = (await grantProvisionalAccess(db, updated, now)) ?? updated;
    }
    const provisional = readProvisionalAccess(finalOrder.metadataJson);

    if (creator) {
        await db.insert(fansNotifications).values({
            userId: creator.userId,
            kind: 'payment_review',
            title: 'Pago por confirmar',
            body: provisional
                ? `Un fan subió su comprobante (${MANUAL_PAYMENT_LABELS[order.provider]}) y ya tiene acceso provisional. Confírmalo o recházalo.`
                : `Un fan subió su comprobante (${MANUAL_PAYMENT_LABELS[order.provider]}). Revísalo para darle acceso.`,
            href: '/studio?tab=wallet',
        });
    }

    return { ok: true as const, order: serializeManualOrderForFan(finalOrder) };
}

// ─── Acceso provisional ──────────────────────────────────────────────────────

/** Días de acceso provisional mientras el creador revisa el comprobante. */
export const PROVISIONAL_ACCESS_DAYS = 7;

type ProvisionalAccessSnapshot = {
    subscriptionId: string;
    created: boolean;
    prevExpiresAt: string | null;
    prevStatus: string | null;
    grantedUntil: string;
};

export function readProvisionalAccess(metadata: unknown): ProvisionalAccessSnapshot | null {
    const value = ((metadata ?? {}) as Record<string, unknown>).provisionalAccess;
    if (!value || typeof value !== 'object') return null;
    const snap = value as Record<string, unknown>;
    if (typeof snap.subscriptionId !== 'string' || typeof snap.grantedUntil !== 'string') return null;
    return {
        subscriptionId: snap.subscriptionId,
        created: snap.created === true,
        prevExpiresAt: typeof snap.prevExpiresAt === 'string' ? snap.prevExpiresAt : null,
        prevStatus: typeof snap.prevStatus === 'string' ? snap.prevStatus : null,
        grantedUntil: snap.grantedUntil,
    };
}

/** Fecha hasta la que se da acceso provisional (desde hoy o desde el vencimiento vigente). */
export function computeProvisionalUntil(prevExpiresAt: Date | null, now: Date): Date {
    const base = prevExpiresAt && prevExpiresAt > now ? prevExpiresAt : now;
    return new Date(base.getTime() + PROVISIONAL_ACCESS_DAYS * 86_400_000);
}

/**
 * Cómo queda la suscripción al deshacer el acceso provisional.
 * - Si nadie la tocó desde entonces: vuelve exactamente a como estaba.
 * - Si cambió (p. ej. el fan pagó por otro medio): solo se descuentan los días provisionales.
 */
export function computeRevertedSubscription(input: {
    snapshot: ProvisionalAccessSnapshot;
    currentExpiresAt: Date;
    currentStatus: string;
    now: Date;
}): { expiresAt: Date; status: string } {
    const { snapshot, currentExpiresAt, now } = input;
    const untouched = currentExpiresAt.getTime() === new Date(snapshot.grantedUntil).getTime();
    let expiresAt: Date;
    if (untouched) {
        expiresAt = snapshot.created || !snapshot.prevExpiresAt ? now : new Date(snapshot.prevExpiresAt);
    } else {
        expiresAt = new Date(currentExpiresAt.getTime() - PROVISIONAL_ACCESS_DAYS * 86_400_000);
    }
    if (expiresAt <= now) return { expiresAt: expiresAt < now ? expiresAt : now, status: 'expired' };
    const status = untouched && !snapshot.created && snapshot.prevStatus && snapshot.prevStatus !== 'active'
        ? snapshot.prevStatus
        : 'active';
    return { expiresAt, status };
}

async function recountActiveSubscribers(db: DrizzleDb, creatorProfileId: string, now: Date) {
    await db.update(fansCreatorProfiles).set({
        subscribersCount: sql`(
            SELECT count(*)::int FROM ${fansSubscriptions}
            WHERE ${fansSubscriptions.creatorProfileId} = ${creatorProfileId}
              AND ${fansSubscriptions.status} = 'active'
              AND ${fansSubscriptions.expiresAt} > ${now.toISOString()}::timestamptz
        )`,
        updatedAt: now,
    }).where(eq(fansCreatorProfiles.id, creatorProfileId));
}

async function grantProvisionalAccess(
    db: DrizzleDb,
    order: typeof fansCheckoutOrders.$inferSelect,
    now: Date,
): Promise<typeof fansCheckoutOrders.$inferSelect | null> {
    if (!order.creatorProfileId || readProvisionalAccess(order.metadataJson)) return null;
    const meta = (order.metadataJson ?? {}) as Record<string, unknown>;

    // Un solo acceso provisional a la vez por fan y creador (evita que se pisen al deshacerlos).
    const [otherProvisional] = await db.select({ id: fansCheckoutOrders.id }).from(fansCheckoutOrders).where(and(
        eq(fansCheckoutOrders.payerUserId, order.payerUserId),
        eq(fansCheckoutOrders.creatorProfileId, order.creatorProfileId),
        eq(fansCheckoutOrders.status, 'pending'),
        sql`${fansCheckoutOrders.id} <> ${order.id}`,
        sql`${fansCheckoutOrders.metadataJson} ? 'provisionalAccess'`,
    )).limit(1);
    if (otherProvisional) return null;
    const tierId = typeof meta.tierId === 'string' ? meta.tierId : null;
    const monthlyPrice = typeof meta.monthlyPrice === 'number' && meta.monthlyPrice > 0 ? Math.round(meta.monthlyPrice) : order.amount;

    const [existing] = await db.select().from(fansSubscriptions).where(and(
        eq(fansSubscriptions.fanUserId, order.payerUserId),
        eq(fansSubscriptions.creatorProfileId, order.creatorProfileId),
    )).limit(1);

    const grantedUntil = computeProvisionalUntil(existing?.expiresAt ?? null, now);
    let subscriptionId: string;
    if (existing) {
        subscriptionId = existing.id;
        await db.update(fansSubscriptions).set({
            status: 'active',
            tierId: tierId ?? existing.tierId,
            expiresAt: grantedUntil,
            updatedAt: now,
        }).where(eq(fansSubscriptions.id, existing.id));
    } else {
        const [created] = await db.insert(fansSubscriptions).values({
            fanUserId: order.payerUserId,
            creatorProfileId: order.creatorProfileId,
            tierId,
            status: 'active',
            priceAmount: monthlyPrice,
            currency: order.currency,
            paymentLane: order.provider,
            autoRenew: true,
            expiresAt: grantedUntil,
        }).returning({ id: fansSubscriptions.id });
        subscriptionId = created.id;
    }

    const snapshot: ProvisionalAccessSnapshot = {
        subscriptionId,
        created: !existing,
        prevExpiresAt: existing ? existing.expiresAt.toISOString() : null,
        prevStatus: existing ? existing.status : null,
        grantedUntil: grantedUntil.toISOString(),
    };
    const [withSnapshot] = await db.update(fansCheckoutOrders).set({
        metadataJson: { ...meta, provisionalAccess: snapshot },
        updatedAt: now,
    }).where(eq(fansCheckoutOrders.id, order.id)).returning();

    await recountActiveSubscribers(db, order.creatorProfileId, now);
    return withSnapshot ?? null;
}

/**
 * Deshace el acceso provisional: deja la suscripción como estaba antes del comprobante.
 * Se usa al rechazar (el fan pierde el acceso) y antes de confirmar (para no regalar
 * los días provisionales encima del período pagado).
 */
async function revertProvisionalAccess(
    db: DrizzleDb,
    order: typeof fansCheckoutOrders.$inferSelect,
    now: Date,
): Promise<boolean> {
    const snap = readProvisionalAccess(order.metadataJson);
    if (!snap || !order.creatorProfileId) return false;
    const [current] = await db.select().from(fansSubscriptions)
        .where(eq(fansSubscriptions.id, snap.subscriptionId)).limit(1);
    if (current) {
        const restored = computeRevertedSubscription({
            snapshot: snap,
            currentExpiresAt: current.expiresAt,
            currentStatus: current.status,
            now,
        });
        await db.update(fansSubscriptions).set({
            status: restored.status,
            expiresAt: restored.expiresAt,
            updatedAt: now,
        }).where(eq(fansSubscriptions.id, snap.subscriptionId));
    }
    const meta = { ...((order.metadataJson ?? {}) as Record<string, unknown>) };
    delete meta.provisionalAccess;
    meta.provisionalAccessReverted = now.toISOString();
    await db.update(fansCheckoutOrders).set({ metadataJson: meta, updatedAt: now })
        .where(eq(fansCheckoutOrders.id, order.id));
    await recountActiveSubscribers(db, order.creatorProfileId, now);
    return true;
}

export function serializeManualOrderForFan(order: typeof fansCheckoutOrders.$inferSelect) {
    return {
        id: order.id,
        provider: order.provider,
        status: order.status,
        amount: order.amount,
        currency: order.currency,
        reference: buildManualPaymentReference(order.id),
        local: readManualLocalAmount(order.metadataJson),
        provisionalUntil: readProvisionalAccess(order.metadataJson)?.grantedUntil ?? null,
        proofSubmittedAt: order.proofSubmittedAt,
        rejectionReason: order.rejectionReason,
        paidAt: order.paidAt,
    };
}

// ─── Revisión del creador ────────────────────────────────────────────────────

const PENDING_REVIEW_WINDOW_DAYS = 14;

const IS_PLATFORM_ORDER_SQL = sql`coalesce((${fansCheckoutOrders.metadataJson}->>'isPlatformOrder')::boolean, false)`;

/** Pagos de fans al creador (nunca incluye el pago de su propio plan). */
export function listManualPaymentsForCreator(db: DrizzleDb, creatorProfileId: string, now = new Date()) {
    return listManualPayments(db, { creatorProfileId }, now);
}

/** Pagos de planes por transferencia a la plataforma, para revisar en SimpleAdmin. */
export function listPlatformManualPayments(db: DrizzleDb, now = new Date()) {
    return listManualPayments(db, { platform: true }, now);
}

function describeManualOrder(orderKind: string, meta: Record<string, unknown>): string {
    if (typeof meta.tierName === 'string') return `Suscripción ${meta.tierName}`;
    if (orderKind === 'saas_plan' && typeof meta.planName === 'string') return `Plan SimpleFans ${meta.planName}`;
    if (orderKind === 'featured_boost') return 'Destacado en Explorar';
    return orderKind;
}

async function listManualPayments(
    db: DrizzleDb,
    scope: { creatorProfileId: string } | { platform: true },
    now: Date,
) {
    const since = new Date(now.getTime() - PENDING_REVIEW_WINDOW_DAYS * 86_400_000);
    const rows = await db
        .select({
            order: fansCheckoutOrders,
            payerName: users.name,
            payerEmail: users.email,
            creatorHandle: fansCreatorProfiles.handle,
        })
        .from(fansCheckoutOrders)
        .innerJoin(users, eq(users.id, fansCheckoutOrders.payerUserId))
        .leftJoin(fansCreatorProfiles, eq(fansCreatorProfiles.id, fansCheckoutOrders.creatorProfileId))
        .where(and(
            'platform' in scope
                ? sql`${IS_PLATFORM_ORDER_SQL} = true`
                : and(eq(fansCheckoutOrders.creatorProfileId, scope.creatorProfileId), sql`${IS_PLATFORM_ORDER_SQL} = false`),
            inArray(fansCheckoutOrders.provider, [...MANUAL_PAYMENT_PROVIDERS]),
            or(
                and(eq(fansCheckoutOrders.status, 'pending'), gte(fansCheckoutOrders.createdAt, since)),
                and(
                    inArray(fansCheckoutOrders.status, ['approved', 'declined']),
                    gte(fansCheckoutOrders.updatedAt, since),
                ),
            ),
        ))
        .orderBy(desc(fansCheckoutOrders.proofSubmittedAt), desc(fansCheckoutOrders.createdAt))
        .limit(100);

    return rows.map(({ order, payerName, payerEmail, creatorHandle }) => {
        const meta = (order.metadataJson ?? {}) as Record<string, unknown>;
        return {
            id: order.id,
            orderKind: order.orderKind,
            provider: order.provider,
            providerLabel: isManualPaymentProvider(order.provider) ? MANUAL_PAYMENT_LABELS[order.provider] : order.provider,
            status: order.status,
            amount: order.amount,
            currency: order.currency,
            reference: buildManualPaymentReference(order.id),
            local: readManualLocalAmount(meta),
            provisionalUntil: order.status === 'pending' ? (readProvisionalAccess(meta)?.grantedUntil ?? null) : null,
            payerName,
            payerEmail,
            creatorHandle: creatorHandle ?? null,
            title: describeManualOrder(order.orderKind, meta),
            prepaidMonths: typeof meta.prepaidMonths === 'number' ? meta.prepaidMonths : 1,
            hasProof: Boolean(order.proofStorageKey),
            proofSubmittedAt: order.proofSubmittedAt,
            rejectionReason: order.rejectionReason,
            reviewedAt: order.reviewedAt,
            createdAt: order.createdAt,
        };
    });
}

/** Pago a la plataforma (plan, destacado, perfil extra): lo confirma un admin de SimpleFans. */
export function isPlatformManualOrder(order: { metadataJson: unknown }): boolean {
    return ((order.metadataJson ?? {}) as Record<string, unknown>).isPlatformOrder === true;
}

export async function reviewManualPayment(input: {
    db: DrizzleDb;
    /** Perfil del creador que revisa. Omitir solo cuando revisa un admin de la plataforma. */
    creatorProfileId?: string;
    /** true = revisa un admin de SimpleFans (pagos de planes por transferencia). */
    asPlatformAdmin?: boolean;
    orderId: string;
    reviewerUserId: string;
    decision: 'approve' | 'reject';
    reason?: string | null;
}) {
    const { db } = input;
    if (!input.asPlatformAdmin && !input.creatorProfileId) {
        return { ok: false as const, status: 400, error: 'Falta el perfil del creador.' };
    }
    const [order] = await db.select().from(fansCheckoutOrders).where(and(
        eq(fansCheckoutOrders.id, input.orderId),
        input.creatorProfileId ? eq(fansCheckoutOrders.creatorProfileId, input.creatorProfileId) : undefined,
    )).limit(1);
    if (!order) return { ok: false as const, status: 404, error: 'Pago no encontrado.' };
    if (!isManualPaymentProvider(order.provider)) {
        return { ok: false as const, status: 400, error: 'Este pago se confirma automáticamente.' };
    }
    const platformOrder = isPlatformManualOrder(order);
    if (platformOrder !== Boolean(input.asPlatformAdmin)) {
        // Un creador nunca confirma el pago de su propio plan, y un admin no confirma pagos a creadores.
        return { ok: false as const, status: 404, error: 'Pago no encontrado.' };
    }
    if (order.status !== 'pending') {
        return { ok: false as const, status: 409, error: 'Este pago ya fue revisado.' };
    }

    const [creator] = order.creatorProfileId
        ? await db
            .select({ handle: fansCreatorProfiles.handle })
            .from(fansCreatorProfiles)
            .where(eq(fansCreatorProfiles.id, order.creatorProfileId))
            .limit(1)
        : [];
    const handle = creator?.handle ?? '';
    const now = new Date();

    if (input.decision === 'reject') {
        const reason = (input.reason ?? '').trim().slice(0, 300)
            || (platformOrder ? 'No encontramos el pago.' : 'El creador no encontró el pago.');
        const [declined] = await db.update(fansCheckoutOrders).set({
            status: 'declined',
            rejectionReason: reason,
            reviewedByUserId: input.reviewerUserId,
            reviewedAt: now,
            updatedAt: now,
        }).where(and(
            eq(fansCheckoutOrders.id, order.id),
            eq(fansCheckoutOrders.status, 'pending'),
        )).returning();
        if (!declined) return { ok: false as const, status: 409, error: 'Este pago ya fue revisado.' };

        const hadProvisional = await revertProvisionalAccess(db, declined, now);

        await db.insert(fansNotifications).values(platformOrder ? {
            userId: order.payerUserId,
            kind: 'payment_rejected',
            title: 'Pago de tu plan no confirmado',
            body: `SimpleFans no pudo confirmar tu transferencia: ${reason}`,
            href: '/studio?tab=wallet',
        } : {
            userId: order.payerUserId,
            actorHandle: handle || null,
            kind: 'payment_rejected',
            title: 'Pago no confirmado',
            body: hadProvisional
                ? `@${handle} no pudo confirmar tu pago y se retiró tu acceso provisional: ${reason}`
                : `@${handle} no pudo confirmar tu pago: ${reason}`,
            href: handle ? `/creador/${handle}` : '/',
        });
        return { ok: true as const, status: 'declined' as const };
    }

    // Los días provisionales no se suman al período pagado.
    await revertProvisionalAccess(db, order, now);

    const fulfilled = await fulfillFansCheckoutOrder(db, order.id, {
        providerReference: buildManualPaymentReference(order.id),
        paymentMethodLabel: MANUAL_PAYMENT_LABELS[order.provider],
    });
    if (!fulfilled.ok) return fulfilled;

    await db.update(fansCheckoutOrders).set({
        reviewedByUserId: input.reviewerUserId,
        reviewedAt: now,
        updatedAt: now,
    }).where(eq(fansCheckoutOrders.id, order.id));

    await db.insert(fansNotifications).values(platformOrder ? {
        userId: order.payerUserId,
        kind: 'payment_approved',
        title: 'Pago de tu plan confirmado',
        body: 'Confirmamos tu transferencia. Tu plan SimpleFans ya está activo.',
        href: '/studio?tab=wallet',
    } : {
        userId: order.payerUserId,
        actorHandle: handle || null,
        kind: 'payment_approved',
        title: 'Pago confirmado',
        body: `@${handle} confirmó tu pago. Ya tienes acceso.`,
        href: handle ? `/creador/${handle}` : '/',
    });
    return { ok: true as const, status: 'approved' as const };
}

// ─── Recordatorios de renovación y vencimiento ───────────────────────────────

export const RENEWAL_REMINDER_DAYS_BEFORE = 3;

export type RenewalReminderTarget = {
    subscriptionId: string;
    fanUserId: string;
    fanEmail: string;
    fanName: string;
    creatorHandle: string;
    creatorDisplayName: string;
    expiresAt: Date;
    priceAmount: number;
    currency: string;
    notifyBilling: boolean;
};

/**
 * Busca suscripciones que vencen dentro de RENEWAL_REMINDER_DAYS_BEFORE días y aún no
 * recibieron recordatorio para este período; crea el aviso en la app y delega el correo.
 */
export async function sendFansRenewalReminders(input: {
    db: DrizzleDb;
    now?: Date;
    sendEmail?: (target: RenewalReminderTarget) => Promise<void>;
}): Promise<number> {
    const { db } = input;
    const now = input.now ?? new Date();
    const windowEnd = new Date(now.getTime() + RENEWAL_REMINDER_DAYS_BEFORE * 86_400_000);
    // Un recordatorio por período: si el último aviso es anterior al inicio de esta ventana, toca otro.
    const periodCutoff = sql`${fansSubscriptions.expiresAt} - interval '${sql.raw(String(RENEWAL_REMINDER_DAYS_BEFORE + 1))} days'`;

    const rows = await db
        .select({
            sub: fansSubscriptions,
            fanEmail: users.email,
            fanName: users.name,
            creatorHandle: fansCreatorProfiles.handle,
            creatorDisplayName: fansCreatorProfiles.displayName,
            notifyBilling: fansUserSettings.notifyBilling,
        })
        .from(fansSubscriptions)
        .innerJoin(users, eq(users.id, fansSubscriptions.fanUserId))
        .innerJoin(fansCreatorProfiles, eq(fansCreatorProfiles.id, fansSubscriptions.creatorProfileId))
        .leftJoin(fansUserSettings, eq(fansUserSettings.userId, fansSubscriptions.fanUserId))
        .where(and(
            eq(fansSubscriptions.status, 'active'),
            eq(fansSubscriptions.autoRenew, true),
            gt(fansSubscriptions.expiresAt, now),
            lte(fansSubscriptions.expiresAt, windowEnd),
            or(
                isNull(fansSubscriptions.lastReminderSentAt),
                lt(fansSubscriptions.lastReminderSentAt, periodCutoff),
            ),
        ))
        .limit(500);

    let sent = 0;
    for (const row of rows) {
        const target: RenewalReminderTarget = {
            subscriptionId: row.sub.id,
            fanUserId: row.sub.fanUserId,
            fanEmail: row.fanEmail,
            fanName: row.fanName,
            creatorHandle: row.creatorHandle,
            creatorDisplayName: row.creatorDisplayName,
            expiresAt: row.sub.expiresAt,
            priceAmount: row.sub.priceAmount,
            currency: row.sub.currency,
            notifyBilling: row.notifyBilling ?? true,
        };

        const [claimed] = await db.update(fansSubscriptions)
            .set({ lastReminderSentAt: now })
            .where(and(
                eq(fansSubscriptions.id, row.sub.id),
                row.sub.lastReminderSentAt
                    ? eq(fansSubscriptions.lastReminderSentAt, row.sub.lastReminderSentAt)
                    : isNull(fansSubscriptions.lastReminderSentAt),
            ))
            .returning({ id: fansSubscriptions.id });
        if (!claimed) continue;

        await db.insert(fansNotifications).values({
            userId: target.fanUserId,
            actorHandle: target.creatorHandle,
            kind: 'renewal_reminder',
            title: 'Tu suscripción vence pronto',
            body: `Tu acceso a @${target.creatorHandle} vence el ${formatDateEs(target.expiresAt)}. Renueva para no perder el contenido.`,
            href: `/creador/${target.creatorHandle}?renovar=1`,
        });

        if (target.notifyBilling && input.sendEmail) {
            try {
                await input.sendEmail(target);
            } catch (error) {
                logger.error('[fans] renewal reminder email failed', error);
            }
        }
        sent += 1;
    }
    return sent;
}

/** Marca como vencidas las suscripciones expiradas y recalcula el contador de suscriptores. */
export async function expireFansSubscriptions(db: DrizzleDb, now = new Date()): Promise<number> {
    const expired = await db.update(fansSubscriptions)
        .set({ status: 'expired', updatedAt: now })
        .where(and(
            eq(fansSubscriptions.status, 'active'),
            lt(fansSubscriptions.expiresAt, now),
        ))
        .returning({ id: fansSubscriptions.id, creatorProfileId: fansSubscriptions.creatorProfileId, fanUserId: fansSubscriptions.fanUserId });

    if (expired.length === 0) return 0;

    const creatorIds = [...new Set(expired.map((row) => row.creatorProfileId))];
    for (const creatorId of creatorIds) {
        const [countRow] = await db
            .select({ count: sql<number>`count(*)::int` })
            .from(fansSubscriptions)
            .where(and(
                eq(fansSubscriptions.creatorProfileId, creatorId),
                eq(fansSubscriptions.status, 'active'),
                gt(fansSubscriptions.expiresAt, now),
            ));
        await db.update(fansCreatorProfiles)
            .set({ subscribersCount: countRow?.count ?? 0, updatedAt: now })
            .where(eq(fansCreatorProfiles.id, creatorId));
    }

    const handles = await db
        .select({ id: fansCreatorProfiles.id, handle: fansCreatorProfiles.handle })
        .from(fansCreatorProfiles)
        .where(inArray(fansCreatorProfiles.id, creatorIds));
    const handleById = new Map(handles.map((row) => [row.id, row.handle]));
    await db.insert(fansNotifications).values(expired.map((row) => {
        const handle = handleById.get(row.creatorProfileId) ?? '';
        return {
            userId: row.fanUserId,
            actorHandle: handle || null,
            kind: 'subscription_expired',
            title: 'Tu suscripción venció',
            body: `Tu acceso a @${handle} terminó. Renueva cuando quieras para volver a ver su contenido.`,
            href: handle ? `/creador/${handle}?renovar=1` : '/',
        };
    }));

    return expired.length;
}

export function formatDateEs(date: Date): string {
    return new Intl.DateTimeFormat('es-CL', { day: 'numeric', month: 'long', timeZone: 'America/Santiago' }).format(date);
}
