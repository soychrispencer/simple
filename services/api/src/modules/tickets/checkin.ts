import { and, desc, eq, inArray, sql } from 'drizzle-orm';
import { db } from '../../db/index.js';
import {
    ticketAccessPoints,
    ticketAttendees,
    ticketCheckins,
    ticketEvents,
    ticketOrderItems,
    tickets,
    ticketTokens,
} from '../../db/schema/tickets.js';
import { assertTicketPlanAllows } from './billing.js';
import { dispatchTicketWebhookEvent } from './transfers-and-webhooks.js';
import { hashOpaqueToken, logTicketAudit, parseQrPayload } from './utils.js';
import type {
    TicketAccessOverviewResponse,
    TicketCheckinInput,
    TicketCheckinResult,
    TicketCheckinView,
} from '@simple/types';

export async function getEventAccessOverview(accountId: string, eventId: string): Promise<TicketAccessOverviewResponse | null> {
    const [event] = await db.select()
        .from(ticketEvents)
        .where(and(eq(ticketEvents.id, eventId), eq(ticketEvents.accountId, accountId)))
        .limit(1);
    if (!event) return null;

    const [statusCounts, accessPoints, recentRows] = await Promise.all([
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
            issued: validCount + usedCount,
            admitted: usedCount,
            remaining: validCount,
        },
        recent: recentRows.map((row) => {
            const det = row.ticketId ? detailMap.get(row.ticketId) : undefined;
            return {
                id: row.id,
                result: row.result as TicketCheckinResult,
                receivedAt: row.createdAt.toISOString(),
                attendeeName: det ? `${det.firstName} ${det.lastName}`.trim() : null,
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

/**
 * Validación atómica en puerta (online-first, cero doble admisión concurrente).
 * Idempotente por `(eventId, idempotencyKey)`.
 */
export async function performAtomicTicketCheckin(input: {
    accountId: string;
    eventId: string;
    operatorUserId: string;
    payload: TicketCheckinInput;
}): Promise<TicketCheckinView> {
    const parsed = parseQrPayload(input.payload.qrPayload);
    const scannedAt = new Date(input.payload.scannedAt);
    const safeScannedAt = Number.isNaN(scannedAt.getTime()) ? new Date() : scannedAt;

    const outcome = await db.transaction(async (tx) => {
        // 1. Idempotencia de reintento por mismo escaneo
        const [existingCheckin] = await tx.select()
            .from(ticketCheckins)
            .where(and(
                eq(ticketCheckins.eventId, input.eventId),
                eq(ticketCheckins.idempotencyKey, input.payload.idempotencyKey),
            ))
            .limit(1);

        if (existingCheckin) {
            let ticketSummary: TicketCheckinView['ticket'] = null;
            if (existingCheckin.ticketId) {
                const [det] = await tx.select({
                    publicCode: tickets.publicCode,
                    firstName: ticketAttendees.firstName,
                    lastName: ticketAttendees.lastName,
                    ticketTypeName: ticketOrderItems.ticketTypeNameSnapshot,
                })
                    .from(tickets)
                    .innerJoin(ticketAttendees, eq(tickets.attendeeId, ticketAttendees.id))
                    .innerJoin(ticketOrderItems, eq(tickets.orderItemId, ticketOrderItems.id))
                    .where(eq(tickets.id, existingCheckin.ticketId))
                    .limit(1);
                if (det) {
                    ticketSummary = {
                        attendeeName: `${det.firstName} ${det.lastName}`.trim(),
                        ticketTypeName: det.ticketTypeName,
                        code: det.publicCode,
                    };
                }
            }
            return {
                result: existingCheckin.result as TicketCheckinResult,
                idempotencyKey: existingCheckin.idempotencyKey,
                ticket: ticketSummary,
            };
        }

        // 2. Resolver ticket sin exponer datos si no pertenece a la organización
        let resolvedTicket: typeof tickets.$inferSelect | undefined;
        if (parsed?.kind === 'token') {
            const tokenHash = hashOpaqueToken(parsed.rawToken);
            const [tokenRow] = await tx.select()
                .from(ticketTokens)
                .where(and(eq(ticketTokens.tokenHash, tokenHash), eq(ticketTokens.status, 'active')))
                .limit(1);
            if (tokenRow) {
                const [t] = await tx.select()
                    .from(tickets)
                    .where(eq(tickets.id, tokenRow.ticketId))
                    .limit(1);
                resolvedTicket = t;
            }
        } else if (parsed?.kind === 'code') {
            const [t] = await tx.select()
                .from(tickets)
                .where(and(eq(tickets.publicCode, parsed.publicCode), eq(tickets.accountId, input.accountId)))
                .limit(1);
            resolvedTicket = t;
        }

        if (!resolvedTicket || resolvedTicket.accountId !== input.accountId) {
            await tx.insert(ticketCheckins).values({
                accountId: input.accountId,
                eventId: input.eventId,
                ticketId: null,
                accessPointId: input.payload.accessPointId,
                operatorUserId: input.operatorUserId,
                deviceId: input.payload.deviceId,
                idempotencyKey: input.payload.idempotencyKey,
                result: 'invalid',
                source: input.payload.source,
                scannedAt: safeScannedAt,
            });
            return {
                result: 'invalid' as TicketCheckinResult,
                idempotencyKey: input.payload.idempotencyKey,
                ticket: null,
            };
        }

        if (resolvedTicket.eventId !== input.eventId) {
            await tx.insert(ticketCheckins).values({
                accountId: input.accountId,
                eventId: input.eventId,
                ticketId: resolvedTicket.id,
                accessPointId: input.payload.accessPointId,
                operatorUserId: input.operatorUserId,
                deviceId: input.payload.deviceId,
                idempotencyKey: input.payload.idempotencyKey,
                result: 'wrong_event',
                source: input.payload.source,
                scannedAt: safeScannedAt,
            });
            return {
                result: 'wrong_event' as TicketCheckinResult,
                idempotencyKey: input.payload.idempotencyKey,
                ticket: null,
            };
        }

        // 3. Intentar admisión atómica condicionada a status = 'valid'
        const [admittedRow] = await tx.update(tickets)
            .set({
                status: 'used',
                checkedInAt: new Date(),
            })
            .where(and(
                eq(tickets.id, resolvedTicket.id),
                eq(tickets.eventId, input.eventId),
                eq(tickets.status, 'valid'),
            ))
            .returning();

        const [det] = await tx.select({
            publicCode: tickets.publicCode,
            firstName: ticketAttendees.firstName,
            lastName: ticketAttendees.lastName,
            ticketTypeName: ticketOrderItems.ticketTypeNameSnapshot,
        })
            .from(tickets)
            .innerJoin(ticketAttendees, eq(tickets.attendeeId, ticketAttendees.id))
            .innerJoin(ticketOrderItems, eq(tickets.orderItemId, ticketOrderItems.id))
            .where(eq(tickets.id, resolvedTicket.id))
            .limit(1);

        const ticketSummary = det
            ? {
                attendeeName: `${det.firstName} ${det.lastName}`.trim(),
                ticketTypeName: det.ticketTypeName,
                code: det.publicCode,
            }
            : null;

        let resultStatus: TicketCheckinResult;
        if (admittedRow) {
            resultStatus = 'admitted';
        } else if (resolvedTicket.status === 'used') {
            resultStatus = 'already_used';
        } else {
            resultStatus = 'void';
        }

        await tx.insert(ticketCheckins).values({
            accountId: input.accountId,
            eventId: input.eventId,
            ticketId: resolvedTicket.id,
            accessPointId: input.payload.accessPointId,
            operatorUserId: input.operatorUserId,
            deviceId: input.payload.deviceId,
            idempotencyKey: input.payload.idempotencyKey,
            result: resultStatus,
            source: input.payload.source,
            scannedAt: safeScannedAt,
        });

        return {
            result: resultStatus,
            idempotencyKey: input.payload.idempotencyKey,
            ticket: ticketSummary,
        };
    });

    if (outcome.result === 'admitted') {
        await logTicketAudit({
            accountId: input.accountId,
            eventId: input.eventId,
            actorUserId: input.operatorUserId,
            entityType: 'ticket',
            entityId: outcome.ticket?.code ?? input.payload.idempotencyKey,
            action: 'checkin_admitted',
            metadata: { accessPointId: input.payload.accessPointId, deviceId: input.payload.deviceId },
        });
        void dispatchTicketWebhookEvent({
            accountId: input.accountId,
            eventName: 'ticket.checked_in',
            data: {
                eventId: input.eventId,
                ticketCode: outcome.ticket?.code ?? null,
                attendeeName: outcome.ticket?.attendeeName ?? null,
                accessPointId: input.payload.accessPointId,
            },
        });
    }

    return outcome;
}
