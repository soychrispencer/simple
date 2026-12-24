import { isPublicHttpsUrl } from '../../lib/public-url.js';
import { createHmac } from 'node:crypto';
import { and, desc, eq, inArray } from 'drizzle-orm';
import { Hono } from 'hono';
import { db } from '../../db/index.js';
import {
    ticketApiKeys,
    ticketAttendees,
    ticketEvents,
    ticketOrderItems,
    ticketOrders,
    ticketPassAdmissions,
    ticketResaleListings,
    ticketTokens,
    ticketTransfers,
    ticketTypes,
    ticketWebhookDeliveries,
    ticketWebhookEndpoints,
    tickets,
} from '../../db/schema/tickets.js';
import { deliverSingleTicketEmail, enqueueTicketDeliveryTx } from './deliveries.js';
import {
    decryptTicketQrSecret,
    encryptTicketQrSecret,
    generateOpaqueToken,
    hashOpaqueToken,
    logTicketAudit,
    TicketDomainError,
} from './utils.js';
import { requireOrderAccess, requireTicketAccess } from './order-access.js';
import { isPaidOrderStatus, resolveEventSettings } from './pricing.js';
import type {
    TicketApiKeyView,
    TicketWebhookDeliveryView,
    TicketWebhookEndpointView,
} from '@simple/types';

function splitFullName(fullName: string): { firstName: string; lastName: string } {
    const clean = fullName.trim().replace(/\s+/g, ' ');
    const idx = clean.indexOf(' ');
    if (idx === -1) return { firstName: clean || 'Invitado', lastName: '-' };
    return {
        firstName: clean.slice(0, idx),
        lastName: clean.slice(idx + 1).trim() || '-',
    };
}

/**
 * Transfiere una entrada específica de una orden pagada a otro destinatario:
 * crea un registro attendee propio para esa entrada y rota criptográficamente el QR token
 * para que el QR original deje de funcionar de inmediato.
 */
export async function transferPublicTicket(input: {
    /** Ausente cuando transfiere quien recibió la entrada individual. */
    publicId?: string;
    ticketCode: string;
    accessToken?: string | null;
    authenticatedUserId?: string | null;
    toName: string;
    toEmail: string;
}): Promise<{ ok: true; ticketCode: string; recipientEmail: string }> {
    const cleanName = input.toName.trim();
    const cleanEmail = input.toEmail.trim().toLowerCase();
    if (cleanName.length < 2) {
        throw new TicketDomainError('Indica el nombre completo del nuevo titular.', 'INVALID_RECIPIENT_NAME', 400);
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
        throw new TicketDomainError('Indica un correo válido para el destinatario.', 'INVALID_RECIPIENT_EMAIL', 400);
    }

    const order = input.publicId
        ? await requireOrderAccess({ publicId: input.publicId, accessToken: input.accessToken, authenticatedUserId: input.authenticatedUserId })
        : (await requireTicketAccess(input.ticketCode, input.accessToken)).order;
    if (!isPaidOrderStatus(order.status)) {
        throw new TicketDomainError('Solo se pueden transferir entradas de órdenes pagadas.', 'ORDER_NOT_PAID', 409);
    }

    const event = await db.query.ticketEvents.findFirst({
        where: eq(ticketEvents.id, order.eventId),
    });
    if (!event) throw new TicketDomainError('Evento no encontrado.', 'EVENT_NOT_FOUND', 404);
    if (event.status === 'cancelled') {
        throw new TicketDomainError('No es posible transferir entradas de un evento cancelado.', 'EVENT_CANCELLED', 409);
    }
    if (!resolveEventSettings(event.settings).allowTransfers) {
        throw new TicketDomainError('El organizador no permite transferir entradas de este evento.', 'TRANSFERS_DISABLED', 409);
    }
    if (event.startsAt <= new Date()) {
        throw new TicketDomainError('El evento ya comenzó.', 'EVENT_CLOSED', 409);
    }

    const { firstName, lastName } = splitFullName(cleanName);
    const txOutcome = await db.transaction(async (tx) => {
        const [ticket] = await tx.select()
            .from(tickets)
            .where(and(
                eq(tickets.orderId, order.id),
                eq(tickets.publicCode, input.ticketCode.trim().toUpperCase()),
            ))
            .limit(1)
            .for('update');

        if (!ticket) throw new TicketDomainError('Entrada no encontrada en esta orden.', 'TICKET_NOT_FOUND', 404);
        if (ticket.status !== 'valid') {
            throw new TicketDomainError(
                'Esta entrada ya fue utilizada, anulada o reembolsada y no puede transferirse.',
                'TICKET_NOT_TRANSFERABLE',
                409,
            );
        }

        const [lastTransfer] = await tx.select().from(ticketTransfers)
            .where(eq(ticketTransfers.ticketId, ticket.id)).orderBy(desc(ticketTransfers.transferredAt)).limit(1);
        if (input.publicId && lastTransfer && lastTransfer.toEmail.toLowerCase() !== order.buyerEmail.toLowerCase()) {
            throw new TicketDomainError(`Esta entrada ya es de ${lastTransfer.toName}.`, 'TICKET_TRANSFERRED', 409);
        }
        const [listing] = await tx.select({ id: ticketResaleListings.id }).from(ticketResaleListings)
            .where(and(eq(ticketResaleListings.ticketId, ticket.id), inArray(ticketResaleListings.status, ['active', 'reserved'])));
        const [passUsed] = await tx.select({ id: ticketPassAdmissions.ticketId }).from(ticketPassAdmissions).where(eq(ticketPassAdmissions.ticketId, ticket.id)).limit(1);
        if (passUsed) throw new TicketDomainError('Este abono ya se usó en uno de sus eventos.', 'PASS_ALREADY_USED', 409);
        if (listing) throw new TicketDomainError('Retira la entrada de la reventa antes de transferirla.', 'TICKET_LISTED', 409);

        const [prevAttendee] = await tx.select()
            .from(ticketAttendees)
            .where(eq(ticketAttendees.id, ticket.attendeeId))
            .limit(1);

        // Crear un nuevo registro de asistente para este ticket puntual para no alterar otros tickets de la misma orden
        const [newAttendee] = await tx.insert(ticketAttendees).values({
            accountId: order.accountId,
            eventId: order.eventId,
            orderId: order.id,
            firstName,
            lastName,
            email: cleanEmail,
            phone: null,
            marketingOptIn: false,
        }).returning();

        // Rotar token criptográfico QR (invalida instantáneamente capturas/PDF anteriores)
        const nextRawToken = generateOpaqueToken(32);
        const nextHash = hashOpaqueToken(nextRawToken);
        const nextCipher = encryptTicketQrSecret(nextRawToken);

        const [existingToken] = await tx.select()
            .from(ticketTokens)
            .where(eq(ticketTokens.ticketId, ticket.id))
            .limit(1);

        if (existingToken) {
            await tx.update(ticketTokens).set({
                tokenHash: nextHash,
                tokenEncrypted: nextCipher,
            }).where(eq(ticketTokens.id, existingToken.id));
        } else {
            await tx.insert(ticketTokens).values({
                ticketId: ticket.id,
                tokenHash: nextHash,
                tokenEncrypted: nextCipher,
            });
        }

        await tx.update(tickets).set({
            attendeeId: newAttendee!.id,
        }).where(eq(tickets.id, ticket.id));

        await tx.insert(ticketTransfers).values({
            accountId: order.accountId,
            eventId: order.eventId,
            ticketId: ticket.id,
            fromOrderId: order.id,
            fromEmail: prevAttendee?.email ?? order.buyerEmail,
            fromName: prevAttendee ? `${prevAttendee.firstName} ${prevAttendee.lastName}`.trim() : `${order.buyerFirstName} ${order.buyerLastName}`.trim(),
            toEmail: cleanEmail,
            toName: cleanName,
            status: 'completed',
        });

        const delivery = await enqueueTicketDeliveryTx(tx, {
            accountId: order.accountId,
            orderId: order.id,
            recipientEmail: cleanEmail,
            kind: 'resend',
            payload: { transferredTicketCode: ticket.publicCode },
        });

        return { ticket, deliveryId: delivery.id };
    });

    await logTicketAudit({
        accountId: order.accountId,
        eventId: order.eventId,
        entityType: 'ticket',
        entityId: txOutcome.ticket.id,
        action: 'transfer',
        metadata: {
            ticketCode: txOutcome.ticket.publicCode,
            toEmail: cleanEmail,
            toName: cleanName,
        },
    });

    void deliverSingleTicketEmail(txOutcome.deliveryId);
    void dispatchTicketWebhookEvent({
        accountId: order.accountId,
        eventName: 'ticket.transferred',
        data: {
            eventId: order.eventId,
            orderPublicId: order.publicId,
            ticketCode: txOutcome.ticket.publicCode,
            toEmail: cleanEmail,
            toName: cleanName,
        },
    });

    return {
        ok: true,
        ticketCode: txOutcome.ticket.publicCode,
        recipientEmail: cleanEmail,
    };
}

// ── API Keys y Webhooks Salientes para Productoras ───────────────────────────

export function signWebhookPayload(secret: string, timestampSec: string, rawBody: string): string {
    return createHmac('sha256', secret)
        .update(`${timestampSec}.${rawBody}`)
        .digest('hex');
}

export async function listTicketApiKeys(accountId: string): Promise<TicketApiKeyView[]> {
    const rows = await db.select()
        .from(ticketApiKeys)
        .where(eq(ticketApiKeys.accountId, accountId))
        .orderBy(desc(ticketApiKeys.createdAt));

    return rows.map((r) => ({
        id: r.id,
        name: r.name,
        keyPrefix: r.keyPrefix,
        scopes: Array.isArray(r.scopes) ? r.scopes : [],
        isActive: r.isActive,
        lastUsedAt: r.lastUsedAt ? r.lastUsedAt.toISOString() : null,
        createdAt: r.createdAt.toISOString(),
    }));
}

export async function createTicketApiKey(
    accountId: string,
    actorUserId: string,
    name: string,
): Promise<{ apiKey: TicketApiKeyView; plainKey: string }> {
    const rawSecret = generateOpaqueToken(28);
    const plainKey = `stk_live_${rawSecret}`;
    const keyPrefix = plainKey.slice(0, 18);
    const keyHash = hashOpaqueToken(plainKey);

    const [created] = await db.insert(ticketApiKeys).values({
        accountId,
        name: name.trim(),
        keyPrefix,
        keyHash,
        scopes: ['read:events', 'read:orders', 'read:attendees'],
        isActive: true,
        createdByUserId: actorUserId,
    }).returning();

    await logTicketAudit({
        accountId,
        actorUserId,
        entityType: 'api_key',
        entityId: created!.id,
        action: 'create',
        metadata: { name: created!.name, keyPrefix },
    });

    return {
        apiKey: {
            id: created!.id,
            name: created!.name,
            keyPrefix: created!.keyPrefix,
            scopes: created!.scopes ?? [],
            isActive: created!.isActive,
            lastUsedAt: null,
            createdAt: created!.createdAt.toISOString(),
        },
        plainKey,
    };
}

export async function revokeTicketApiKey(accountId: string, actorUserId: string, keyId: string): Promise<{ ok: true }> {
    const [updated] = await db.update(ticketApiKeys).set({ isActive: false })
        .where(and(eq(ticketApiKeys.id, keyId), eq(ticketApiKeys.accountId, accountId)))
        .returning();
    if (!updated) throw new TicketDomainError('API Key no encontrada.', 'API_KEY_NOT_FOUND', 404);

    await logTicketAudit({
        accountId,
        actorUserId,
        entityType: 'api_key',
        entityId: updated.id,
        action: 'revoke',
        metadata: { keyPrefix: updated.keyPrefix },
    });

    return { ok: true };
}

export async function listTicketWebhookEndpoints(accountId: string): Promise<{
    endpoints: TicketWebhookEndpointView[];
    deliveries: TicketWebhookDeliveryView[];
}> {
    const [endpoints, deliveries] = await Promise.all([
        db.select()
            .from(ticketWebhookEndpoints)
            .where(eq(ticketWebhookEndpoints.accountId, accountId))
            .orderBy(desc(ticketWebhookEndpoints.createdAt)),
        db.select()
            .from(ticketWebhookDeliveries)
            .where(eq(ticketWebhookDeliveries.accountId, accountId))
            .orderBy(desc(ticketWebhookDeliveries.deliveredAt))
            .limit(30),
    ]);

    return {
        endpoints: endpoints.map((e) => ({
            id: e.id,
            url: e.url,
            events: Array.isArray(e.events) ? e.events : [],
            isActive: e.isActive,
            lastStatusCode: e.lastStatusCode ?? null,
            lastDeliveredAt: e.lastDeliveredAt ? e.lastDeliveredAt.toISOString() : null,
            createdAt: e.createdAt.toISOString(),
        })),
        deliveries: deliveries.map((d) => ({
            id: d.id,
            endpointId: d.endpointId,
            eventName: d.eventName,
            responseStatus: d.responseStatus ?? null,
            status: d.status,
            errorMessage: d.errorMessage ?? null,
            deliveredAt: d.deliveredAt.toISOString(),
        })),
    };
}

export async function createTicketWebhookEndpoint(
    accountId: string,
    actorUserId: string,
    input: { url: string; events?: string[] },
): Promise<{ endpoint: TicketWebhookEndpointView; signingSecret: string }> {
    let parsedUrl: URL;
    try {
        parsedUrl = new URL(input.url.trim());
    } catch {
        throw new TicketDomainError('URL de webhook inválida.', 'INVALID_WEBHOOK_URL', 400);
    }
    if (parsedUrl.protocol !== 'https:' && parsedUrl.protocol !== 'http:') {
        throw new TicketDomainError('El endpoint webhook debe usar HTTP/HTTPS.', 'INVALID_WEBHOOK_PROTOCOL', 400);
    }
    if (process.env.NODE_ENV === 'production' && !await isPublicHttpsUrl(parsedUrl.toString())) {
        throw new TicketDomainError('En producción el webhook debe apuntar a un dominio HTTPS público.', 'UNSAFE_WEBHOOK_URL', 400);
    }

    const signingSecret = `whsec_${generateOpaqueToken(24)}`;
    const secretEncrypted = encryptTicketQrSecret(signingSecret);
    const events = input.events?.length
        ? input.events
        : ['order.paid', 'ticket.checked_in', 'ticket.transferred', 'event.cancelled'];

    const [created] = await db.insert(ticketWebhookEndpoints).values({
        accountId,
        url: parsedUrl.toString(),
        secretEncrypted,
        events,
        isActive: true,
    }).returning();

    await logTicketAudit({
        accountId,
        actorUserId,
        entityType: 'webhook_endpoint',
        entityId: created!.id,
        action: 'create',
        metadata: { url: created!.url, events },
    });

    return {
        endpoint: {
            id: created!.id,
            url: created!.url,
            events: created!.events ?? [],
            isActive: created!.isActive,
            lastStatusCode: null,
            lastDeliveredAt: null,
            createdAt: created!.createdAt.toISOString(),
        },
        signingSecret,
    };
}

export async function deleteTicketWebhookEndpoint(
    accountId: string,
    actorUserId: string,
    endpointId: string,
): Promise<{ ok: true }> {
    const [deleted] = await db.delete(ticketWebhookEndpoints)
        .where(and(eq(ticketWebhookEndpoints.id, endpointId), eq(ticketWebhookEndpoints.accountId, accountId)))
        .returning();
    if (!deleted) throw new TicketDomainError('Endpoint webhook no encontrado.', 'WEBHOOK_NOT_FOUND', 404);

    await logTicketAudit({
        accountId,
        actorUserId,
        entityType: 'webhook_endpoint',
        entityId: deleted.id,
        action: 'delete',
        metadata: { url: deleted.url },
    });
    return { ok: true };
}

export async function dispatchTicketWebhookEvent(input: {
    accountId: string;
    eventName: string;
    data: Record<string, unknown>;
    onlyEndpointId?: string;
}): Promise<{ dispatched: number; delivered: number }> {
    const endpoints = await db.select()
        .from(ticketWebhookEndpoints)
        .where(and(
            eq(ticketWebhookEndpoints.accountId, input.accountId),
            eq(ticketWebhookEndpoints.isActive, true),
            ...(input.onlyEndpointId ? [eq(ticketWebhookEndpoints.id, input.onlyEndpointId)] : []),
        ));

    const matching = endpoints.filter((ep) =>
        input.onlyEndpointId
        || (Array.isArray(ep.events) && (ep.events.includes(input.eventName) || ep.events.includes('*'))),
    );
    if (matching.length === 0) return { dispatched: 0, delivered: 0 };

    const timestampSec = String(Math.floor(Date.now() / 1000));
    const envelope = {
        event: input.eventName,
        timestamp: new Date().toISOString(),
        data: input.data,
    };
    const rawBody = JSON.stringify(envelope);

    let delivered = 0;
    for (const ep of matching) {
        const secret = decryptTicketQrSecret(ep.secretEncrypted) ?? '';
        const sig = secret ? signWebhookPayload(secret, timestampSec, rawBody) : '';

        let statusCode: number | null = null;
        let ok = false;
        let errorMessage: string | null = null;
        try {
            if (process.env.NODE_ENV === 'production' && !await isPublicHttpsUrl(ep.url)) {
                throw new Error('La dirección no es pública o no responde.');
            }
            const res = await fetch(ep.url, {
                // Una redirección podría apuntar a la red interna.
                redirect: 'manual',
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'X-SimpleTickets-Event': input.eventName,
                    'X-SimpleTickets-Timestamp': timestampSec,
                    'X-SimpleTickets-Signature': `v1=${sig}`,
                },
                body: rawBody,
                signal: AbortSignal.timeout(5000),
            });
            statusCode = res.status;
            ok = res.ok;
            if (!res.ok) errorMessage = `HTTP ${res.status}`;
        } catch (err) {
            errorMessage = err instanceof Error ? err.message.slice(0, 300) : 'Error de red';
        }

        if (ok) delivered += 1;
        const now = new Date();
        await db.insert(ticketWebhookDeliveries).values({
            accountId: input.accountId,
            endpointId: ep.id,
            eventName: input.eventName,
            payload: envelope,
            responseStatus: statusCode,
            status: ok ? 'sent' : 'failed',
            errorMessage,
            deliveredAt: now,
        });
        await db.update(ticketWebhookEndpoints).set({
            lastStatusCode: statusCode,
            lastDeliveredAt: now,
        }).where(eq(ticketWebhookEndpoints.id, ep.id));
    }

    return { dispatched: matching.length, delivered };
}

/**
 * API pública REST v1 para productoras (autenticada por Bearer API Key `stk_live_...`).
 */
export function createTicketsPublicApiV1Router() {
    const app = new Hono<{ Variables: { apiAccountId: string } }>();

    app.use('*', async (c, next) => {
        const auth = c.req.header('authorization') ?? '';
        const token = auth.startsWith('Bearer ') ? auth.slice(7).trim() : '';
        if (!token || !token.startsWith('stk_')) {
            return c.json({ ok: false, error: 'Se requiere header Authorization: Bearer stk_...' }, 401);
        }
        const keyHash = hashOpaqueToken(token);
        const [keyRow] = await db.select()
            .from(ticketApiKeys)
            .where(and(eq(ticketApiKeys.keyHash, keyHash), eq(ticketApiKeys.isActive, true)))
            .limit(1);
        if (!keyRow) {
            return c.json({ ok: false, error: 'API Key inválida o revocada.' }, 401);
        }
        void db.update(ticketApiKeys).set({ lastUsedAt: new Date() }).where(eq(ticketApiKeys.id, keyRow.id));
        c.set('apiAccountId', keyRow.accountId);
        await next();
    });

    app.get('/events', async (c) => {
        const accountId = c.get('apiAccountId');
        const events = await db.select()
            .from(ticketEvents)
            .where(eq(ticketEvents.accountId, accountId))
            .orderBy(desc(ticketEvents.startsAt))
            .limit(100);
        const types = await db.select()
            .from(ticketTypes)
            .where(eq(ticketTypes.accountId, accountId));
        const typesByEvent = new Map<string, Array<typeof ticketTypes.$inferSelect>>();
        for (const t of types) {
            const list = typesByEvent.get(t.eventId) ?? [];
            list.push(t);
            typesByEvent.set(t.eventId, list);
        }

        return c.json({
            ok: true,
            events: events.map((ev) => ({
                id: ev.id,
                slug: ev.slug,
                title: ev.title,
                status: ev.status,
                startsAt: ev.startsAt.toISOString(),
                endsAt: ev.endsAt.toISOString(),
                venueName: ev.venueName,
                ticketTypes: (typesByEvent.get(ev.id) ?? []).map((t) => ({
                    id: t.id,
                    name: t.name,
                    priceAmount: t.priceAmount,
                    quota: t.quota,
                    soldCount: t.soldCount,
                })),
            })),
        });
    });

    app.get('/events/:eventId/orders', async (c) => {
        const accountId = c.get('apiAccountId');
        const eventId = c.req.param('eventId');
        const orders = await db.select()
            .from(ticketOrders)
            .where(and(eq(ticketOrders.accountId, accountId), eq(ticketOrders.eventId, eventId)))
            .orderBy(desc(ticketOrders.createdAt))
            .limit(200);
        return c.json({
            ok: true,
            orders: orders.map((o) => ({
                publicId: o.publicId,
                status: o.status,
                buyerName: `${o.buyerFirstName} ${o.buyerLastName}`.trim(),
                buyerEmail: o.buyerEmail,
                subtotalAmount: o.subtotalAmount,
                discountAmount: o.discountAmount,
                totalAmount: o.totalAmount,
                currency: o.currency,
                createdAt: o.createdAt.toISOString(),
                paidAt: o.paidAt ? o.paidAt.toISOString() : null,
            })),
        });
    });

    app.get('/events/:eventId/attendees', async (c) => {
        const accountId = c.get('apiAccountId');
        const eventId = c.req.param('eventId');
        const rows = await db.select({
            code: tickets.publicCode,
            status: tickets.status,
            seatLabel: tickets.seatLabel,
            checkedInAt: tickets.checkedInAt,
            ticketTypeName: ticketOrderItems.ticketTypeNameSnapshot,
            firstName: ticketAttendees.firstName,
            lastName: ticketAttendees.lastName,
            email: ticketAttendees.email,
        })
            .from(tickets)
            .innerJoin(ticketOrderItems, eq(tickets.orderItemId, ticketOrderItems.id))
            .innerJoin(ticketAttendees, eq(tickets.attendeeId, ticketAttendees.id))
            .where(and(eq(tickets.accountId, accountId), eq(tickets.eventId, eventId)))
            .limit(500);

        return c.json({
            ok: true,
            attendees: rows.map((r) => ({
                code: r.code,
                status: r.status,
                seatLabel: r.seatLabel ?? null,
                ticketTypeName: r.ticketTypeName,
                fullName: `${r.firstName} ${r.lastName}`.trim(),
                email: r.email,
                checkedInAt: r.checkedInAt ? r.checkedInAt.toISOString() : null,
            })),
        });
    });

    return app;
}
