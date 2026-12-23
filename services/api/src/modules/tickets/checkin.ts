import { and, desc, eq, inArray, or, sql } from 'drizzle-orm';
import { db } from '../../db/index.js';
import {
    ticketAccessPoints,
    ticketAttendees,
    ticketCheckins,
    ticketEvents,
    ticketOrderItems,
    ticketPassAdmissions,
    ticketResaleListings,
    tickets,
    ticketTokens,
    ticketTypes,
} from '../../db/schema/tickets.js';
import { assertTicketPlanAllows } from './billing.js';
import { formatPersonName } from './issuance.js';
import { listOrderAddonRows } from './order-view.js';
import { resolveEventSettings } from './pricing.js';
import { dispatchTicketWebhookEvent } from './transfers-and-webhooks.js';
import { decryptTicketQrSecret, deriveDynamicQrKey, hashOpaqueToken, logTicketAudit, parseQrPayload, TicketDomainError, verifyDynamicQr } from './utils.js';
import type {
    TicketAccessOverviewResponse,
    TicketCheckinInput,
    TicketCheckinResult,
    TicketCheckinView,
    TicketOfflineManifest,
} from '@simple/types';

export async function getEventAccessOverview(accountId: string, eventId: string): Promise<TicketAccessOverviewResponse | null> {
    const [event] = await db.select()
        .from(ticketEvents)
        .where(and(eq(ticketEvents.id, eventId), eq(ticketEvents.accountId, accountId)))
        .limit(1);
    if (!event) return null;

    const [[passes], insideRow, statusCounts, accessPoints, recentRows] = await Promise.all([
        db.select({
            holders: sql<number>`COUNT(*)::int`,
            admitted: sql<number>`COUNT(${ticketPassAdmissions.ticketId})::int`,
            inside: sql<number>`COUNT(*) FILTER (WHERE ${ticketPassAdmissions.isInside})::int`,
        }).from(tickets)
            .innerJoin(ticketTypes, eq(ticketTypes.id, tickets.ticketTypeId))
            .leftJoin(ticketPassAdmissions, and(eq(ticketPassAdmissions.ticketId, tickets.id), eq(ticketPassAdmissions.eventId, eventId)))
            .where(and(eq(tickets.accountId, accountId), inArray(tickets.status, ['valid', 'used']), passHoldersWhere(eventId))),
        db.select({ count: sql<number>`COUNT(*)::int` })
            .from(tickets)
            .where(and(eq(tickets.eventId, eventId), eq(tickets.status, 'used'), eq(tickets.isInside, true))),
        db.select({
            status: tickets.status,
            count: sql<number>`COUNT(*)::int`,
        })
            .from(tickets)
            .where(and(eq(tickets.eventId, eventId), inArray(tickets.status, ['valid', 'used'])))
            .groupBy(tickets.status),
        db.select()
            .from(ticketAccessPoints)
            .where(and(eq(ticketAccessPoints.eventId, eventId), eq(ticketAccessPoints.accountId, accountId))),
        db.select({
            id: ticketCheckins.id,
            result: ticketCheckins.result,
            createdAt: ticketCheckins.createdAt,
            ticketId: ticketCheckins.ticketId,
            accessPointId: ticketCheckins.accessPointId,
        })
            .from(ticketCheckins)
            .where(and(eq(ticketCheckins.eventId, eventId), eq(ticketCheckins.accountId, accountId)))
            .orderBy(desc(ticketCheckins.createdAt))
            .limit(25),
    ]);

    const validCount = statusCounts.find((s) => s.status === 'valid')?.count ?? 0;
    const usedCount = statusCounts.find((s) => s.status === 'used')?.count ?? 0;

    const ticketIds = [...new Set(recentRows.map((r) => r.ticketId).filter((id): id is string => Boolean(id)))];
    const ticketDetails = ticketIds.length > 0
        ? await db.select({
            id: tickets.id,
            publicCode: tickets.publicCode,
            firstName: ticketAttendees.firstName,
            lastName: ticketAttendees.lastName,
            ticketTypeName: ticketOrderItems.ticketTypeNameSnapshot,
        })
            .from(tickets)
            .innerJoin(ticketAttendees, eq(tickets.attendeeId, ticketAttendees.id))
            .innerJoin(ticketOrderItems, eq(tickets.orderItemId, ticketOrderItems.id))
            .where(inArray(tickets.id, ticketIds))
        : [];

    const detailMap = new Map(ticketDetails.map((d) => [d.id, d]));
    const apMap = new Map(accessPoints.map((ap) => [ap.id, ap.name]));

    return {
        ok: true,
        event: {
            startsAt: event.startsAt.toISOString(),
            venueName: event.venueName,
        },
        totals: {
            issued: validCount + usedCount + (passes?.holders ?? 0),
            admitted: usedCount + (passes?.admitted ?? 0),
            remaining: validCount + (passes?.holders ?? 0) - (passes?.admitted ?? 0),
            inside: (insideRow[0]?.count ?? 0) + (passes?.inside ?? 0),
        },
        allowReentry: resolveEventSettings(event.settings).allowReentry,
        recent: recentRows.map((row) => {
            const det = row.ticketId ? detailMap.get(row.ticketId) : undefined;
            return {
                id: row.id,
                result: row.result as TicketCheckinResult,
                receivedAt: row.createdAt.toISOString(),
                attendeeName: det ? formatPersonName(det.firstName, det.lastName) : null,
                code: det?.publicCode ?? null,
                ticketTypeName: det?.ticketTypeName ?? null,
                accessPointName: row.accessPointId ? (apMap.get(row.accessPointId) ?? null) : null,
            };
        }),
        accessPoints: accessPoints.map((ap) => ({
            id: ap.id,
            name: ap.name,
            status: ap.status === 'inactive' ? 'inactive' : 'active',
        })),
    };
}

export async function createEventAccessPoint(accountId: string, eventId: string, name: string) {
    const [event] = await db.select({ id: ticketEvents.id })
        .from(ticketEvents)
        .where(and(eq(ticketEvents.id, eventId), eq(ticketEvents.accountId, accountId)))
        .limit(1);
    if (!event) return null;

    const existingCountRows = await db.select({ id: ticketAccessPoints.id })
        .from(ticketAccessPoints)
        .where(and(eq(ticketAccessPoints.eventId, eventId), eq(ticketAccessPoints.accountId, accountId)));
    await assertTicketPlanAllows(accountId, {
        kind: 'create_access_point',
        currentAccessPointsForEvent: existingCountRows.length,
    });

    const [created] = await db.insert(ticketAccessPoints).values({
        accountId,
        eventId,
        name: name.trim(),
        status: 'active',
    }).returning();
    return created;
}

type TicketRow = typeof tickets.$inferSelect;

/** Abonos de otros eventos que también dan acceso a este. */
function passHoldersWhere(eventId: string) {
    return and(sql`${ticketTypes.passEventIds} @> ${JSON.stringify([eventId])}::jsonb`, sql`${tickets.eventId} <> ${eventId}`);
}

/**
 * Identifica la entrada escaneada. Con QR dinámico rechaza el código fijo y las capturas antiguas;
 * el código impreso (ST-…) solo vale cuando el personal lo escribe, no cuando lo lee la cámara.
 */
export async function resolveScannedTicketTx(tx: any, input: {
    accountId: string;
    qrPayload: string;
    source: TicketCheckinInput['source'];
    scannedAt?: Date;
}): Promise<TicketRow | null> {
    const parsed = parseQrPayload(input.qrPayload);
    if (!parsed) return null;
    if (parsed.kind === 'code' && input.source === 'camera') return null;
    let tokenRow: typeof ticketTokens.$inferSelect | undefined;
    let ticket: TicketRow | undefined;
    if (parsed.kind === 'token') {
        [tokenRow] = await tx.select().from(ticketTokens)
            .where(and(eq(ticketTokens.tokenHash, hashOpaqueToken(parsed.rawToken)), eq(ticketTokens.status, 'active')));
        if (!tokenRow) return null;
        [ticket] = await tx.select().from(tickets).where(eq(tickets.id, tokenRow.ticketId)).for('update');
    } else {
        [ticket] = await tx.select().from(tickets).where(eq(tickets.publicCode, parsed.publicCode)).for('update');
    }
    if (!ticket || ticket.accountId !== input.accountId) return null;
    if (parsed.kind === 'code') return ticket;

    const [home] = await tx.select({ settings: ticketEvents.settings }).from(ticketEvents).where(eq(ticketEvents.id, ticket.eventId));
    if (parsed.kind === 'token') return resolveEventSettings(home?.settings).dynamicQr ? null : ticket;

    [tokenRow] = await tx.select().from(ticketTokens).where(and(eq(ticketTokens.ticketId, ticket.id), eq(ticketTokens.status, 'active')));
    const rawToken = tokenRow?.tokenEncrypted ? decryptTicketQrSecret(tokenRow.tokenEncrypted) : null;
    if (!rawToken) return null;
    // Lo leído sin conexión se verifica con la hora del escaneo, no con la de llegada.
    const at = input.source === 'offline_queue' && input.scannedAt ? input.scannedAt.getTime() : Date.now();
    return verifyDynamicQr({ ...parsed, dynamicKey: deriveDynamicQrKey(rawToken), at }) ? ticket : null;
}

async function describeTicket(tx: any, ticketId: string): Promise<{ ticket: NonNullable<TicketCheckinView['ticket']>; orderId: string; eventId: string } | null> {
    const [row] = await tx.select({ ticket: tickets, attendee: ticketAttendees, typeName: ticketOrderItems.ticketTypeNameSnapshot }).from(tickets)
        .innerJoin(ticketAttendees, eq(tickets.attendeeId, ticketAttendees.id))
        .innerJoin(ticketOrderItems, eq(tickets.orderItemId, ticketOrderItems.id))
        .where(eq(tickets.id, ticketId));
    return row ? {
        orderId: row.ticket.orderId,
        eventId: row.ticket.eventId,
        ticket: {
            attendeeName: formatPersonName(row.attendee.firstName, row.attendee.lastName),
            ticketTypeName: row.typeName,
            code: row.ticket.publicCode,
            seatLabel: row.ticket.seatLabel,
            checkedInAt: row.ticket.checkedInAt?.toISOString() ?? null,
        },
    } : null;
}

/**
 * Valida una entrada en puerta, para entrar o salir. Es idempotente por `(eventId, idempotencyKey)`
 * y bloquea la entrada mientras decide, así dos puertas nunca la admiten a la vez.
 */
export async function performAtomicTicketCheckin(input: {
    accountId: string;
    eventId: string;
    operatorUserId: string;
    payload: TicketCheckinInput;
}): Promise<TicketCheckinView> {
    const { payload } = input;
    const scanned = new Date(payload.scannedAt);
    const scannedAt = Number.isNaN(scanned.getTime()) || scanned > new Date() ? new Date() : scanned;
    const direction = payload.direction ?? 'in';

    const outcome = await db.transaction(async (tx) => {
        await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${`st-checkin:${input.eventId}:${payload.idempotencyKey}`}))`);
        const [previous] = await tx.select().from(ticketCheckins)
            .where(and(eq(ticketCheckins.eventId, input.eventId), eq(ticketCheckins.idempotencyKey, payload.idempotencyKey)));
        if (previous) {
            const described = previous.ticketId && previous.result !== 'wrong_event' ? await describeTicket(tx, previous.ticketId) : null;
            return { result: previous.result as TicketCheckinResult, described, repeated: true };
        }
        const [event] = await tx.select().from(ticketEvents)
            .where(and(eq(ticketEvents.id, input.eventId), eq(ticketEvents.accountId, input.accountId)));
        if (!event) throw new TicketDomainError('Evento no encontrado.', 'EVENT_NOT_FOUND', 404);
        const { allowReentry } = resolveEventSettings(event.settings);

        const ticket = await resolveScannedTicketTx(tx, { accountId: input.accountId, qrPayload: payload.qrPayload, source: payload.source, scannedAt });
        const result = ticket ? await moveTicketTx(tx, ticket, { eventId: input.eventId, direction, allowReentry, scannedAt }) : 'invalid';
        await tx.insert(ticketCheckins).values({
            accountId: input.accountId,
            eventId: input.eventId,
            ticketId: ticket?.id ?? null,
            accessPointId: payload.accessPointId,
            operatorUserId: input.operatorUserId,
            deviceId: payload.deviceId,
            idempotencyKey: payload.idempotencyKey,
            result,
            source: payload.source,
            scannedAt,
        });
        return { result, described: ticket && result !== 'wrong_event' ? await describeTicket(tx, ticket.id) : null, repeated: false };
    });

    const { result, described } = outcome;
    if (result === 'admitted' && !outcome.repeated) {
        await logTicketAudit({
            accountId: input.accountId,
            eventId: input.eventId,
            actorUserId: input.operatorUserId,
            entityType: 'ticket',
            entityId: described?.ticket.code ?? payload.idempotencyKey,
            action: 'checkin_admitted',
            metadata: { accessPointId: payload.accessPointId, deviceId: payload.deviceId },
        });
        void dispatchTicketWebhookEvent({
            accountId: input.accountId,
            eventName: 'ticket.checked_in',
            data: {
                eventId: input.eventId,
                ticketCode: described?.ticket.code ?? null,
                attendeeName: described?.ticket.attendeeName ?? null,
                accessPointId: payload.accessPointId,
            },
        });
    }
    const addons = described && described.eventId === input.eventId
        ? (await listOrderAddonRows(described.orderId)).filter((a) => a.status === 'confirmed') : [];
    return {
        result,
        idempotencyKey: payload.idempotencyKey,
        ticket: described?.ticket ?? null,
        addons: addons.map(({ id, name, quantity, redeemed }) => ({ id, name, quantity, redeemed })),
    };
}

async function moveTicketTx(tx: any, ticket: TicketRow, input: { eventId: string; direction: 'in' | 'out'; allowReentry: boolean; scannedAt: Date }): Promise<TicketCheckinResult> {
    const isHome = ticket.eventId === input.eventId;
    if (!isHome) {
        const [type] = await tx.select({ passEventIds: ticketTypes.passEventIds }).from(ticketTypes).where(eq(ticketTypes.id, ticket.ticketTypeId));
        if (!(type?.passEventIds ?? []).includes(input.eventId)) return 'wrong_event';
    }
    if (!['valid', 'used'].includes(ticket.status)) return 'void';

    // Un abono lleva su asistencia aparte en cada evento incluido.
    const passWhere = and(eq(ticketPassAdmissions.ticketId, ticket.id), eq(ticketPassAdmissions.eventId, input.eventId));
    const [pass] = isHome ? [] : await tx.select().from(ticketPassAdmissions).where(passWhere);
    const entered = isHome ? ticket.status === 'used' : Boolean(pass);
    const inside = isHome ? ticket.isInside : Boolean(pass?.isInside);
    const setInside = async (isInside: boolean) => {
        if (isHome) await tx.update(tickets).set({ isInside, lastMovementAt: input.scannedAt }).where(eq(tickets.id, ticket.id));
        else await tx.update(ticketPassAdmissions).set({ isInside }).where(passWhere);
    };

    if (input.direction === 'out') {
        if (!entered || !inside) return 'not_inside';
        await setInside(false);
        return 'checked_out';
    }
    if (entered) {
        if (inside || !input.allowReentry) return 'already_used';
        await setInside(true);
        return 'readmitted';
    }
    if (isHome) {
        await tx.update(tickets).set({ status: 'used', checkedInAt: input.scannedAt, isInside: true, lastMovementAt: input.scannedAt }).where(eq(tickets.id, ticket.id));
        // Ya entró: deja de estar en venta.
        await tx.update(ticketResaleListings).set({ status: 'cancelled' })
            .where(and(eq(ticketResaleListings.ticketId, ticket.id), eq(ticketResaleListings.status, 'active')));
    } else {
        await tx.insert(ticketPassAdmissions).values({ ticketId: ticket.id, eventId: input.eventId, admittedAt: input.scannedAt });
    }
    return 'admitted';
}

/** Lista para validar sin conexión. No incluye el QR, solo su huella y la clave del QR dinámico. */
export async function getOfflineManifest(accountId: string, eventId: string): Promise<TicketOfflineManifest> {
    const [event] = await db.select().from(ticketEvents).where(and(eq(ticketEvents.id, eventId), eq(ticketEvents.accountId, accountId)));
    if (!event) throw new TicketDomainError('Evento no encontrado.', 'EVENT_NOT_FOUND', 404);
    const settings = resolveEventSettings(event.settings);
    const rows = await db.select({
        ticket: tickets, attendee: ticketAttendees, typeName: ticketTypes.name, token: ticketTokens, homeSettings: ticketEvents.settings, pass: ticketPassAdmissions,
    }).from(tickets)
        .innerJoin(ticketAttendees, eq(ticketAttendees.id, tickets.attendeeId))
        .innerJoin(ticketTypes, eq(ticketTypes.id, tickets.ticketTypeId))
        .innerJoin(ticketEvents, eq(ticketEvents.id, tickets.eventId))
        .leftJoin(ticketTokens, and(eq(ticketTokens.ticketId, tickets.id), eq(ticketTokens.status, 'active')))
        .leftJoin(ticketPassAdmissions, and(eq(ticketPassAdmissions.ticketId, tickets.id), eq(ticketPassAdmissions.eventId, eventId)))
        .where(and(eq(tickets.accountId, accountId), or(eq(tickets.eventId, eventId), passHoldersWhere(eventId))));
    return {
        ok: true,
        eventId,
        generatedAt: new Date().toISOString(),
        allowReentry: settings.allowReentry,
        dynamicQr: settings.dynamicQr,
        tickets: rows.map((r) => {
            const isHome = r.ticket.eventId === eventId;
            const active = ['valid', 'used'].includes(r.ticket.status);
            const dynamic = resolveEventSettings(r.homeSettings).dynamicQr;
            const raw = active && dynamic && r.token?.tokenEncrypted ? decryptTicketQrSecret(r.token.tokenEncrypted) : null;
            return {
                code: r.ticket.publicCode,
                tokenHash: dynamic ? null : (r.token?.tokenHash ?? null),
                dynamicKey: raw ? deriveDynamicQrKey(raw) : null,
                name: formatPersonName(r.attendee.firstName, r.attendee.lastName),
                typeName: r.typeName,
                seatLabel: r.ticket.seatLabel,
                status: !active ? 'void' as const : (isHome ? r.ticket.status === 'used' : Boolean(r.pass)) ? 'used' as const : 'valid' as const,
                inside: isHome ? r.ticket.isInside : Boolean(r.pass?.isInside),
            };
        }),
    };
}
