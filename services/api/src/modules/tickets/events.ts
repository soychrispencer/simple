import { likeContains } from '../../lib/like-pattern.js';
import { logger } from '@simple/logger';
import { and, asc, desc, eq, gte, ilike, inArray, lte, ne, or, sql } from 'drizzle-orm';
import { db } from '../../db/index.js';
import {
    ticketAccessPoints,
    ticketAddons,
    ticketEvents,
    ticketOrders,
    ticketOrganizers,
    ticketTypes,
    ticketVenues,
} from '../../db/schema/tickets.js';
import {
    ensureDefaultTicketOrganizer,
    listAccountOrganizers,
    mapOrganizerToView,
} from './organizers.js';
import { assertTicketPlanAllows } from './billing.js';
import { announceNewEvent } from './campaigns.js';
import { queueEventNotice } from './deliveries.js';
import {
    assertModernTypesValid,
    attachEventExtras,
    hashInviteCode,
    isInviteLocked,
    normalizeModernTypeFields,
    resolveCodeOnlyUnlock,
    toPublicEventView,
} from './event-config.js';
import { PAID_ORDER_STATUSES, resolveEventSettings, resolveTicketTypePrice } from './pricing.js';
import { getEventSeatMap, saveEventSeatMap } from './seatmaps-and-waitlist.js';
import { generatePublicCode, logTicketAudit, slugifyTicketText, TicketDomainError, formatEventDateCl } from './utils.js';
import type {
    CreateTicketEventInput,
    TicketEventStatus,
    TicketEventView,
    TicketTicketTypeInput,
    TicketTicketTypeView,
    UpdateTicketEventInput,
} from '@simple/types';

export { TicketDomainError };

function mapTicketTypeToView(row: typeof ticketTypes.$inferSelect): TicketTicketTypeView {
    const available = Math.max(0, row.quota - row.soldCount - row.reservedCount);
    const current = resolveTicketTypePrice(row);
    return {
        id: row.id,
        name: row.name,
        description: row.description,
        kind: row.kind as TicketTicketTypeView['kind'],
        price: current.price,
        basePrice: row.priceAmount,
        pricePhases: row.pricePhases ?? [],
        currentPhase: current.phase,
        admitsPerUnit: row.admitsPerUnit ?? 1,
        flexiblePrice: row.flexiblePrice ?? false,
        requiresApproval: row.requiresApproval ?? false,
        quantity: row.quota,
        sold: row.soldCount,
        reserved: row.reservedCount,
        available,
        minPerOrder: row.minPerOrder,
        maxPerOrder: row.maxPerOrder,
        salesStartAt: row.salesStartAt ? row.salesStartAt.toISOString() : null,
        salesEndAt: row.salesEndAt ? row.salesEndAt.toISOString() : null,
        visibility: row.visibility as TicketTicketTypeView['visibility'],
        sortOrder: row.sortOrder,
        isActive: row.isActive,
    };
}

export function mapEventToView(
    eventRow: typeof ticketEvents.$inferSelect,
    typeRows: Array<typeof ticketTypes.$inferSelect>,
    organizerRow?: typeof ticketOrganizers.$inferSelect | null,
    grossSalesOverride?: number,
): TicketEventView {
    const sortedTypes = [...typeRows].sort((a, b) => a.sortOrder - b.sortOrder);
    const ticketsSold = sortedTypes.reduce((sum, t) => sum + t.soldCount, 0);
    const grossSales = grossSalesOverride ?? sortedTypes.reduce((sum, t) => sum + t.soldCount * t.priceAmount, 0);

    return {
        id: eventRow.id,
        slug: eventRow.slug,
        title: eventRow.title,
        description: eventRow.description,
        attendeeInfo: eventRow.attendeeInfo,
        refundPolicyText: eventRow.refundPolicyText,
        status: eventRow.status as TicketEventStatus,
        visibility: eventRow.visibility as TicketEventView['visibility'],
        modality: eventRow.modality as TicketEventView['modality'],
        coverImageUrl: eventRow.coverImageUrl,
        secondaryImageUrl: eventRow.secondaryImageUrl,
        galleryImageUrls: eventRow.galleryImageUrls ?? [],
        startsAt: eventRow.startsAt.toISOString(),
        endsAt: eventRow.endsAt.toISOString(),
        timezone: eventRow.timezone,
        salesStartAt: eventRow.salesStartAt ? eventRow.salesStartAt.toISOString() : null,
        salesEndAt: eventRow.salesEndAt ? eventRow.salesEndAt.toISOString() : null,
        venueName: eventRow.venueName,
        venueAddress: eventRow.venueAddress,
        venueCommune: eventRow.venueCommune,
        venueRegion: eventRow.venueRegion,
        capacity: eventRow.totalCapacity,
        maxTicketsPerOrder: eventRow.maxTicketsPerOrder,
        minAge: eventRow.minAge,
        categories: eventRow.categories ?? [eventRow.category],
        currency: eventRow.currency,
        onlineAccessMode: eventRow.onlineAccessMode as TicketEventView['onlineAccessMode'],
        onlineAccessUrl: eventRow.onlineAccessUrl,
        ticketsSold,
        grossSales,
        settings: resolveEventSettings(eventRow.settings),
        videoUrl: resolveEventSettings(eventRow.settings).videoUrl,
        seriesId: eventRow.seriesId ?? null,
        hasInviteCode: Boolean(eventRow.inviteCodeHash),
        ticketTypes: sortedTypes.map(mapTicketTypeToView),
        organizer: organizerRow ? mapOrganizerToView(organizerRow) : null,
    };
}

async function resolveUniqueEventSlug(title: string, excludeEventId?: string): Promise<string> {
    const base = slugifyTicketText(title, 'evento');
    for (let attempt = 0; attempt < 12; attempt += 1) {
        const candidate = attempt === 0 ? base : `${base}-${generatePublicCode('EV').slice(-4).toLowerCase()}`;
        const existing = await db.query.ticketEvents.findFirst({
            where: excludeEventId
                ? and(eq(ticketEvents.slug, candidate), ne(ticketEvents.id, excludeEventId))
                : eq(ticketEvents.slug, candidate),
            columns: { id: true },
        });
        if (!existing) return candidate;
    }
    return `${base}-${Date.now().toString(36)}`;
}

function normalizeTicketTypeInputs(items: TicketTicketTypeInput[]) {
    return items.map((item, idx) => {
        const price = Math.max(0, Math.round(Number(item.price || 0)));
        const quota = Math.max(1, Math.round(Number(item.quantity || 1)));
        const minPerOrder = Math.max(1, Math.round(Number(item.minPerOrder ?? 1)));
        const maxPerOrder = Math.max(minPerOrder, Math.round(Number(item.maxPerOrder ?? 10)));
        const kind = item.kind && ['paid', 'free', 'invitation', 'courtesy'].includes(item.kind)
            ? item.kind
            : (price === 0 ? 'free' : 'paid');
        return {
            id: item.id,
            name: item.name.trim(),
            description: (item.description ?? '').trim(),
            kind,
            priceAmount: kind === 'free' || kind === 'courtesy' ? 0 : price,
            quota,
            minPerOrder,
            maxPerOrder,
            salesStartAt: item.salesStartAt ? new Date(item.salesStartAt) : null,
            salesEndAt: item.salesEndAt ? new Date(item.salesEndAt) : null,
            visibility: item.visibility ?? 'public',
            sortOrder: item.sortOrder ?? idx,
            isActive: item.isActive ?? true,
            ...normalizeModernTypeFields(item, kind),
        };
    });
}

function assertEventDatesValid(startsAt: Date, endsAt: Date) {
    if (Number.isNaN(startsAt.getTime()) || Number.isNaN(endsAt.getTime())) {
        throw new TicketDomainError('Fechas de inicio o término inválidas.', 'INVALID_DATES', 400);
    }
    if (endsAt <= startsAt) {
        throw new TicketDomainError('La hora de término debe ser posterior al inicio.', 'INVALID_DATE_RANGE', 400);
    }
}

export async function listOrganizerEvents(accountId: string): Promise<TicketEventView[]> {
    const events = await db.select()
        .from(ticketEvents)
        .where(eq(ticketEvents.accountId, accountId))
        .orderBy(desc(ticketEvents.startsAt));

    if (events.length === 0) return [];
    const eventIds = events.map((e) => e.id);
    const organizers = await listAccountOrganizers(accountId);
    const organizerMap = new Map(organizers.map((o) => [o.id, o]));
    const fallbackOrganizer = organizers.find((o) => o.isDefault) ?? organizers[0] ?? null;
    const types = await db.select()
        .from(ticketTypes)
        .where(inArray(ticketTypes.eventId, eventIds))
        .orderBy(asc(ticketTypes.sortOrder));

    const paidSums = await db.select({
        eventId: ticketOrders.eventId,
        gross: sql<number>`COALESCE(SUM(${ticketOrders.totalAmount} - ${ticketOrders.refundedAmount}), 0)::int`,
    })
        .from(ticketOrders)
        .where(and(inArray(ticketOrders.eventId, eventIds), inArray(ticketOrders.status, PAID_ORDER_STATUSES)))
        .groupBy(ticketOrders.eventId);

    const grossByEvent = new Map(paidSums.map((row) => [row.eventId, row.gross]));
    const typesByEvent = new Map<string, Array<typeof ticketTypes.$inferSelect>>();
    for (const t of types) {
        const list = typesByEvent.get(t.eventId) ?? [];
        list.push(t);
        typesByEvent.set(t.eventId, list);
    }

    return events.map((event) =>
        mapEventToView(
            event,
            typesByEvent.get(event.id) ?? [],
            organizerMap.get(event.organizerId) ?? fallbackOrganizer,
            grossByEvent.get(event.id) ?? 0,
        ),
    );
}

export async function getOrganizerEventDetail(accountId: string, eventId: string): Promise<TicketEventView | null> {
    const [event] = await db.select()
        .from(ticketEvents)
        .where(and(eq(ticketEvents.id, eventId), eq(ticketEvents.accountId, accountId)))
        .limit(1);
    if (!event) return null;

    const [organizer, types, seatMap, [gross]] = await Promise.all([
        db.query.ticketOrganizers.findFirst({ where: eq(ticketOrganizers.id, event.organizerId) }),
        db.select().from(ticketTypes).where(eq(ticketTypes.eventId, event.id)).orderBy(asc(ticketTypes.sortOrder)),
        getEventSeatMap(event.id),
        db.select({ total: sql<number>`COALESCE(SUM(${ticketOrders.totalAmount} - ${ticketOrders.refundedAmount}), 0)::int` })
            .from(ticketOrders)
            .where(and(eq(ticketOrders.eventId, event.id), inArray(ticketOrders.status, PAID_ORDER_STATUSES))),
    ]);

    return attachEventExtras(
        { ...mapEventToView(event, types, organizer ?? null, gross?.total ?? 0), seatMap },
        event,
        types,
        false,
    );
}

export async function createTicketEvent(
    accountId: string,
    userId: string,
    input: CreateTicketEventInput,
): Promise<TicketEventView> {
    let organizer = await ensureDefaultTicketOrganizer(accountId, userId);
    if (input.organizerId?.trim()) {
        const [chosen] = await db.select()
            .from(ticketOrganizers)
            .where(and(eq(ticketOrganizers.id, input.organizerId.trim()), eq(ticketOrganizers.accountId, accountId)))
            .limit(1);
        if (!chosen) {
            throw new TicketDomainError('Marca organizadora no encontrada en este espacio.', 'ORGANIZER_NOT_FOUND', 404);
        }
        organizer = chosen;
    }
    const startsAt = new Date(input.startsAt);
    const endsAt = new Date(input.endsAt);
    assertEventDatesValid(startsAt, endsAt);

    await assertModernTypesValid(accountId, input.ticketTypes ?? []);
    const normalizedTypes = normalizeTicketTypeInputs(input.ticketTypes ?? []);
    if (normalizedTypes.length === 0) {
        throw new TicketDomainError('Debes configurar al menos un tipo de entrada.', 'MISSING_TICKET_TYPES', 400);
    }

    const desiredStatus: TicketEventStatus = input.status === 'published' ? 'published' : input.status === 'scheduled' ? 'scheduled' : 'draft';
    const hasPaidType = normalizedTypes.some((t) => t.priceAmount > 0);
    if (desiredStatus === 'published' && hasPaidType && !organizer.mpAccessToken && !organizer.acceptsBankTransfer) {
        throw new TicketDomainError(
            'Conecta Mercado Pago o activa la transferencia bancaria antes de publicar un evento con entradas pagadas.',
            'MP_REQUIRED_TO_PUBLISH',
            409,
        );
    }
    if (desiredStatus === 'published' || desiredStatus === 'scheduled') {
        const totalTypeQuota = normalizedTypes.reduce((sum, t) => sum + t.quota, 0);
        await assertTicketPlanAllows(accountId, {
            kind: 'publish_event',
            requestedEventCapacity: input.capacity ?? totalTypeQuota,
        });
    }

    const slug = await resolveUniqueEventSlug(input.title);
    const categories = input.categories?.length ? input.categories : ['music'];

    const created = await db.transaction(async (tx) => {
        const [eventRow] = await tx.insert(ticketEvents).values({
            accountId,
            organizerId: organizer.id,
            createdByUserId: userId,
            slug,
            title: input.title.trim(),
            description: input.description?.trim() || null,
            attendeeInfo: input.attendeeInfo?.trim() || null,
            refundPolicyText: input.refundPolicyText?.trim() || null,
            coverImageUrl: input.coverImageUrl?.trim() || null,
            secondaryImageUrl: input.secondaryImageUrl?.trim() || null,
            galleryImageUrls: input.galleryImageUrls ?? [],
            category: categories[0] ?? 'music',
            categories,
            modality: input.modality ?? 'in_person',
            onlineAccessMode: input.onlineAccessMode ?? null,
            onlineAccessUrl: input.onlineAccessUrl?.trim() || null,
            startsAt,
            endsAt,
            timezone: input.timezone || organizer.timezone || 'America/Santiago',
            salesStartAt: input.salesStartAt ? new Date(input.salesStartAt) : null,
            salesEndAt: input.salesEndAt ? new Date(input.salesEndAt) : null,
            venueName: input.venueName.trim(),
            venueAddress: input.venueAddress.trim(),
            venueCommune: input.venueCommune?.trim() || null,
            venueRegion: input.venueRegion?.trim() || null,
            totalCapacity: input.capacity ?? null,
            maxTicketsPerOrder: Math.max(1, Math.min(50, input.maxTicketsPerOrder ?? 10)),
            minAge: input.minAge ?? null,
            visibility: input.visibility ?? 'public',
            inviteCodeHash: input.inviteCode?.trim() ? hashInviteCode(input.inviteCode) : null,
            settings: input.settings ?? {},
            currency: 'CLP',
            legalOrganizerSnapshot: {
                displayName: organizer.displayName,
                legalName: organizer.legalName,
                taxId: organizer.taxId,
                contactEmail: organizer.contactEmail,
                supportEmail: organizer.supportEmail,
                contactPhone: organizer.contactPhone,
                whatsapp: organizer.whatsapp,
            },
            status: desiredStatus,
            publishedAt: desiredStatus === 'published' ? new Date() : null,
        }).returning();

        const insertedTypes: Array<typeof ticketTypes.$inferSelect> = [];
        for (const t of normalizedTypes) {
            const [row] = await tx.insert(ticketTypes).values({
                ...t,
                id: undefined,
                accountId,
                eventId: eventRow.id,
                currency: 'CLP',
            }).returning();
            insertedTypes.push(row);
        }

        await tx.insert(ticketAccessPoints).values({
            accountId,
            eventId: eventRow.id,
            name: 'Acceso General',
            status: 'active',
        });

        return { eventRow, insertedTypes };
    });

    await logTicketAudit({
        accountId,
        eventId: created.eventRow.id,
        actorUserId: userId,
        entityType: 'event',
        entityId: created.eventRow.id,
        action: desiredStatus === 'published' ? 'create_and_publish' : 'create',
        metadata: { title: created.eventRow.title, slug: created.eventRow.slug },
    });

    if (desiredStatus === 'published') void announceNewEvent(created.eventRow.id).catch((error) => logger.error('[tickets] no se pudo anunciar el evento', error));
    return mapEventToView(created.eventRow, created.insertedTypes, organizer);
}

export async function updateTicketEvent(
    accountId: string,
    userId: string,
    eventId: string,
    input: UpdateTicketEventInput & { status?: TicketEventStatus },
): Promise<TicketEventView> {
    const [existing] = await db.select()
        .from(ticketEvents)
        .where(and(eq(ticketEvents.id, eventId), eq(ticketEvents.accountId, accountId)))
        .limit(1);

    if (!existing) {
        throw new TicketDomainError('Evento no encontrado.', 'EVENT_NOT_FOUND', 404);
    }

    let organizer = await db.query.ticketOrganizers.findFirst({
        where: eq(ticketOrganizers.id, existing.organizerId),
    });
    if (input.organizerId?.trim() && input.organizerId.trim() !== existing.organizerId) {
        const [chosen] = await db.select()
            .from(ticketOrganizers)
            .where(and(eq(ticketOrganizers.id, input.organizerId.trim()), eq(ticketOrganizers.accountId, accountId)))
            .limit(1);
        if (!chosen) {
            throw new TicketDomainError('Marca organizadora no encontrada en este espacio.', 'ORGANIZER_NOT_FOUND', 404);
        }
        organizer = chosen;
    }

    const nextStartsAt = input.startsAt ? new Date(input.startsAt) : existing.startsAt;
    const nextEndsAt = input.endsAt ? new Date(input.endsAt) : existing.endsAt;
    assertEventDatesValid(nextStartsAt, nextEndsAt);

    let nextStatus = existing.status as TicketEventStatus;
    if (input.salesPaused === true && existing.status === 'published') {
        nextStatus = 'sales_paused';
    } else if (input.salesPaused === false && existing.status === 'sales_paused') {
        nextStatus = 'published';
    } else if (input.status) {
        nextStatus = input.status;
    }

    const updated = await db.transaction(async (tx) => {
        const currentTypes: Array<typeof ticketTypes.$inferSelect> = await tx.select()
            .from(ticketTypes)
            .where(eq(ticketTypes.eventId, eventId))
            .for('update');

        if (input.ticketTypes) {
            await assertModernTypesValid(accountId, input.ticketTypes);
            const normalized = normalizeTicketTypeInputs(input.ticketTypes);
            const currentMap = new Map(currentTypes.map((t) => [t.id, t]));
            const incomingIds = new Set(normalized.filter((t) => t.id).map((t) => t.id!));

            for (const oldType of currentTypes) {
                if (!incomingIds.has(oldType.id)) {
                    if (oldType.soldCount > 0 || oldType.reservedCount > 0) {
                        await tx.update(ticketTypes)
                            .set({ isActive: false, updatedAt: new Date() })
                            .where(eq(ticketTypes.id, oldType.id));
                    } else {
                        await tx.delete(ticketTypes).where(eq(ticketTypes.id, oldType.id));
                    }
                }
            }

            for (const item of normalized) {
                if (item.id && currentMap.has(item.id)) {
                    const current = currentMap.get(item.id)!;
                    const committed = current.soldCount + current.reservedCount;
                    if (item.quota < committed) {
                        throw new TicketDomainError(
                            `No puedes reducir el cupo de "${current.name}" por debajo de ${committed} (vendidas + reservadas).`,
                            'QUOTA_BELOW_COMMITTED',
                            409,
                        );
                    }
                    if (committed > 0 && item.admitsPerUnit !== undefined && item.admitsPerUnit !== current.admitsPerUnit) {
                        throw new TicketDomainError(
                            `"${current.name}" ya tiene ventas: no puedes cambiar cuántas personas entran con cada una.`,
                            'ADMITS_LOCKED',
                            409,
                        );
                    }
                    await tx.update(ticketTypes).set({ ...item, updatedAt: new Date() }).where(eq(ticketTypes.id, item.id));
                } else {
                    await tx.insert(ticketTypes).values({ ...item, id: undefined, accountId, eventId, currency: 'CLP' });
                }
            }
        }

        const refreshedTypes: Array<typeof ticketTypes.$inferSelect> = await tx.select()
            .from(ticketTypes)
            .where(eq(ticketTypes.eventId, eventId))
            .orderBy(asc(ticketTypes.sortOrder));

        const hasPaidType = refreshedTypes.some((t) => t.isActive && t.priceAmount > 0);
        if (nextStatus === 'sold_out' && refreshedTypes.some((t) => t.isActive && t.soldCount + t.reservedCount < t.quota)) {
            // Se agregaron cupos a un evento agotado: vuelve a la venta.
            nextStatus = 'published';
        }
        if (nextStatus === 'published' && existing.status !== 'published' && hasPaidType && !organizer?.mpAccessToken && !organizer?.acceptsBankTransfer) {
            throw new TicketDomainError(
                'Conecta Mercado Pago o activa la transferencia bancaria antes de publicar un evento con entradas pagadas.',
                'MP_REQUIRED_TO_PUBLISH',
                409,
            );
        }

        const categories = input.categories?.length ? input.categories : existing.categories;
        const [eventRow] = await tx.update(ticketEvents).set({
            ...(organizer ? { organizerId: organizer.id } : {}),
            ...(input.title !== undefined ? { title: input.title.trim() } : {}),
            ...(input.description !== undefined ? { description: input.description?.trim() || null } : {}),
            ...(input.attendeeInfo !== undefined ? { attendeeInfo: input.attendeeInfo?.trim() || null } : {}),
            ...(input.refundPolicyText !== undefined ? { refundPolicyText: input.refundPolicyText?.trim() || null } : {}),
            ...(input.coverImageUrl !== undefined ? { coverImageUrl: input.coverImageUrl?.trim() || null } : {}),
            ...(input.secondaryImageUrl !== undefined ? { secondaryImageUrl: input.secondaryImageUrl?.trim() || null } : {}),
            ...(input.galleryImageUrls !== undefined ? { galleryImageUrls: input.galleryImageUrls ?? [] } : {}),
            ...(input.modality !== undefined ? { modality: input.modality } : {}),
            ...(input.visibility !== undefined ? { visibility: input.visibility } : {}),
            ...(input.inviteCode !== undefined ? { inviteCodeHash: input.inviteCode?.trim() ? hashInviteCode(input.inviteCode) : null } : {}),
            ...(input.settings !== undefined ? { settings: { ...existing.settings, ...input.settings } } : {}),
            ...(input.onlineAccessMode !== undefined ? { onlineAccessMode: input.onlineAccessMode } : {}),
            ...(input.onlineAccessUrl !== undefined ? { onlineAccessUrl: input.onlineAccessUrl?.trim() || null } : {}),
            startsAt: nextStartsAt,
            endsAt: nextEndsAt,
            ...(input.timezone !== undefined ? { timezone: input.timezone } : {}),
            ...(input.salesStartAt !== undefined ? { salesStartAt: input.salesStartAt ? new Date(input.salesStartAt) : null } : {}),
            ...(input.salesEndAt !== undefined ? { salesEndAt: input.salesEndAt ? new Date(input.salesEndAt) : null } : {}),
            ...(input.venueName !== undefined ? { venueName: input.venueName.trim() } : {}),
            ...(input.venueAddress !== undefined ? { venueAddress: input.venueAddress.trim() } : {}),
            ...(input.venueCommune !== undefined ? { venueCommune: input.venueCommune?.trim() || null } : {}),
            ...(input.venueRegion !== undefined ? { venueRegion: input.venueRegion?.trim() || null } : {}),
            ...(input.capacity !== undefined ? { totalCapacity: input.capacity } : {}),
            ...(input.maxTicketsPerOrder !== undefined ? { maxTicketsPerOrder: Math.max(1, Math.min(50, input.maxTicketsPerOrder)) } : {}),
            ...(input.minAge !== undefined ? { minAge: input.minAge } : {}),
            category: categories[0] ?? existing.category,
            categories,
            status: nextStatus,
            publishedAt: nextStatus === 'published' && !existing.publishedAt ? new Date() : existing.publishedAt,
            updatedAt: new Date(),
        }).where(eq(ticketEvents.id, eventId)).returning();

        return { eventRow, refreshedTypes };
    });

    await logTicketAudit({
        accountId,
        eventId,
        actorUserId: userId,
        entityType: 'event',
        entityId: eventId,
        action: nextStatus !== existing.status ? `status_${nextStatus}` : 'update',
    });

    if (nextStatus === 'published' && !existing.publishedAt) {
        void announceNewEvent(eventId).catch((error) => logger.error('[tickets] no se pudo anunciar el evento', error));
    }
    const dateChanged = nextStartsAt.getTime() !== existing.startsAt.getTime();
    const venueChanged = updated.eventRow.venueName !== existing.venueName || updated.eventRow.venueAddress !== existing.venueAddress;
    if ((dateChanged || venueChanged) && ['published', 'sold_out', 'sales_paused'].includes(existing.status) && nextStartsAt > new Date()) {
        // Avisa a quienes ya compraron y les abre el plazo para pedir devolución.
        const title = updated.eventRow.title;
        await queueEventNotice(eventId, 'event_changed', {
            subject: `cambió ${dateChanged && venueChanged ? 'la fecha y el lugar' : dateChanged ? 'la fecha' : 'el lugar'} de ${title}`,
            headline: `Hay un cambio en ${title}`,
            body: `Tus entradas siguen siendo válidas.\n\nNuevos datos:\n${formatEventDateCl(nextStartsAt, updated.eventRow.timezone)}\n${updated.eventRow.venueName} · ${updated.eventRow.venueAddress}\n\nSi no puedes asistir, pide la devolución desde tu compra antes de que comience el evento.`,
            buttonLabel: 'Ver mi compra',
        }, { repeat: true });
    }

    return (await getOrganizerEventDetail(accountId, eventId)) ?? mapEventToView(updated.eventRow, updated.refreshedTypes, organizer ?? null);
}

/** Copia un evento con sus tipos, adicionales y mapa. Si cambia la fecha, corre también las etapas de precio y de venta. */
async function cloneEvent(
    accountId: string,
    userId: string,
    source: TicketEventView,
    overrides: { title: string; startsAt?: string; endsAt?: string; seriesId?: string; status?: 'draft' | 'published' },
): Promise<TicketEventView> {
    const delta = overrides.startsAt ? new Date(overrides.startsAt).getTime() - new Date(source.startsAt).getTime() : 0;
    const shift = (iso?: string | null) => (iso ? new Date(new Date(iso).getTime() + delta).toISOString() : null);
    const created = await createTicketEvent(accountId, userId, {
        organizerId: source.organizer?.id ?? null,
        title: overrides.title,
        description: source.description,
        attendeeInfo: source.attendeeInfo,
        refundPolicyText: source.refundPolicyText,
        coverImageUrl: source.coverImageUrl,
        secondaryImageUrl: source.secondaryImageUrl,
        galleryImageUrls: source.galleryImageUrls,
        modality: source.modality,
        visibility: source.visibility,
        onlineAccessMode: source.onlineAccessMode,
        onlineAccessUrl: source.onlineAccessUrl,
        startsAt: overrides.startsAt ?? source.startsAt,
        endsAt: overrides.endsAt ?? shift(source.endsAt)!,
        timezone: source.timezone,
        salesStartAt: source.salesStartAt,
        salesEndAt: shift(source.salesEndAt),
        settings: source.settings,
        venueName: source.venueName,
        venueAddress: source.venueAddress,
        venueCommune: source.venueCommune,
        venueRegion: source.venueRegion,
        capacity: source.capacity,
        maxTicketsPerOrder: source.maxTicketsPerOrder,
        minAge: source.minAge,
        categories: source.categories,
        status: overrides.status ?? 'draft',
        ticketTypes: source.ticketTypes.map((t, idx) => ({
            name: t.name,
            description: t.description,
            kind: t.kind,
            price: t.basePrice ?? t.price,
            quantity: t.quantity,
            minPerOrder: t.minPerOrder,
            maxPerOrder: t.maxPerOrder,
            salesStartAt: t.salesStartAt,
            salesEndAt: shift(t.salesEndAt),
            visibility: t.visibility,
            sortOrder: idx,
            isActive: t.isActive,
            pricePhases: (t.pricePhases ?? []).map((p) => ({ ...p, endsAt: shift(p.endsAt) })),
            admitsPerUnit: t.admitsPerUnit,
            flexiblePrice: t.flexiblePrice,
            requiresApproval: t.requiresApproval,
            passEventIds: (t.passEvents ?? []).map((p) => p.id),
        })),
    });

    const typeMap = new Map(source.ticketTypes.map((t, idx) => [t.id, created.ticketTypes[idx]?.id]));
    const [original] = await db.select({ inviteCodeHash: ticketEvents.inviteCodeHash }).from(ticketEvents).where(eq(ticketEvents.id, source.id));
    await db.update(ticketEvents).set({
        inviteCodeHash: original?.inviteCodeHash ?? null,
        ...(overrides.seriesId ? { seriesId: overrides.seriesId } : {}),
    }).where(eq(ticketEvents.id, created.id));
    if (source.addons?.length) {
        await db.insert(ticketAddons).values(source.addons.map((a) => ({
            accountId,
            eventId: created.id,
            name: a.name,
            description: a.description,
            priceAmount: a.price,
            stock: a.stock,
            maxPerOrder: a.maxPerOrder,
            ticketTypeIds: a.ticketTypeIds.map((id) => typeMap.get(id)).filter((id): id is string => Boolean(id)),
            sortOrder: a.sortOrder,
            isActive: a.isActive,
        })));
    }
    if (source.seatMap?.sections.length) {
        await saveEventSeatMap(accountId, userId, created.id, {
            name: source.seatMap.name,
            stageLabel: source.seatMap.stageLabel,
            sections: source.seatMap.sections.map((s) => ({ ...s, ticketTypeId: s.ticketTypeId ? (typeMap.get(s.ticketTypeId) ?? null) : null })),
        });
    }
    return created;
}

export async function duplicateTicketEvent(accountId: string, userId: string, eventId: string): Promise<TicketEventView> {
    const source = await getOrganizerEventDetail(accountId, eventId);
    if (!source) throw new TicketDomainError('Evento no encontrado.', 'EVENT_NOT_FOUND', 404);
    return cloneEvent(accountId, userId, source, { title: `${source.title} (Copia)` });
}

/** Agrega más fechas al mismo evento; cada una tiene su propio cupo y sus propias ventas. */
export async function addEventDates(
    accountId: string,
    userId: string,
    eventId: string,
    dates: Array<{ startsAt: string; endsAt: string }>,
): Promise<{ ok: true; created: Array<{ id: string; slug: string; startsAt: string }> }> {
    const source = await getOrganizerEventDetail(accountId, eventId);
    if (!source) throw new TicketDomainError('Evento no encontrado.', 'EVENT_NOT_FOUND', 404);
    if (['cancelled', 'completed'].includes(source.status)) {
        throw new TicketDomainError('No puedes agregar fechas a un evento terminado o cancelado.', 'EVENT_CLOSED', 409);
    }
    for (const d of dates) assertEventDatesValid(new Date(d.startsAt), new Date(d.endsAt));
    const seriesId = source.seriesId ?? source.id;
    if (!source.seriesId) await db.update(ticketEvents).set({ seriesId }).where(eq(ticketEvents.id, source.id));
    const status = ['published', 'sold_out', 'sales_paused'].includes(source.status) ? 'published' as const : 'draft' as const;
    const created = [];
    for (const d of dates) {
        const view = await cloneEvent(accountId, userId, source, { title: source.title, ...d, seriesId, status });
        created.push({ id: view.id, slug: view.slug, startsAt: view.startsAt });
    }
    return { ok: true, created };
}

export async function listPublicTicketEvents(filters?: {
    q?: string;
    category?: string;
    commune?: string;
    includePast?: boolean;
    limit?: number;
    from?: string;
    to?: string;
    onlyFree?: boolean;
    ids?: string[];
    organizerId?: string;
}): Promise<TicketEventView[]> {
    const conditions = [
        inArray(ticketEvents.status, ['published', 'sold_out']),
        eq(ticketEvents.visibility, 'public'),
    ];
    if (!filters?.includePast) {
        conditions.push(gte(ticketEvents.endsAt, new Date()));
    }
    if (filters?.q?.trim()) {
        const pattern = likeContains(filters.q.trim());
        conditions.push(or(
            ilike(ticketEvents.title, pattern),
            ilike(ticketEvents.venueName, pattern),
            ilike(ticketEvents.venueCommune, pattern),
        )!);
    }
    if (filters?.category?.trim() && filters.category !== 'all') {
        conditions.push(eq(ticketEvents.category, filters.category.trim()));
    }
    const from = filters?.from ? new Date(filters.from) : null;
    const to = filters?.to ? new Date(filters.to) : null;
    if (from && !Number.isNaN(from.getTime())) conditions.push(gte(ticketEvents.endsAt, from));
    if (to && !Number.isNaN(to.getTime())) conditions.push(lte(ticketEvents.startsAt, to));
    if (filters?.ids) conditions.push(inArray(ticketEvents.id, filters.ids.length ? filters.ids : ['00000000-0000-0000-0000-000000000000']));
    if (filters?.organizerId) conditions.push(eq(ticketEvents.organizerId, filters.organizerId));
    if (filters?.onlyFree) {
        conditions.push(sql`EXISTS (SELECT 1 FROM ticket_types tt WHERE tt.event_id = ${ticketEvents.id} AND tt.is_active AND tt.visibility = 'public' AND tt.price_amount = 0)`);
    }
    if (filters?.commune?.trim()) {
        conditions.push(ilike(ticketEvents.venueCommune, likeContains(filters.commune.trim())));
    }

    const events = await db.select()
        .from(ticketEvents)
        .where(and(...conditions))
        .orderBy(asc(ticketEvents.startsAt))
        .limit(Math.min(Math.max(filters?.limit ?? 36, 1), 100));

    if (events.length === 0) return [];
    const eventIds = events.map((e) => e.id);
    const organizerIds = [...new Set(events.map((e) => e.organizerId))];

    const [types, organizers] = await Promise.all([
        db.select()
            .from(ticketTypes)
            .where(and(
                inArray(ticketTypes.eventId, eventIds),
                eq(ticketTypes.isActive, true),
                eq(ticketTypes.visibility, 'public'),
            ))
            .orderBy(asc(ticketTypes.sortOrder)),
        db.select().from(ticketOrganizers).where(inArray(ticketOrganizers.id, organizerIds)),
    ]);

    const organizerMap = new Map(organizers.map((o) => [o.id, o]));
    const typesMap = new Map<string, Array<typeof ticketTypes.$inferSelect>>();
    for (const t of types) {
        const arr = typesMap.get(t.eventId) ?? [];
        arr.push(t);
        typesMap.set(t.eventId, arr);
    }

    return events.map((event) => toPublicEventView(
        mapEventToView(event, typesMap.get(event.id) ?? [], organizerMap.get(event.organizerId) ?? null),
    ));
}

export async function getPublicTicketEventBySlug(slug: string, code?: string | null): Promise<TicketEventView | null> {
    const [event] = await db.select()
        .from(ticketEvents)
        .where(and(
            eq(ticketEvents.slug, slug.trim().toLowerCase()),
            inArray(ticketEvents.status, ['published', 'sales_paused', 'sold_out', 'completed', 'cancelled']),
        ))
        .limit(1);
    if (!event) return null;

    // Bloqueado por invitación: se muestra lo básico y se pide el código.
    const locked = isInviteLocked(event, code);
    const unlock = locked ? null : await resolveCodeOnlyUnlock(event, code);
    const [organizer, activeTypes, seatMap] = await Promise.all([
        db.query.ticketOrganizers.findFirst({ where: eq(ticketOrganizers.id, event.organizerId) }),
        db.select()
            .from(ticketTypes)
            .where(and(
                eq(ticketTypes.eventId, event.id),
                eq(ticketTypes.isActive, true),
                inArray(ticketTypes.visibility, ['public', 'code_only']),
            ))
            .orderBy(asc(ticketTypes.sortOrder)),
        locked ? null : getEventSeatMap(event.id),
    ]);
    const visibleTypes = locked ? [] : activeTypes.filter((t) => t.visibility === 'public' || Boolean(unlock?.(t.id)));
    const view = await attachEventExtras(
        { ...mapEventToView(event, visibleTypes, organizer ?? null), seatMap },
        event,
        visibleTypes,
        true,
    );
    return { ...toPublicEventView(view), hasInviteCode: locked, ...(locked ? { addons: [], resale: [] } : {}) };
}

export async function listOrganizerVenues(accountId: string) {
    return db.select()
        .from(ticketVenues)
        .where(eq(ticketVenues.accountId, accountId))
        .orderBy(asc(ticketVenues.name));
}

export async function createOrganizerVenue(accountId: string, input: {
    name: string;
    addressLine: string;
    communeId?: string | null;
    communeName?: string | null;
    regionId?: string | null;
    regionName?: string | null;
    capacity?: number | null;
    accessNotes?: string | null;
}) {
    const [venue] = await db.insert(ticketVenues).values({
        accountId,
        name: input.name.trim(),
        addressLine: input.addressLine.trim(),
        communeId: input.communeId ?? null,
        communeName: input.communeName ?? null,
        regionId: input.regionId ?? null,
        regionName: input.regionName ?? null,
        capacity: input.capacity ?? null,
        accessNotes: input.accessNotes?.trim() || null,
    }).returning();
    return venue;
}
