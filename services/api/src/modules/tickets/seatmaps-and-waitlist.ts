import { and, asc, desc, eq, inArray, lte, sql } from 'drizzle-orm';
import { db } from '../../db/index.js';
import {
    ticketEvents,
    ticketOrders,
    ticketOrganizers,
    ticketSeatMaps,
    ticketSeats,
    ticketTypes,
    ticketWaitlistEntries,
} from '../../db/schema/tickets.js';
import { formatAuthFromAddress, getAuthMailerTransporter } from '../../lib/auth-email.js';
import { getEmailBrandProfileForVertical } from '../../lib/email-brand.js';
import { buildActionEmailPackage, buildActionEmailText, escapeHtml } from '../../lib/email-template.js';
import { formatEventDateCl, logTicketAudit, resolveTicketsAppOrigin, TicketDomainError } from './utils.js';
import type {
    JoinTicketWaitlistInput,
    SaveTicketSeatMapInput,
    TicketSeatMapView,
    TicketWaitlistEntryView,
} from '@simple/types';

function rowIndexToLetters(index: number): string {
    let n = index;
    let out = '';
    do {
        out = String.fromCharCode(65 + (n % 26)) + out;
        n = Math.floor(n / 26) - 1;
    } while (n >= 0);
    return out;
}

export function generateSeatsFromSections(
    sections: SaveTicketSeatMapInput['sections'],
): Array<{
    ticketTypeId: string | null;
    section: string;
    rowLabel: string;
    seatNumber: string;
    label: string;
    posX: number;
    posY: number;
}> {
    const seats: Array<{
        ticketTypeId: string | null;
        section: string;
        rowLabel: string;
        seatNumber: string;
        label: string;
        posX: number;
        posY: number;
    }> = [];

    let sectionOffsetY = 0;
    for (const sec of sections) {
        const rows = Math.max(1, Math.min(40, Math.round(sec.rows)));
        const cols = Math.max(1, Math.min(50, Math.round(sec.cols)));
        const prefix = sec.name.trim().replace(/\s+/g, '-').slice(0, 18);

        for (let r = 0; r < rows; r += 1) {
            const rowLabel = rowIndexToLetters(r);
            for (let c = 1; c <= cols; c += 1) {
                const seatNumber = String(c);
                const label = sections.length > 1 ? `${prefix}-${rowLabel}${seatNumber}` : `${rowLabel}${seatNumber}`;
                seats.push({
                    ticketTypeId: sec.ticketTypeId ?? null,
                    section: sec.name.trim(),
                    rowLabel,
                    seatNumber,
                    label,
                    posX: c - 1,
                    posY: sectionOffsetY + r,
                });
            }
        }
        sectionOffsetY += rows + 1;
    }

    if (seats.length > 2500) {
        throw new TicketDomainError('El mapa excede el máximo de 2.500 asientos por evento.', 'SEAT_MAP_TOO_LARGE', 400);
    }
    return seats;
}

export async function getEventSeatMap(eventId: string): Promise<TicketSeatMapView | null> {
    const [mapRow] = await db.select()
        .from(ticketSeatMaps)
        .where(eq(ticketSeatMaps.eventId, eventId))
        .limit(1);
    if (!mapRow) return null;

    const seats = await db.select()
        .from(ticketSeats)
        .where(eq(ticketSeats.seatMapId, mapRow.id))
        .orderBy(asc(ticketSeats.posY), asc(ticketSeats.posX));

    return {
        id: mapRow.id,
        name: mapRow.name,
        stageLabel: mapRow.layout?.stageLabel || 'Escenario',
        sections: mapRow.layout?.sections ?? [],
        seats: seats.map((s) => ({
            id: s.id,
            ticketTypeId: s.ticketTypeId ?? null,
            section: s.section,
            rowLabel: s.rowLabel,
            seatNumber: s.seatNumber,
            label: s.label,
            posX: s.posX,
            posY: s.posY,
            status: s.status as TicketSeatMapView['seats'][number]['status'],
        })),
    };
}

export async function saveEventSeatMap(
    accountId: string,
    actorUserId: string,
    eventId: string,
    input: SaveTicketSeatMapInput,
): Promise<TicketSeatMapView> {
    const [event] = await db.select()
        .from(ticketEvents)
        .where(and(eq(ticketEvents.id, eventId), eq(ticketEvents.accountId, accountId)))
        .limit(1);
    if (!event) throw new TicketDomainError('Evento no encontrado.', 'EVENT_NOT_FOUND', 404);

    const generated = generateSeatsFromSections(input.sections);

    await db.transaction(async (tx) => {
        const [existingMap] = await tx.select()
            .from(ticketSeatMaps)
            .where(eq(ticketSeatMaps.eventId, event.id))
            .limit(1);

        let seatMapId: string;
        const layout = {
            stageLabel: input.stageLabel?.trim() || 'Escenario',
            sections: input.sections,
        };

        if (existingMap) {
            const [busySeats] = await tx.select({ count: sql<number>`COUNT(*)::int` })
                .from(ticketSeats)
                .where(and(
                    eq(ticketSeats.seatMapId, existingMap.id),
                    inArray(ticketSeats.status, ['sold', 'reserved']),
                ));
            if ((busySeats?.count ?? 0) > 0) {
                throw new TicketDomainError(
                    'No puedes regenerar el mapa de asientos porque ya existen butacas reservadas o vendidas.',
                    'SEAT_MAP_HAS_SOLD_SEATS',
                    409,
                );
            }
            await tx.delete(ticketSeats).where(eq(ticketSeats.seatMapId, existingMap.id));
            await tx.update(ticketSeatMaps).set({
                name: input.name.trim(),
                layout,
                updatedAt: new Date(),
            }).where(eq(ticketSeatMaps.id, existingMap.id));
            seatMapId = existingMap.id;
        } else {
            const [createdMap] = await tx.insert(ticketSeatMaps).values({
                accountId,
                venueId: event.venueId ?? null,
                eventId: event.id,
                name: input.name.trim(),
                layout,
            }).returning();
            seatMapId = createdMap!.id;
        }

        if (generated.length > 0) {
            const chunkSize = 250;
            for (let i = 0; i < generated.length; i += chunkSize) {
                const slice = generated.slice(i, i + chunkSize);
                await tx.insert(ticketSeats).values(
                    slice.map((seat) => ({
                        accountId,
                        eventId: event.id,
                        seatMapId,
                        ticketTypeId: seat.ticketTypeId,
                        section: seat.section,
                        rowLabel: seat.rowLabel,
                        seatNumber: seat.seatNumber,
                        label: seat.label,
                        posX: seat.posX,
                        posY: seat.posY,
                        status: 'available',
                    })),
                );
            }
        }
    });

    await logTicketAudit({
        accountId,
        eventId,
        actorUserId,
        entityType: 'seat_map',
        entityId: eventId,
        action: 'save',
        metadata: { totalSeats: generated.length, sections: input.sections.length },
    });

    const view = await getEventSeatMap(eventId);
    if (!view) throw new TicketDomainError('Error cargando mapa guardado.', 'SEAT_MAP_ERROR', 500);
    return view;
}

export async function reserveSeatsForOrderTx(
    tx: any,
    input: {
        eventId: string;
        orderId: string;
        seatIds: string[];
        expectedTotalQty: number;
        expiresAt: Date;
    },
): Promise<Array<{ id: string; label: string; ticketTypeId: string | null }>> {
    const uniqueIds = [...new Set(input.seatIds)].sort((a, b) => a.localeCompare(b));
    if (uniqueIds.length === 0) return [];

    if (uniqueIds.length !== input.expectedTotalQty) {
        throw new TicketDomainError(
            `Seleccionaste ${uniqueIds.length} asiento(s) pero tu carrito tiene ${input.expectedTotalQty} entrada(s).`,
            'SEAT_COUNT_MISMATCH',
            400,
        );
    }

    const lockedSeats: Array<typeof ticketSeats.$inferSelect> = await tx.select()
        .from(ticketSeats)
        .where(and(eq(ticketSeats.eventId, input.eventId), inArray(ticketSeats.id, uniqueIds)))
        .orderBy(asc(ticketSeats.id))
        .for('update');

    if (lockedSeats.length !== uniqueIds.length) {
        throw new TicketDomainError('Alguno de los asientos seleccionados no existe en este evento.', 'SEAT_NOT_FOUND', 404);
    }

    for (const seat of lockedSeats) {
        if (seat.status !== 'available') {
            throw new TicketDomainError(`El asiento ${seat.label} ya no está disponible.`, 'SEAT_UNAVAILABLE', 409);
        }
    }

    await tx.update(ticketSeats).set({
        status: 'reserved',
        orderId: input.orderId,
        reservedUntil: input.expiresAt,
    }).where(inArray(ticketSeats.id, uniqueIds));

    return lockedSeats.map((s) => ({
        id: s.id,
        label: s.label,
        ticketTypeId: s.ticketTypeId ?? null,
    }));
}

export async function confirmOrderSeatsTx(tx: any, orderId: string): Promise<Array<{ id: string; label: string; ticketTypeId: string | null }>> {
    const rows: Array<typeof ticketSeats.$inferSelect> = await tx.select()
        .from(ticketSeats)
        .where(eq(ticketSeats.orderId, orderId))
        .orderBy(asc(ticketSeats.posY), asc(ticketSeats.posX));
    if (rows.length === 0) return [];

    await tx.update(ticketSeats).set({
        status: 'sold',
        reservedUntil: null,
    }).where(eq(ticketSeats.orderId, orderId));

    return rows.map((s) => ({ id: s.id, label: s.label, ticketTypeId: s.ticketTypeId ?? null }));
}

export async function releaseOrderSeatsTx(tx: any, orderId: string): Promise<void> {
    await tx.update(ticketSeats).set({
        status: 'available',
        orderId: null,
        reservedUntil: null,
    }).where(eq(ticketSeats.orderId, orderId));
}

export async function releaseExpiredSeatReservationsTx(tx: any, now = new Date()): Promise<void> {
    await tx.update(ticketSeats).set({
        status: 'available',
        orderId: null,
        reservedUntil: null,
    }).where(and(
        eq(ticketSeats.status, 'reserved'),
        lte(ticketSeats.reservedUntil, now),
    ));
}

// ── Lista de espera ──────────────────────────────────────────────────────────

export async function joinPublicEventWaitlist(input: {
    slug: string;
    payload: JoinTicketWaitlistInput;
}): Promise<{ ok: true; entryId: string }> {
    const [event] = await db.select()
        .from(ticketEvents)
        .where(and(
            eq(ticketEvents.slug, input.slug.trim().toLowerCase()),
            inArray(ticketEvents.status, ['published', 'sales_paused', 'sold_out']),
        ))
        .limit(1);
    if (!event) throw new TicketDomainError('Evento no encontrado.', 'EVENT_NOT_FOUND', 404);

    const email = input.payload.email.trim().toLowerCase();
    const [existing] = await db.select()
        .from(ticketWaitlistEntries)
        .where(and(
            eq(ticketWaitlistEntries.eventId, event.id),
            sql`lower(${ticketWaitlistEntries.email}) = ${email}`,
            eq(ticketWaitlistEntries.status, 'waiting'),
        ))
        .limit(1);

    if (existing) {
        return { ok: true, entryId: existing.id };
    }

    const [created] = await db.insert(ticketWaitlistEntries).values({
        accountId: event.accountId,
        eventId: event.id,
        ticketTypeId: input.payload.ticketTypeId ?? null,
        email,
        fullName: input.payload.fullName.trim(),
        phone: input.payload.phone?.trim() || null,
        quantity: Math.max(1, Math.min(10, Math.round(input.payload.quantity ?? 1))),
        status: 'waiting',
    }).returning();

    return { ok: true, entryId: created!.id };
}

export async function listEventWaitlistEntries(accountId: string, eventId: string): Promise<TicketWaitlistEntryView[]> {
    const rows = await db.select({
        entry: ticketWaitlistEntries,
        typeName: ticketTypes.name,
    })
        .from(ticketWaitlistEntries)
        .leftJoin(ticketTypes, eq(ticketWaitlistEntries.ticketTypeId, ticketTypes.id))
        .where(and(
            eq(ticketWaitlistEntries.accountId, accountId),
            eq(ticketWaitlistEntries.eventId, eventId),
        ))
        .orderBy(desc(ticketWaitlistEntries.createdAt));

    return rows.map(({ entry, typeName }) => ({
        id: entry.id,
        eventId: entry.eventId,
        ticketTypeId: entry.ticketTypeId ?? null,
        ticketTypeName: typeName ?? null,
        email: entry.email,
        fullName: entry.fullName,
        phone: entry.phone ?? null,
        quantity: entry.quantity,
        status: entry.status as TicketWaitlistEntryView['status'],
        notifiedAt: entry.notifiedAt ? entry.notifiedAt.toISOString() : null,
        createdAt: entry.createdAt.toISOString(),
    }));
}

export async function notifyEventWaitlistEntries(input: {
    accountId: string;
    actorUserId: string;
    eventId: string;
    limit?: number;
}): Promise<{ ok: true; notifiedCount: number }> {
    const [event] = await db.select()
        .from(ticketEvents)
        .where(and(eq(ticketEvents.id, input.eventId), eq(ticketEvents.accountId, input.accountId)))
        .limit(1);
    if (!event) throw new TicketDomainError('Evento no encontrado.', 'EVENT_NOT_FOUND', 404);

    const organizer = await db.query.ticketOrganizers.findFirst({ where: eq(ticketOrganizers.id, event.organizerId) });
    const waiting = await db.select()
        .from(ticketWaitlistEntries)
        .where(and(eq(ticketWaitlistEntries.eventId, event.id), eq(ticketWaitlistEntries.status, 'waiting')))
        .orderBy(asc(ticketWaitlistEntries.createdAt))
        .limit(Math.min(Math.max(input.limit ?? 50, 1), 200));

    if (waiting.length === 0) return { ok: true, notifiedCount: 0 };

    const transporter = getAuthMailerTransporter();
    const brand = getEmailBrandProfileForVertical('tickets');
    const eventUrl = `${resolveTicketsAppOrigin()}/evento/${encodeURIComponent(event.slug)}`;
    const dateLabel = formatEventDateCl(event.startsAt, event.timezone);

    let notifiedCount = 0;
    const now = new Date();
    for (const entry of waiting) {
        if (transporter) {
            try {
                const mail = buildActionEmailPackage({
                    brand,
                    preheader: `Cupos disponibles para ${event.title}`,
                    eyebrow: 'Lista de espera SimpleTickets',
                    headline: `¡Se liberaron cupos para ${event.title}!`,
                    bodyHtml: `<p style="margin:0 0 12px;">Hola <strong>${escapeHtml(entry.fullName)}</strong>, hay disponibilidad nuevamente para <strong>${escapeHtml(event.title)}</strong> (${escapeHtml(dateLabel)} en ${escapeHtml(event.venueName)}).</p><p style="margin:0;">Los cupos se asignan por orden de compra hasta agotar stock.</p>`,
                    buttonLabel: 'Comprar mis entradas ahora',
                    actionUrl: eventUrl,
                    footnote: `Organiza ${organizer?.displayName ?? 'Organizador'}.`,
                });
                await transporter.sendMail({
                    from: formatAuthFromAddress(brand),
                    to: entry.email,
                    subject: `${brand.appName}: hay cupos disponibles para ${event.title}`,
                    text: buildActionEmailText({
                        appName: brand.appName,
                        headline: `Cupos disponibles para ${event.title}`,
                        body: `Hola ${entry.fullName}, hay entradas disponibles para ${event.title}. Cómpralas en ${eventUrl}`,
                        buttonLabel: 'Comprar entradas',
                        actionUrl: eventUrl,
                        footnote: organizer?.displayName ?? 'Organizador',
                        supportEmail: organizer?.supportEmail || organizer?.contactEmail || brand.supportEmail,
                    }),
                    html: mail.html,
                    attachments: mail.attachments,
                });
            } catch {
                // Continuar aunque falle SMTP puntual
            }
        }

        await db.update(ticketWaitlistEntries).set({
            status: 'notified',
            notifiedAt: now,
        }).where(eq(ticketWaitlistEntries.id, entry.id));
        notifiedCount += 1;
    }

    await logTicketAudit({
        accountId: input.accountId,
        eventId: event.id,
        actorUserId: input.actorUserId,
        entityType: 'waitlist',
        entityId: event.id,
        action: 'notify',
        metadata: { notifiedCount },
    });

    return { ok: true, notifiedCount };
}
