import { and, asc, eq, gte, inArray, lte, sql } from 'drizzle-orm';
import { db } from '../../db/index.js';
import {
    ticketDeliveries,
    ticketEvents,
    ticketOrderItems,
    ticketOrders,
    ticketOrganizers,
    tickets,
    ticketTokens,
} from '../../db/schema/tickets.js';
import { formatAuthFromAddress, getAuthMailerTransporter } from '../../lib/auth-email.js';
import { getEmailBrandProfileForVertical } from '../../lib/email-brand.js';
import { ensureEmailLogoCache } from '../../lib/email-brand-logo.js';
import { buildActionEmailPackage, buildActionEmailText, escapeHtml } from '../../lib/email-template.js';
import { generateQrPngBuffer } from './issuance.js';
import {
    buildQrPayload,
    computeOrderAccessToken,
    decryptTicketQrSecret,
    formatClp,
    formatEventDateCl,
    resolveTicketsAppOrigin,
} from './utils.js';

export type TicketDeliveryKind =
    | 'confirmation_tickets'
    | 'resend'
    | 'refund'
    | 'event_cancelled'
    | 'event_reminder_24h'
    | 'event_followup';

export async function enqueueTicketDeliveryTx(
    tx: any,
    input: {
        accountId: string;
        orderId: string;
        recipientEmail: string;
        kind: TicketDeliveryKind;
        payload?: Record<string, unknown>;
    },
) {
    const [delivery] = await tx.insert(ticketDeliveries).values({
        accountId: input.accountId,
        orderId: input.orderId,
        recipientEmail: input.recipientEmail.trim().toLowerCase(),
        kind: input.kind,
        status: 'queued',
        attempts: 0,
        nextRetryAt: new Date(),
        payload: input.payload ?? {},
    }).returning();
    return delivery;
}

export async function deliverSingleTicketEmail(deliveryId: string): Promise<{ status: 'sent' | 'failed' | 'skipped'; error?: string }> {
    const [delivery] = await db.select()
        .from(ticketDeliveries)
        .where(eq(ticketDeliveries.id, deliveryId))
        .limit(1);
    if (!delivery || delivery.status === 'sent') {
        return { status: 'skipped' };
    }

    const [order] = await db.select()
        .from(ticketOrders)
        .where(eq(ticketOrders.id, delivery.orderId))
        .limit(1);
    if (!order) {
        await db.update(ticketDeliveries)
            .set({ status: 'failed', errorMessage: 'Orden no encontrada' })
            .where(eq(ticketDeliveries.id, deliveryId));
        return { status: 'failed', error: 'Orden no encontrada' };
    }

    const [event] = await db.select()
        .from(ticketEvents)
        .where(eq(ticketEvents.id, order.eventId))
        .limit(1);
    if (!event) {
        await db.update(ticketDeliveries)
            .set({ status: 'failed', errorMessage: 'Evento no encontrado' })
            .where(eq(ticketDeliveries.id, deliveryId));
        return { status: 'failed', error: 'Evento no encontrado' };
    }

    const [organizer] = await db.select()
        .from(ticketOrganizers)
        .where(eq(ticketOrganizers.id, event.organizerId))
        .limit(1);

    const transporter = getAuthMailerTransporter();
    if (!transporter) {
        const message = 'SMTP no configurado en este entorno.';
        await db.update(ticketDeliveries)
            .set({
                status: 'skipped',
                attempts: sql`${ticketDeliveries.attempts} + 1`,
                errorMessage: message,
            })
            .where(eq(ticketDeliveries.id, deliveryId));
        return { status: 'skipped', error: message };
    }

    await ensureEmailLogoCache();
    const brand = getEmailBrandProfileForVertical('tickets');
    const appOrigin = resolveTicketsAppOrigin();
    const orderToken = computeOrderAccessToken(order.id, order.accessTokenHash);
    const orderUrl = `${appOrigin}/orden/${encodeURIComponent(order.publicId)}?token=${encodeURIComponent(orderToken)}`;

    let subject = `${brand.appName}: tus entradas para ${event.title}`;
    let headline = `Tus entradas para ${event.title}`;
    let bodyHtml: string;
    let textBody: string;
    let buttonLabel = 'Ver entradas y descargar PDF';
    const extraAttachments: Array<{ filename: string; content: Buffer; cid?: string; contentType?: string }> = [];

    if (delivery.kind === 'refund' || delivery.kind === 'event_cancelled') {
        subject = delivery.kind === 'event_cancelled'
            ? `${brand.appName}: evento cancelado — ${event.title}`
            : `${brand.appName}: devolución registrada (${order.publicId})`;
        headline = delivery.kind === 'event_cancelled'
            ? `Evento cancelado: ${event.title}`
            : `Devolución de tu orden ${order.publicId}`;
        const reason = typeof delivery.payload?.reason === 'string' ? delivery.payload.reason : '';
        bodyHtml = `<p style="margin:0 0 12px;">Hola ${escapeHtml(order.buyerFirstName)}, te confirmamos la actualización de tu orden <strong>${escapeHtml(order.publicId)}</strong> por <strong>${escapeHtml(formatClp(order.totalAmount))}</strong>.</p>${reason ? `<p style="margin:0 0 12px;color:#525252;">Motivo: ${escapeHtml(reason)}</p>` : ''}<p style="margin:0;">Las entradas asociadas fueron anuladas y no son válidas para el ingreso.</p>`;
        textBody = `${headline}. Orden ${order.publicId}.`;
        buttonLabel = 'Ver estado de la orden';
    } else if (delivery.kind === 'event_reminder_24h') {
        const dateLabel = formatEventDateCl(event.startsAt, event.timezone);
        subject = `${brand.appName}: recordatorio — mañana es ${event.title}`;
        headline = `¡Nos vemos pronto en ${event.title}!`;
        bodyHtml = `<p style="margin:0 0 10px;">Hola <strong>${escapeHtml(order.buyerFirstName)}</strong>, te recordamos los datos para tu ingreso:</p><p style="margin:0 0 12px;color:#525252;"><strong>${escapeHtml(event.title)}</strong><br/>${escapeHtml(dateLabel)}<br/>${escapeHtml(event.venueName)} · ${escapeHtml(event.venueAddress)}</p>${event.attendeeInfo ? `<p style="margin:0 0 12px;color:#525252;">${escapeHtml(event.attendeeInfo)}</p>` : ''}<p style="margin:0;">Ten a mano tu código QR o descarga tus PDF antes de llegar al acceso.</p>`;
        textBody = `Recordatorio: ${event.title} el ${dateLabel} en ${event.venueName}. Revisa tus entradas en ${orderUrl}`;
        buttonLabel = 'Abrir mis entradas QR';
    } else if (delivery.kind === 'event_followup') {
        subject = `${brand.appName}: gracias por asistir a ${event.title}`;
        headline = `Gracias por ser parte de ${event.title}`;
        bodyHtml = `<p style="margin:0 0 12px;">Hola <strong>${escapeHtml(order.buyerFirstName)}</strong>, esperamos que hayas disfrutado <strong>${escapeHtml(event.title)}</strong> organizado por ${escapeHtml(organizer?.displayName ?? 'Organizador')}.</p><p style="margin:0;">Puedes seguir descubriendo próximos eventos sin comisiones por entrada en SimpleTickets.</p>`;
        textBody = `Gracias por asistir a ${event.title}.`;
        buttonLabel = 'Ver mi orden';
    } else {
        const orderTickets = await db.select()
            .from(tickets)
            .where(eq(tickets.orderId, order.id))
            .orderBy(asc(tickets.createdAt));

        const items = await db.select()
            .from(ticketOrderItems)
            .where(eq(ticketOrderItems.orderId, order.id));
        const itemMap = new Map(items.map((item) => [item.id, item]));

        const ticketBlocks: string[] = [];
        for (const [idx, t] of orderTickets.entries()) {
            const [tok] = await db.select()
                .from(ticketTokens)
                .where(eq(ticketTokens.ticketId, t.id))
                .limit(1);
            const rawToken = tok?.tokenEncrypted ? decryptTicketQrSecret(tok.tokenEncrypted) : null;
            const qrPayload = rawToken ? buildQrPayload(rawToken) : t.publicCode;
            const qrBuffer = await generateQrPngBuffer(qrPayload);
            const cid = `ticket-qr-${idx}@simpletickets`;
            extraAttachments.push({
                filename: `${t.publicCode}.png`,
                content: qrBuffer,
                cid,
                contentType: 'image/png',
            });
            const typeName = itemMap.get(t.orderItemId)?.ticketTypeNameSnapshot ?? 'Entrada';
            ticketBlocks.push(`
                <div style="border:1px solid #e5e5e5;border-radius:12px;padding:14px;margin:12px 0;background:#fafafa;">
                    <div style="font-size:12px;font-weight:700;color:#0E7490;">${escapeHtml(typeName)} · ${escapeHtml(t.publicCode)}</div>
                    <div style="margin-top:10px;text-align:center;">
                        <img src="cid:${cid}" alt="QR ${escapeHtml(t.publicCode)}" width="176" height="176" style="display:inline-block;border-radius:8px;background:#ffffff;padding:6px;border:1px solid #e5e5e5;" />
                    </div>
                </div>
            `);
        }

        const dateLabel = formatEventDateCl(event.startsAt, event.timezone);
        bodyHtml = `
            <p style="margin:0 0 10px;">Hola <strong>${escapeHtml(order.buyerFirstName)}</strong>, tu compra fue confirmada.</p>
            <p style="margin:0 0 12px;color:#525252;">
                <strong>${escapeHtml(event.title)}</strong><br/>
                ${escapeHtml(dateLabel)}<br/>
                ${escapeHtml(event.venueName)} · ${escapeHtml(event.venueAddress)}<br/>
                Organiza: ${escapeHtml(organizer?.displayName ?? 'Organizador')}
            </p>
            ${ticketBlocks.join('')}
            <p style="margin:12px 0 0;font-size:12px;color:#737373;">Orden ${escapeHtml(order.publicId)} · Total: ${order.totalAmount <= 0 ? 'Gratis' : escapeHtml(formatClp(order.totalAmount))} · Comisión SimpleTickets: $0.</p>
        `;
        textBody = `Hola ${order.buyerFirstName}, tus entradas para ${event.title} (${dateLabel}, ${event.venueName}) están listas. Orden: ${order.publicId}. Descárgalas en ${orderUrl}`;
    }

    const mail = buildActionEmailPackage({
        brand,
        preheader: subject,
        eyebrow: 'SimpleTickets',
        headline,
        bodyHtml,
        buttonLabel,
        actionUrl: orderUrl,
        footnote: `Organizado por ${organizer?.displayName ?? 'Organizador'}. Si necesitas ayuda con este evento escribe a ${organizer?.supportEmail || organizer?.contactEmail || brand.supportEmail}.`,
    });

    try {
        const info = await transporter.sendMail({
            from: formatAuthFromAddress(brand),
            to: delivery.recipientEmail,
            subject,
            text: buildActionEmailText({
                appName: brand.appName,
                headline,
                body: textBody,
                buttonLabel,
                actionUrl: orderUrl,
                footnote: `Organizado por ${organizer?.displayName ?? 'Organizador'}.`,
                supportEmail: organizer?.supportEmail || organizer?.contactEmail || brand.supportEmail,
            }),
            html: mail.html,
            attachments: [...mail.attachments, ...extraAttachments],
        });

        await db.update(ticketDeliveries).set({
            status: 'sent',
            attempts: sql`${ticketDeliveries.attempts} + 1`,
            providerMessageId: info?.messageId ?? null,
            errorMessage: null,
            sentAt: new Date(),
        }).where(eq(ticketDeliveries.id, deliveryId));

        return { status: 'sent' };
    } catch (error) {
        const errMsg = error instanceof Error ? error.message.slice(0, 400) : 'Error enviando correo';
        const attemptsNext = (delivery.attempts ?? 0) + 1;
        const maxAttempts = 5;
        const backoffMinutes = Math.min(60, 2 ** attemptsNext);
        await db.update(ticketDeliveries).set({
            status: attemptsNext >= maxAttempts ? 'failed' : 'queued',
            attempts: attemptsNext,
            nextRetryAt: new Date(Date.now() + backoffMinutes * 60_000),
            errorMessage: errMsg,
        }).where(eq(ticketDeliveries.id, deliveryId));
        return { status: 'failed', error: errMsg };
    }
}

export async function processPendingTicketDeliveries(limit = 20): Promise<{ processed: number; sent: number }> {
    const due = await db.select({ id: ticketDeliveries.id })
        .from(ticketDeliveries)
        .where(and(
            eq(ticketDeliveries.status, 'queued'),
            lte(ticketDeliveries.nextRetryAt, new Date()),
        ))
        .orderBy(asc(ticketDeliveries.nextRetryAt))
        .limit(limit);

    let sent = 0;
    for (const row of due) {
        const res = await deliverSingleTicketEmail(row.id);
        if (res.status === 'sent') sent += 1;
    }
    return { processed: due.length, sent };
}

/**
 * Programa recordatorios automáticos 24h antes del inicio del evento
 * y agradecimientos post-evento para órdenes pagadas (idempotente por orden + tipo).
 */
export async function scheduleEventRemindersAndFollowups(): Promise<{ remindersQueued: number; followupsQueued: number }> {
    const now = new Date();
    const in24h = new Date(now.getTime() + 24 * 3600_000);
    const twoHoursAgo = new Date(now.getTime() - 2 * 3600_000);
    const twoDaysAgo = new Date(now.getTime() - 48 * 3600_000);

    const [upcomingEvents, finishedEvents] = await Promise.all([
        db.select({ id: ticketEvents.id, accountId: ticketEvents.accountId })
            .from(ticketEvents)
            .where(and(
                inArray(ticketEvents.status, ['published', 'sold_out']),
                gte(ticketEvents.startsAt, now),
                lte(ticketEvents.startsAt, in24h),
            ))
            .limit(20),
        db.select({ id: ticketEvents.id, accountId: ticketEvents.accountId })
            .from(ticketEvents)
            .where(and(
                inArray(ticketEvents.status, ['published', 'sold_out', 'completed']),
                gte(ticketEvents.endsAt, twoDaysAgo),
                lte(ticketEvents.endsAt, twoHoursAgo),
            ))
            .limit(20),
    ]);

    let remindersQueued = 0;
    let followupsQueued = 0;

    for (const ev of upcomingEvents) {
        const paidOrders = await db.select({ id: ticketOrders.id, buyerEmail: ticketOrders.buyerEmail })
            .from(ticketOrders)
            .where(and(eq(ticketOrders.eventId, ev.id), eq(ticketOrders.status, 'paid')))
            .limit(200);
        if (paidOrders.length === 0) continue;
        const existing = await db.select({ orderId: ticketDeliveries.orderId })
            .from(ticketDeliveries)
            .where(and(
                inArray(ticketDeliveries.orderId, paidOrders.map((o) => o.id)),
                eq(ticketDeliveries.kind, 'event_reminder_24h'),
            ));
        const sentSet = new Set(existing.map((r) => r.orderId));
        for (const ord of paidOrders) {
            if (sentSet.has(ord.id)) continue;
            await db.insert(ticketDeliveries).values({
                accountId: ev.accountId,
                orderId: ord.id,
                recipientEmail: ord.buyerEmail,
                kind: 'event_reminder_24h',
                status: 'queued',
                attempts: 0,
                nextRetryAt: now,
                payload: {},
            });
            remindersQueued += 1;
        }
    }

    for (const ev of finishedEvents) {
        const paidOrders = await db.select({ id: ticketOrders.id, buyerEmail: ticketOrders.buyerEmail })
            .from(ticketOrders)
            .where(and(eq(ticketOrders.eventId, ev.id), eq(ticketOrders.status, 'paid')))
            .limit(200);
        if (paidOrders.length === 0) continue;
        const existing = await db.select({ orderId: ticketDeliveries.orderId })
            .from(ticketDeliveries)
            .where(and(
                inArray(ticketDeliveries.orderId, paidOrders.map((o) => o.id)),
                eq(ticketDeliveries.kind, 'event_followup'),
            ));
        const sentSet = new Set(existing.map((r) => r.orderId));
        for (const ord of paidOrders) {
            if (sentSet.has(ord.id)) continue;
            await db.insert(ticketDeliveries).values({
                accountId: ev.accountId,
                orderId: ord.id,
                recipientEmail: ord.buyerEmail,
                kind: 'event_followup',
                status: 'queued',
                attempts: 0,
                nextRetryAt: now,
                payload: {},
            });
            followupsQueued += 1;
        }
    }

    return { remindersQueued, followupsQueued };
}
