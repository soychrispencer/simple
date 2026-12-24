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
    ticketTransfers,
} from '../../db/schema/tickets.js';
import { formatAuthFromAddress, getAuthMailerTransporter } from '../../lib/auth-email.js';
import { getEmailBrandProfileForVertical } from '../../lib/email-brand.js';
import { ensureEmailLogoCache } from '../../lib/email-brand-logo.js';
import { buildActionEmailPackage, buildActionEmailText, escapeHtml } from '../../lib/email-template.js';
import { generateQrPngBuffer } from './issuance.js';
import { plainTextToHtml } from './mailer.js';
import { getQrReleaseAt } from './order-view.js';
import { resolveEventSettings } from './pricing.js';
import {
    buildQrPayload,
    computeOrderAccessToken,
    computeTicketAccessToken,
    decryptTicketQrSecret,
    formatClp,
    formatEventDateCl,
    resolveTicketsAppOrigin,
} from './utils.js';

export type TicketDeliveryKind =
    | 'confirmation_tickets'
    | 'resend'
    | 'attendee_ticket'
    /** Aviso con texto ya redactado en el payload: subject, headline, body, buttonLabel, actionUrl. */
    | 'notice'
    | 'event_changed'
    | 'qr_released'
    | 'payment_recovery'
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
    let isPartialRecipient = false;
    const extraAttachments: Array<{ filename: string; content: Buffer; cid?: string; contentType?: string }> = [];

    let actionUrl = orderUrl;
    const custom = delivery.payload ?? {};
    if (typeof custom.body === 'string' && ['notice', 'event_changed', 'qr_released', 'payment_recovery'].includes(delivery.kind)) {
        subject = `${brand.appName}: ${String(custom.subject ?? event.title)}`;
        headline = String(custom.headline ?? event.title);
        bodyHtml = plainTextToHtml(custom.body);
        textBody = custom.body;
        buttonLabel = String(custom.buttonLabel ?? 'Ver mi compra');
        if (typeof custom.actionPath === 'string') actionUrl = `${appOrigin}${custom.actionPath}`;
    } else if (delivery.kind === 'refund' || delivery.kind === 'event_cancelled') {
        subject = delivery.kind === 'event_cancelled'
            ? `${brand.appName}: evento cancelado — ${event.title}`
            : `${brand.appName}: devolución registrada (${order.publicId})`;
        headline = delivery.kind === 'event_cancelled'
            ? `Evento cancelado: ${event.title}`
            : `Devolución de tu orden ${order.publicId}`;
        const reason = typeof delivery.payload?.reason === 'string' ? delivery.payload.reason : '';
        bodyHtml = `<p style="margin:0 0 12px;">Hola ${escapeHtml(order.buyerFirstName)}, ${escapeHtml(describeRefund(order, delivery.payload ?? {}))}</p>${reason ? `<p style="margin:0 0 12px;color:#525252;">Motivo: ${escapeHtml(reason)}</p>` : ''}<p style="margin:0;">Las entradas incluidas fueron anuladas y no son válidas para el ingreso.</p>`;
        textBody = `${headline}. ${describeRefund(order, delivery.payload ?? {})}`;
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
        bodyHtml = `<p style="margin:0 0 12px;">Hola <strong>${escapeHtml(order.buyerFirstName)}</strong>, esperamos que hayas disfrutado <strong>${escapeHtml(event.title)}</strong> organizado por ${escapeHtml(organizer?.displayName ?? 'Organizador')}.</p><p style="margin:0;">¿Nos cuentas cómo estuvo? Tu opinión ayuda a otras personas y al organizador.</p>`;
        textBody = `Gracias por asistir a ${event.title}.`;
        buttonLabel = 'Contar cómo estuvo';
    } else {
        // Un asistente o nuevo titular recibe solo sus entradas, nunca las del resto de la compra.
        const transferred = delivery.payload?.transferredTicketCode;
        const onlyCodes: string[] | null = Array.isArray(delivery.payload?.ticketCodes)
            ? delivery.payload.ticketCodes.map(String)
            : typeof transferred === 'string' ? [transferred] : null;
        isPartialRecipient = onlyCodes !== null;
        const orderTickets = await db.select()
            .from(tickets)
            .where(and(
                eq(tickets.orderId, order.id),
                inArray(tickets.status, ['valid', 'used']),
                ...(onlyCodes ? [inArray(tickets.publicCode, onlyCodes)] : []),
            ))
            .orderBy(asc(tickets.createdAt));

        const items = await db.select()
            .from(ticketOrderItems)
            .where(eq(ticketOrderItems.orderId, order.id));
        const itemMap = new Map(items.map((item) => [item.id, item]));

        const settings = resolveEventSettings(event.settings);
        const releaseAt = getQrReleaseAt(event, settings);
        const givenAway = await listGivenAwayTicketIds(order.id, order.buyerEmail);
        const ticketBlocks: string[] = [];
        for (const [idx, t] of orderTickets.entries()) {
            if (!onlyCodes && givenAway.has(t.id)) continue;
            const [tok] = await db.select()
                .from(ticketTokens)
                .where(eq(ticketTokens.ticketId, t.id))
                .limit(1);
            if (onlyCodes && tok) {
                actionUrl = `${appOrigin}/entrada/${encodeURIComponent(t.publicCode)}?t=${encodeURIComponent(computeTicketAccessToken(t.id, tok.tokenHash))}`;
            }
            const rawToken = tok?.tokenEncrypted ? decryptTicketQrSecret(tok.tokenEncrypted) : null;
            const typeName = [itemMap.get(t.orderItemId)?.ticketTypeNameSnapshot ?? 'Entrada', t.seatLabel].filter(Boolean).join(' · ');
            let qrHtml = '';
            if (rawToken && !settings.dynamicQr && !releaseAt) {
                const cid = `ticket-qr-${idx}@simpletickets`;
                extraAttachments.push({ filename: `${t.publicCode}.png`, content: await generateQrPngBuffer(buildQrPayload(rawToken)), cid, contentType: 'image/png' });
                qrHtml = `<div style="margin-top:10px;text-align:center;"><img src="cid:${cid}" alt="QR ${escapeHtml(t.publicCode)}" width="176" height="176" style="display:inline-block;border-radius:8px;background:#ffffff;padding:6px;border:1px solid #e5e5e5;" /></div>`;
            }
            const linkHtml = onlyCodes && orderTickets.length > 1
                ? `<div style="margin-top:8px;"><a href="${escapeHtml(actionUrl)}">Abrir esta entrada</a></div>` : '';
            ticketBlocks.push(`<div style="border:1px solid #e5e5e5;border-radius:12px;padding:14px;margin:12px 0;background:#fafafa;"><div style="font-size:12px;font-weight:700;color:#0E7490;">${escapeHtml(typeName)} · ${escapeHtml(t.publicCode)}</div>${qrHtml}${linkHtml}</div>`);
        }
        if (releaseAt) ticketBlocks.push(`<p style="margin:12px 0;">Los códigos QR se liberan el ${escapeHtml(formatEventDateCl(releaseAt, event.timezone))}. Te avisaremos por correo.</p>`);
        else if (settings.dynamicQr) ticketBlocks.push('<p style="margin:12px 0;">Este evento usa un QR que cambia solo para evitar copias: ábrelo desde tu teléfono al llegar.</p>');

        const dateLabel = formatEventDateCl(event.startsAt, event.timezone);
        bodyHtml = `
            <p style="margin:0 0 10px;">Hola${isPartialRecipient ? '' : ` <strong>${escapeHtml(order.buyerFirstName)}</strong>`}, ${isPartialRecipient ? 'tienes una entrada para este evento' : 'tu compra fue confirmada'}.</p>
            <p style="margin:0 0 12px;color:#525252;">
                <strong>${escapeHtml(event.title)}</strong><br/>
                ${escapeHtml(dateLabel)}<br/>
                ${escapeHtml(event.venueName)} · ${escapeHtml(event.venueAddress)}<br/>
                Organiza: ${escapeHtml(organizer?.displayName ?? 'Organizador')}
            </p>
            ${ticketBlocks.join('')}
            ${isPartialRecipient ? '' : `<p style="margin:12px 0 0;font-size:12px;color:#737373;">Orden ${escapeHtml(order.publicId)} · Total: ${order.totalAmount <= 0 ? 'Gratis' : escapeHtml(formatClp(order.totalAmount))} · Comisión SimpleTickets: $0.</p>`}
        `;
        textBody = `Hola ${order.buyerFirstName}, tus entradas para ${event.title} (${dateLabel}, ${event.venueName}) están listas. Orden: ${order.publicId}. Descárgalas en ${orderUrl}`;
    }

    // El enlace de la orden abre todas las entradas: solo se entrega a quien compró.
    if (isPartialRecipient) {
        buttonLabel = 'Abrir mi entrada';
        textBody = `Tienes una entrada para ${event.title}. Ábrela en ${actionUrl}`;
    }

    const mail = buildActionEmailPackage({
        brand,
        preheader: subject,
        eyebrow: 'SimpleTickets',
        headline,
        bodyHtml,
        buttonLabel,
        actionUrl,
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
                actionUrl,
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

function describeRefund(order: typeof ticketOrders.$inferSelect, payload: Record<string, unknown>): string {
    const money = Number(payload.amount ?? 0);
    const credit = typeof payload.creditCode === 'string' ? payload.creditCode : null;
    const giftCard = Number(payload.giftCardAmount ?? 0);
    const parts = [`actualizamos tu orden ${order.publicId}.`];
    if (credit) parts.push(`Tienes ${formatClp(money)} de saldo para próximos eventos con el código ${credit}.`);
    else if (money > 0 && payload.manual) parts.push(`El organizador te transferirá ${formatClp(money)}.`);
    else if (money > 0) parts.push(`Devolvimos ${formatClp(money)} a tu medio de pago. Puede tardar algunos días en aparecer.`);
    if (giftCard > 0) parts.push(`También volvieron ${formatClp(giftCard)} a tu tarjeta de regalo.`);
    if (payload.pendingRefund) parts.push('El organizador se pondrá en contacto contigo por la devolución.');
    return parts.join(' ');
}

/** Entradas que quien compró ya transfirió a otra persona. */
async function listGivenAwayTicketIds(orderId: string, buyerEmail: string): Promise<Set<string>> {
    const rows = await db.select().from(ticketTransfers).where(eq(ticketTransfers.fromOrderId, orderId)).orderBy(asc(ticketTransfers.transferredAt));
    const last = new Map(rows.map((r) => [r.ticketId, r.toEmail.toLowerCase()]));
    return new Set([...last].filter(([, email]) => email !== buyerEmail.toLowerCase()).map(([id]) => id));
}

/** Encola un correo por orden pagada del evento, una sola vez por tipo. */
export async function queueEventNotice(eventId: string, kind: TicketDeliveryKind, payload: Record<string, unknown> = {}, options?: { repeat?: boolean }): Promise<number> {
    const result = await db.execute(sql`
        INSERT INTO ticket_deliveries (account_id, order_id, recipient_email, kind, status, attempts, next_retry_at, payload)
        SELECT o.account_id, o.id, o.buyer_email, ${kind}, 'queued', 0, now(), ${JSON.stringify(payload)}::jsonb
        FROM ticket_orders o
        WHERE o.event_id = ${eventId} AND o.status IN ('paid', 'partially_refunded') AND o.channel <> 'addons' AND o.buyer_email <> ''
          ${options?.repeat ? sql`` : sql`AND NOT EXISTS (SELECT 1 FROM ticket_deliveries d WHERE d.order_id = o.id AND d.kind = ${kind})`}
        RETURNING id`);
    return (result as unknown as { rows?: unknown[]; length?: number }).rows?.length ?? (result as unknown as unknown[]).length ?? 0;
}

/** Recordatorio 24 h antes, aviso de QR disponible y agradecimiento posterior. */
export async function scheduleEventRemindersAndFollowups(): Promise<{ remindersQueued: number; followupsQueued: number }> {
    const now = new Date();
    const hours = (n: number) => new Date(now.getTime() + n * 3_600_000);
    const [upcoming, releasing, finished] = await Promise.all([
        db.select({ id: ticketEvents.id }).from(ticketEvents).where(and(
            inArray(ticketEvents.status, ['published', 'sold_out', 'sales_paused']), gte(ticketEvents.startsAt, now), lte(ticketEvents.startsAt, hours(24)),
        )),
        db.select().from(ticketEvents).where(and(
            inArray(ticketEvents.status, ['published', 'sold_out', 'sales_paused']), gte(ticketEvents.startsAt, now),
            sql`(${ticketEvents.settings}->>'qrReleaseHours') IS NOT NULL`,
            sql`${ticketEvents.startsAt} - make_interval(hours => (${ticketEvents.settings}->>'qrReleaseHours')::int) <= now()`,
        )),
        db.select({ id: ticketEvents.id }).from(ticketEvents).where(and(
            inArray(ticketEvents.status, ['published', 'sold_out', 'sales_paused', 'completed']), gte(ticketEvents.endsAt, hours(-48)), lte(ticketEvents.endsAt, hours(-2)),
        )),
    ]);
    let remindersQueued = 0;
    let followupsQueued = 0;
    for (const ev of upcoming) remindersQueued += await queueEventNotice(ev.id, 'event_reminder_24h');
    for (const ev of releasing) {
        remindersQueued += await queueEventNotice(ev.id, 'qr_released', {
            subject: `tus códigos QR para ${ev.title} ya están disponibles`,
            headline: 'Tus códigos QR ya están disponibles',
            body: `Ya puedes abrir las entradas de ${ev.title}.\n\n${formatEventDateCl(ev.startsAt, ev.timezone)}\n${ev.venueName} · ${ev.venueAddress}`,
            buttonLabel: 'Ver mis códigos QR',
        });
    }
    for (const ev of finished) followupsQueued += await queueEventNotice(ev.id, 'event_followup');
    return { remindersQueued, followupsQueued };
}
