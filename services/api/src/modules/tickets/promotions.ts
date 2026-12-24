import { and, desc, eq, inArray, sql } from 'drizzle-orm';
import { db } from '../../db/index.js';
import { ticketCoupons, ticketEvents, ticketOrderItems, ticketOrders, ticketPromoters, ticketTypes } from '../../db/schema/tickets.js';
import { assertTicketPlanAllows } from './billing.js';
import { PAID_ORDER_STATUSES, resolveTicketTypePrice } from './pricing.js';
import { logTicketAudit, TicketDomainError } from './utils.js';
import type {
    CreateTicketCouponInput,
    CreateTicketPromoterInput,
    TicketCouponDiscountType,
    TicketCouponPreviewResponse,
    TicketCouponView,
    TicketPromoterCommissionType,
    TicketPromoterView,
    UpdateTicketCouponInput,
    UpdateTicketPromoterInput,
} from '@simple/types';

export function normalizeCouponCode(code: string): string {
    return code
        .trim()
        .toUpperCase()
        .replace(/[^A-Z0-9_-]/g, '');
}

export function calculateCouponDiscount(input: {
    subtotalAmount: number;
    applicableSubtotalAmount: number;
    discountType: TicketCouponDiscountType;
    discountValue: number;
}): number {
    const cap = Math.max(0, Math.min(input.subtotalAmount, input.applicableSubtotalAmount));
    if (cap <= 0 || input.discountValue <= 0) return 0;

    if (input.discountType === 'percent') {
        const pct = Math.max(0, Math.min(100, input.discountValue));
        return Math.min(cap, Math.round((cap * pct) / 100));
    }

    return Math.min(cap, Math.round(input.discountValue));
}

function mapCouponToView(
    row: typeof ticketCoupons.$inferSelect,
    eventTitle: string | null,
): TicketCouponView {
    return {
        id: row.id,
        eventId: row.eventId ?? null,
        eventTitle,
        code: row.code,
        description: row.description ?? null,
        discountType: row.discountType as TicketCouponDiscountType,
        discountValue: row.discountValue,
        maxUses: row.maxUses ?? null,
        usedCount: row.usedCount,
        minOrderAmount: row.minOrderAmount,
        applicableTicketTypeIds: Array.isArray(row.applicableTicketTypeIds) ? row.applicableTicketTypeIds : [],
        startsAt: row.startsAt ? row.startsAt.toISOString() : null,
        endsAt: row.endsAt ? row.endsAt.toISOString() : null,
        isActive: row.isActive,
        createdAt: row.createdAt.toISOString(),
    };
}

export async function listOrganizerCoupons(accountId: string, eventId?: string | null): Promise<TicketCouponView[]> {
    const conditions = [eq(ticketCoupons.accountId, accountId)];
    if (eventId) {
        conditions.push(eq(ticketCoupons.eventId, eventId));
    }

    const rows = await db.select({
        coupon: ticketCoupons,
        eventTitle: ticketEvents.title,
    })
        .from(ticketCoupons)
        .leftJoin(ticketEvents, eq(ticketCoupons.eventId, ticketEvents.id))
        .where(and(...conditions))
        .orderBy(desc(ticketCoupons.createdAt));

    return rows.map((row) => mapCouponToView(row.coupon, row.eventTitle ?? null));
}

export async function createOrganizerCoupon(
    accountId: string,
    actorUserId: string,
    input: CreateTicketCouponInput,
): Promise<TicketCouponView> {
    await assertTicketPlanAllows(accountId, { kind: 'create_coupon' });
    const code = normalizeCouponCode(input.code);
    if (code.length < 3 || code.length > 40) {
        throw new TicketDomainError('El código del cupón debe tener entre 3 y 40 caracteres alfanuméricos.', 'INVALID_COUPON_CODE', 400);
    }

    if (input.discountType === 'percent' && (input.discountValue < 1 || input.discountValue > 100)) {
        throw new TicketDomainError('El descuento porcentual debe estar entre 1% y 100%.', 'INVALID_DISCOUNT_VALUE', 400);
    }
    if (input.discountType === 'fixed' && input.discountValue < 1) {
        throw new TicketDomainError('El descuento fijo debe ser mayor a $0.', 'INVALID_DISCOUNT_VALUE', 400);
    }

    const scopedEventId = input.eventId?.trim() || null;
    let eventTitle: string | null = null;
    if (scopedEventId) {
        const [ev] = await db.select({ id: ticketEvents.id, title: ticketEvents.title })
            .from(ticketEvents)
            .where(and(eq(ticketEvents.id, scopedEventId), eq(ticketEvents.accountId, accountId)))
            .limit(1);
        if (!ev) {
            throw new TicketDomainError('Evento no encontrado.', 'EVENT_NOT_FOUND', 404);
        }
        eventTitle = ev.title;
    }

    const [dup] = await db.select({ id: ticketCoupons.id })
        .from(ticketCoupons)
        .where(and(
            eq(ticketCoupons.accountId, accountId),
            sql`lower(${ticketCoupons.code}) = ${code.toLowerCase()}`,
        ))
        .limit(1);
    if (dup) {
        throw new TicketDomainError(`Ya existe un cupón con el código ${code}.`, 'DUPLICATE_COUPON_CODE', 409);
    }

    const startsAt = input.startsAt ? new Date(input.startsAt) : null;
    const endsAt = input.endsAt ? new Date(input.endsAt) : null;
    if (startsAt && endsAt && endsAt <= startsAt) {
        throw new TicketDomainError('La fecha de término del cupón debe ser posterior al inicio.', 'INVALID_COUPON_DATES', 400);
    }

    const [inserted] = await db.insert(ticketCoupons).values({
        accountId,
        eventId: scopedEventId,
        code,
        description: input.description?.trim() || null,
        discountType: input.discountType,
        discountValue: Math.round(input.discountValue),
        maxUses: input.maxUses != null ? Math.max(1, Math.round(input.maxUses)) : null,
        minOrderAmount: input.minOrderAmount != null ? Math.max(0, Math.round(input.minOrderAmount)) : 0,
        applicableTicketTypeIds: input.applicableTicketTypeIds ?? [],
        startsAt,
        endsAt,
        isActive: input.isActive ?? true,
    }).returning();

    await logTicketAudit({
        accountId,
        eventId: scopedEventId,
        actorUserId,
        entityType: 'coupon',
        entityId: inserted!.id,
        action: 'create',
        metadata: { code: inserted!.code, discountType: inserted!.discountType, discountValue: inserted!.discountValue },
    });

    return mapCouponToView(inserted!, eventTitle);
}

export async function updateOrganizerCoupon(
    accountId: string,
    actorUserId: string,
    couponId: string,
    input: UpdateTicketCouponInput,
): Promise<TicketCouponView> {
    const [existing] = await db.select()
        .from(ticketCoupons)
        .where(and(eq(ticketCoupons.id, couponId), eq(ticketCoupons.accountId, accountId)))
        .limit(1);
    if (!existing) {
        throw new TicketDomainError('Cupón no encontrado.', 'COUPON_NOT_FOUND', 404);
    }

    const nextCode = input.code !== undefined ? normalizeCouponCode(input.code) : existing.code;
    if (nextCode.length < 3 || nextCode.length > 40) {
        throw new TicketDomainError('Código de cupón inválido.', 'INVALID_COUPON_CODE', 400);
    }
    const nextType = (input.discountType ?? existing.discountType) as TicketCouponDiscountType;
    const nextValue = input.discountValue !== undefined ? Math.round(input.discountValue) : existing.discountValue;
    if (nextType === 'percent' && (nextValue < 1 || nextValue > 100)) {
        throw new TicketDomainError('El porcentaje debe estar entre 1 y 100.', 'INVALID_DISCOUNT_VALUE', 400);
    }
    if (nextType === 'fixed' && nextValue < 1) {
        throw new TicketDomainError('El descuento fijo debe ser mayor a $0.', 'INVALID_DISCOUNT_VALUE', 400);
    }

    const [updated] = await db.update(ticketCoupons).set({
        code: nextCode,
        description: input.description !== undefined ? input.description?.trim() || null : existing.description,
        discountType: nextType,
        discountValue: nextValue,
        maxUses: input.maxUses !== undefined ? (input.maxUses != null ? Math.max(1, Math.round(input.maxUses)) : null) : existing.maxUses,
        minOrderAmount: input.minOrderAmount !== undefined ? Math.max(0, Math.round(input.minOrderAmount)) : existing.minOrderAmount,
        applicableTicketTypeIds: input.applicableTicketTypeIds !== undefined ? input.applicableTicketTypeIds : existing.applicableTicketTypeIds,
        startsAt: input.startsAt !== undefined ? (input.startsAt ? new Date(input.startsAt) : null) : existing.startsAt,
        endsAt: input.endsAt !== undefined ? (input.endsAt ? new Date(input.endsAt) : null) : existing.endsAt,
        isActive: input.isActive !== undefined ? Boolean(input.isActive) : existing.isActive,
        updatedAt: new Date(),
    }).where(eq(ticketCoupons.id, existing.id)).returning();

    let eventTitle: string | null = null;
    if (updated!.eventId) {
        const [ev] = await db.select({ title: ticketEvents.title }).from(ticketEvents).where(eq(ticketEvents.id, updated!.eventId)).limit(1);
        eventTitle = ev?.title ?? null;
    }

    await logTicketAudit({
        accountId,
        eventId: updated!.eventId,
        actorUserId,
        entityType: 'coupon',
        entityId: updated!.id,
        action: 'update',
        metadata: { code: updated!.code, isActive: updated!.isActive },
    });

    return mapCouponToView(updated!, eventTitle);
}

export async function deleteOrganizerCoupon(accountId: string, actorUserId: string, couponId: string): Promise<{ ok: true }> {
    const [existing] = await db.select()
        .from(ticketCoupons)
        .where(and(eq(ticketCoupons.id, couponId), eq(ticketCoupons.accountId, accountId)))
        .limit(1);
    if (!existing) {
        throw new TicketDomainError('Cupón no encontrado.', 'COUPON_NOT_FOUND', 404);
    }

    if (existing.usedCount > 0) {
        await db.update(ticketCoupons).set({ isActive: false, updatedAt: new Date() }).where(eq(ticketCoupons.id, existing.id));
    } else {
        await db.delete(ticketCoupons).where(eq(ticketCoupons.id, existing.id));
    }

    await logTicketAudit({
        accountId,
        eventId: existing.eventId,
        actorUserId,
        entityType: 'coupon',
        entityId: existing.id,
        action: existing.usedCount > 0 ? 'deactivate' : 'delete',
        metadata: { code: existing.code },
    });

    return { ok: true };
}

export async function resolveAndApplyCouponTx(
    txOrDb: any,
    input: {
        accountId: string;
        eventId: string;
        couponCode: string;
        items: Array<{ ticketTypeId: string; subtotal: number }>;
        lockForUpdate?: boolean;
    },
): Promise<{
    coupon: typeof ticketCoupons.$inferSelect;
    subtotalAmount: number;
    discountAmount: number;
    totalAmount: number;
}> {
    const cleanCode = normalizeCouponCode(input.couponCode).toLowerCase();
    if (!cleanCode) {
        throw new TicketDomainError('Ingresa un código de descuento válido.', 'INVALID_COUPON', 400);
    }

    const baseQuery = txOrDb.select()
        .from(ticketCoupons)
        .where(and(
            eq(ticketCoupons.accountId, input.accountId),
            sql`lower(${ticketCoupons.code}) = ${cleanCode}`,
            eq(ticketCoupons.isActive, true),
        ))
        .limit(1);

    const rows: Array<typeof ticketCoupons.$inferSelect> = input.lockForUpdate && typeof baseQuery.for === 'function'
        ? await baseQuery.for('update')
        : await baseQuery;

    const coupon = rows[0];
    const now = new Date();
    if (!coupon || (coupon.eventId && coupon.eventId !== input.eventId)) {
        throw new TicketDomainError('El código de descuento no es válido para este evento.', 'INVALID_COUPON', 400);
    }
    if ((coupon.startsAt && coupon.startsAt > now) || (coupon.endsAt && coupon.endsAt <= now)) {
        throw new TicketDomainError('Este cupón ya expiró o aún no está vigente.', 'EXPIRED_COUPON', 400);
    }
    if (coupon.maxUses != null && coupon.usedCount >= coupon.maxUses) {
        throw new TicketDomainError('Este cupón alcanzó su límite de usos.', 'COUPON_EXHAUSTED', 400);
    }

    const subtotalAmount = input.items.reduce((sum, item) => sum + item.subtotal, 0);
    if (subtotalAmount < coupon.minOrderAmount) {
        throw new TicketDomainError(
            `Este cupón requiere una compra mínima de $${coupon.minOrderAmount.toLocaleString('es-CL')}.`,
            'COUPON_MIN_AMOUNT',
            400,
        );
    }

    const restrictedIds = Array.isArray(coupon.applicableTicketTypeIds) ? coupon.applicableTicketTypeIds : [];
    const applicableSubtotal = restrictedIds.length > 0
        ? input.items
            .filter((item) => restrictedIds.includes(item.ticketTypeId))
            .reduce((sum, item) => sum + item.subtotal, 0)
        : subtotalAmount;

    if (restrictedIds.length > 0 && applicableSubtotal <= 0) {
        throw new TicketDomainError('Este cupón no aplica a los tipos de entrada seleccionados.', 'COUPON_NOT_APPLICABLE', 400);
    }

    const discountAmount = calculateCouponDiscount({
        subtotalAmount,
        applicableSubtotalAmount: applicableSubtotal,
        discountType: coupon.discountType as TicketCouponDiscountType,
        discountValue: coupon.discountValue,
    });

    return {
        coupon,
        subtotalAmount,
        discountAmount,
        totalAmount: Math.max(0, subtotalAmount - discountAmount),
    };
}

export async function previewPublicEventCoupon(input: {
    slug: string;
    couponCode: string;
    items: Array<{ ticketTypeId: string; quantity: number }>;
}): Promise<TicketCouponPreviewResponse> {
    const [event] = await db.select()
        .from(ticketEvents)
        .where(and(
            eq(ticketEvents.slug, input.slug.trim().toLowerCase()),
            inArray(ticketEvents.status, ['published', 'sales_paused', 'sold_out']),
        ))
        .limit(1);
    if (!event) {
        throw new TicketDomainError('Evento no encontrado.', 'EVENT_NOT_FOUND', 404);
    }

    const typeIds = [...new Set(input.items.filter((i) => i.quantity > 0).map((i) => i.ticketTypeId))];
    if (typeIds.length === 0) {
        throw new TicketDomainError('Selecciona al menos una entrada antes de aplicar un cupón.', 'EMPTY_ITEMS', 400);
    }

    const typeRows = await db.select()
        .from(ticketTypes)
        .where(and(eq(ticketTypes.eventId, event.id), inArray(ticketTypes.id, typeIds)));
    const typeMap = new Map(typeRows.map((t) => [t.id, t]));

    const pricedItems: Array<{ ticketTypeId: string; subtotal: number }> = [];
    for (const item of input.items) {
        if (item.quantity <= 0) continue;
        const t = typeMap.get(item.ticketTypeId);
        if (!t) {
            throw new TicketDomainError('Tipo de entrada no válido.', 'TICKET_TYPE_NOT_FOUND', 404);
        }
        pricedItems.push({
            ticketTypeId: t.id,
            subtotal: resolveTicketTypePrice(t).price * item.quantity,
        });
    }

    const resolved = await resolveAndApplyCouponTx(db, {
        accountId: event.accountId,
        eventId: event.id,
        couponCode: input.couponCode,
        items: pricedItems,
        lockForUpdate: false,
    });

    return {
        ok: true,
        code: resolved.coupon.code,
        discountType: resolved.coupon.discountType as TicketCouponDiscountType,
        discountValue: resolved.coupon.discountValue,
        subtotalAmount: resolved.subtotalAmount,
        discountAmount: resolved.discountAmount,
        totalAmount: resolved.totalAmount,
        description: resolved.coupon.description ?? null,
    };
}

// ── Promotores y enlaces de atribución ───────────────────────────────────────

export function normalizePromoterCode(code: string): string {
    return code
        .trim()
        .toUpperCase()
        .replace(/[^A-Z0-9_-]/g, '');
}

export function calculatePromoterCommission(input: {
    ordersCount: number;
    ticketsSold: number;
    revenueGenerated: number;
    commissionType: TicketPromoterCommissionType | null;
    commissionValue: number;
}): number {
    if (!input.commissionType || input.commissionValue <= 0) return 0;
    if (input.commissionType === 'percent') {
        const pct = Math.max(0, Math.min(100, input.commissionValue));
        return Math.round((input.revenueGenerated * pct) / 100);
    }
    return Math.max(0, Math.round(input.commissionValue)) * Math.max(0, input.ticketsSold);
}

function encodePromoterMeta(commissionType: TicketPromoterCommissionType | null, commissionValue: number): string | null {
    if (!commissionType || commissionValue <= 0) return null;
    return JSON.stringify({ commissionType, commissionValue: Math.round(commissionValue) });
}

export function decodePromoterMeta(notes: string | null | undefined): {
    commissionType: TicketPromoterCommissionType | null;
    commissionValue: number;
} {
    if (!notes) return { commissionType: null, commissionValue: 0 };
    try {
        const parsed = JSON.parse(notes) as { commissionType?: string; commissionValue?: unknown };
        if (parsed && (parsed.commissionType === 'percent' || parsed.commissionType === 'fixed')) {
            return {
                commissionType: parsed.commissionType,
                commissionValue: Math.max(0, Math.round(Number(parsed.commissionValue) || 0)),
            };
        }
    } catch {
        // Texto libre heredado en notes
    }
    return { commissionType: null, commissionValue: 0 };
}

export async function listOrganizerPromoters(accountId: string, eventId?: string | null): Promise<TicketPromoterView[]> {
    const conditions = [eq(ticketPromoters.accountId, accountId)];
    if (eventId) conditions.push(eq(ticketPromoters.eventId, eventId));

    const rows = await db.select({
        promoter: ticketPromoters,
        eventTitle: ticketEvents.title,
        eventSlug: ticketEvents.slug,
    })
        .from(ticketPromoters)
        .innerJoin(ticketEvents, eq(ticketPromoters.eventId, ticketEvents.id))
        .where(and(...conditions))
        .orderBy(desc(ticketPromoters.createdAt));

    if (rows.length === 0) return [];
    const promoterIds = rows.map((r) => r.promoter.id);

    const attributedOrders = await db.select({
        id: ticketOrders.id,
        promoterId: ticketOrders.promoterId,
        totalAmount: ticketOrders.totalAmount,
    })
        .from(ticketOrders)
        .where(and(
            eq(ticketOrders.accountId, accountId),
            inArray(ticketOrders.status, PAID_ORDER_STATUSES),
            inArray(ticketOrders.promoterId, promoterIds),
        ));

    const orderIds = attributedOrders.map((o) => o.id);
    const items = orderIds.length > 0
        ? await db.select({ orderId: ticketOrderItems.orderId, qty: ticketOrderItems.quantity })
            .from(ticketOrderItems)
            .where(inArray(ticketOrderItems.orderId, orderIds))
        : [];

    const qtyByOrder = new Map<string, number>();
    for (const item of items) {
        qtyByOrder.set(item.orderId, (qtyByOrder.get(item.orderId) ?? 0) + item.qty);
    }

    const statsByPromoter = new Map<string, { orders: number; tickets: number; revenue: number }>();
    for (const order of attributedOrders) {
        if (!order.promoterId) continue;
        const curr = statsByPromoter.get(order.promoterId) ?? { orders: 0, tickets: 0, revenue: 0 };
        curr.orders += 1;
        curr.tickets += qtyByOrder.get(order.id) ?? 0;
        curr.revenue += order.totalAmount;
        statsByPromoter.set(order.promoterId, curr);
    }

    return rows.map(({ promoter, eventTitle, eventSlug }) => {
        const meta = decodePromoterMeta(promoter.notes);
        const stat = statsByPromoter.get(promoter.id) ?? { orders: 0, tickets: 0, revenue: 0 };
        return {
            id: promoter.id,
            eventId: promoter.eventId,
            eventTitle,
            eventSlug,
            name: promoter.name,
            email: promoter.email ?? null,
            code: promoter.code,
            commissionType: meta.commissionType,
            commissionValue: meta.commissionValue,
            isActive: promoter.isActive,
            ordersCount: stat.orders,
            ticketsSold: stat.tickets,
            revenueGenerated: stat.revenue,
            estimatedCommission: calculatePromoterCommission({
                ordersCount: stat.orders,
                ticketsSold: stat.tickets,
                revenueGenerated: stat.revenue,
                commissionType: meta.commissionType,
                commissionValue: meta.commissionValue,
            }),
            createdAt: promoter.createdAt.toISOString(),
        };
    });
}

export async function createOrganizerPromoter(
    accountId: string,
    actorUserId: string,
    input: CreateTicketPromoterInput,
): Promise<TicketPromoterView> {
    await assertTicketPlanAllows(accountId, { kind: 'create_promoter' });

    const code = normalizePromoterCode(input.code);
    if (code.length < 2 || code.length > 40) {
        throw new TicketDomainError('El código del promotor debe tener entre 2 y 40 caracteres.', 'INVALID_PROMOTER_CODE', 400);
    }

    const [event] = await db.select()
        .from(ticketEvents)
        .where(and(eq(ticketEvents.id, input.eventId), eq(ticketEvents.accountId, accountId)))
        .limit(1);
    if (!event) {
        throw new TicketDomainError('Evento no encontrado.', 'EVENT_NOT_FOUND', 404);
    }

    const [dup] = await db.select({ id: ticketPromoters.id })
        .from(ticketPromoters)
        .where(and(
            eq(ticketPromoters.eventId, event.id),
            sql`lower(${ticketPromoters.code}) = ${code.toLowerCase()}`,
        ))
        .limit(1);
    if (dup) {
        throw new TicketDomainError(`Ya existe un promotor con código ${code} en este evento.`, 'DUPLICATE_PROMOTER_CODE', 409);
    }

    const commType = input.commissionType ?? null;
    const commVal = commType ? Math.max(0, Math.round(input.commissionValue ?? 0)) : 0;

    const [inserted] = await db.insert(ticketPromoters).values({
        accountId,
        eventId: event.id,
        name: input.name.trim(),
        email: input.email?.trim().toLowerCase() || null,
        code,
        notes: encodePromoterMeta(commType, commVal),
        isActive: input.isActive ?? true,
    }).returning();

    await logTicketAudit({
        accountId,
        eventId: event.id,
        actorUserId,
        entityType: 'promoter',
        entityId: inserted!.id,
        action: 'create',
        metadata: { code, name: inserted!.name },
    });

    return {
        id: inserted!.id,
        eventId: event.id,
        eventTitle: event.title,
        eventSlug: event.slug,
        name: inserted!.name,
        email: inserted!.email ?? null,
        code: inserted!.code,
        commissionType: commType,
        commissionValue: commVal,
        isActive: inserted!.isActive,
        ordersCount: 0,
        ticketsSold: 0,
        revenueGenerated: 0,
        estimatedCommission: 0,
        createdAt: inserted!.createdAt.toISOString(),
    };
}

export async function updateOrganizerPromoter(
    accountId: string,
    actorUserId: string,
    promoterId: string,
    input: UpdateTicketPromoterInput,
): Promise<TicketPromoterView> {
    const [existing] = await db.select()
        .from(ticketPromoters)
        .where(and(eq(ticketPromoters.id, promoterId), eq(ticketPromoters.accountId, accountId)))
        .limit(1);
    if (!existing) {
        throw new TicketDomainError('Promotor no encontrado.', 'PROMOTER_NOT_FOUND', 404);
    }

    const prevMeta = decodePromoterMeta(existing.notes);
    const nextType = input.commissionType !== undefined ? input.commissionType : prevMeta.commissionType;
    const nextVal = input.commissionValue !== undefined ? Math.max(0, Math.round(input.commissionValue)) : prevMeta.commissionValue;
    const nextCode = input.code !== undefined ? normalizePromoterCode(input.code) : existing.code;

    await db.update(ticketPromoters).set({
        ...(input.name !== undefined ? { name: input.name.trim() } : {}),
        ...(input.email !== undefined ? { email: input.email?.trim().toLowerCase() || null } : {}),
        code: nextCode,
        notes: encodePromoterMeta(nextType, nextVal),
        ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
    }).where(eq(ticketPromoters.id, existing.id));

    await logTicketAudit({
        accountId,
        eventId: existing.eventId,
        actorUserId,
        entityType: 'promoter',
        entityId: existing.id,
        action: 'update',
        metadata: { code: nextCode, isActive: input.isActive ?? existing.isActive },
    });

    const list = await listOrganizerPromoters(accountId, existing.eventId);
    const found = list.find((p) => p.id === existing.id);
    if (!found) throw new TicketDomainError('Promotor no encontrado.', 'PROMOTER_NOT_FOUND', 404);
    return found;
}

export async function deleteOrganizerPromoter(
    accountId: string,
    actorUserId: string,
    promoterId: string,
): Promise<{ ok: true }> {
    const [deleted] = await db.delete(ticketPromoters)
        .where(and(eq(ticketPromoters.id, promoterId), eq(ticketPromoters.accountId, accountId)))
        .returning();
    if (!deleted) {
        throw new TicketDomainError('Promotor no encontrado.', 'PROMOTER_NOT_FOUND', 404);
    }
    await logTicketAudit({
        accountId,
        eventId: deleted.eventId,
        actorUserId,
        entityType: 'promoter',
        entityId: deleted.id,
        action: 'delete',
        metadata: { code: deleted.code },
    });
    return { ok: true };
}
