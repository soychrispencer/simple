import { logger } from '@simple/logger';
import { and, desc, eq, inArray, or, sql } from 'drizzle-orm';
import { db } from '../../db/index.js';
import { ticketEvents, ticketOrders, tickets } from '../../db/schema/tickets.js';
import { formatAuthFromAddress, getAuthMailerTransporter } from '../../lib/auth-email.js';
import { getEmailBrandProfileForVertical } from '../../lib/email-brand.js';
import { buildActionEmailPackage, buildActionEmailText, escapeHtml } from '../../lib/email-template.js';
import { computeOrderAccessToken, formatClp, formatEventDateCl, resolveTicketsAppOrigin } from './utils.js';
import { PAID_ORDER_STATUSES } from './pricing.js';

export type BuyerOrderSummaryView = {
    publicId: string;
    status: string;
    totalAmount: number;
    currency: string;
    createdAt: string;
    ticketCount: number;
    orderUrl: string;
    event: {
        title: string;
        slug: string;
        startsAt: string;
        timezone: string;
        venueName: string;
        coverImageUrl: string | null;
    };
};

export async function listBuyerOrdersForUser(input: {
    userId: string;
    email?: string | null;
}): Promise<BuyerOrderSummaryView[]> {
    const normalizedEmail = input.email?.trim().toLowerCase() || '';
    const whereClause = normalizedEmail
        ? or(
            eq(ticketOrders.buyerUserId, input.userId),
            sql`lower(${ticketOrders.buyerEmail}) = ${normalizedEmail}`,
        )
        : eq(ticketOrders.buyerUserId, input.userId);

    const rows = await db
        .select({
            order: ticketOrders,
            event: ticketEvents,
        })
        .from(ticketOrders)
        .innerJoin(ticketEvents, eq(ticketEvents.id, ticketOrders.eventId))
        .where(whereClause)
        .orderBy(desc(ticketOrders.createdAt))
        .limit(30);

    if (rows.length === 0) return [];

    const orderIds = rows.map((r) => r.order.id);
    const ticketCounts = await db
        .select({
            orderId: tickets.orderId,
            count: sql<number>`count(*)::int`,
        })
        .from(tickets)
        .where(inArray(tickets.orderId, orderIds))
        .groupBy(tickets.orderId);

    const countByOrder = new Map(ticketCounts.map((c) => [c.orderId, Number(c.count ?? 0)]));

    return rows.map(({ order, event }) => {
        const token = computeOrderAccessToken(order.id, order.accessTokenHash);
        return {
            publicId: order.publicId,
            status: order.status,
            totalAmount: order.totalAmount,
            currency: order.currency,
            createdAt: order.createdAt.toISOString(),
            ticketCount: countByOrder.get(order.id) ?? 0,
            orderUrl: `/orden/${encodeURIComponent(order.publicId)}?token=${encodeURIComponent(token)}`,
            event: {
                title: event.title,
                slug: event.slug,
                startsAt: event.startsAt.toISOString(),
                timezone: event.timezone,
                venueName: event.venueName,
                coverImageUrl: event.coverImageUrl,
            },
        };
    });
}

export async function recoverBuyerOrdersByEmail(input: {
    email: string;
    originHeader?: string | null;
}): Promise<{ ok: true; message: string }> {
    const normalizedEmail = input.email.trim().toLowerCase();
    const genericMessage =
        'Si existen entradas pagadas asociadas a ese correo, te enviamos un email con tus enlaces directos de acceso.';

    const rows = await db
        .select({
            order: ticketOrders,
            event: ticketEvents,
        })
        .from(ticketOrders)
        .innerJoin(ticketEvents, eq(ticketEvents.id, ticketOrders.eventId))
        .where(
            and(
                sql`lower(${ticketOrders.buyerEmail}) = ${normalizedEmail}`,
                inArray(ticketOrders.status, PAID_ORDER_STATUSES),
            ),
        )
        .orderBy(desc(ticketOrders.createdAt))
        .limit(10);

    if (rows.length === 0) {
        return { ok: true, message: genericMessage };
    }

    const appOrigin = resolveTicketsAppOrigin();
    const links = rows.map(({ order, event }) => {
        const token = computeOrderAccessToken(order.id, order.accessTokenHash);
        const url = `${appOrigin}/orden/${encodeURIComponent(order.publicId)}?token=${encodeURIComponent(token)}`;
        return {
            publicId: order.publicId,
            title: event.title,
            date: formatEventDateCl(event.startsAt, event.timezone),
            total: formatClp(order.totalAmount),
            url,
        };
    });

    const transporter = getAuthMailerTransporter();
    if (!transporter) {
        logger.info('[simpletickets:recover] SMTP no configurado en local. Enlaces generados:', {
            email: normalizedEmail,
            count: links.length,
            firstUrl: links[0]?.url,
        });
        return { ok: true, message: genericMessage };
    }

    try {
        const brand = getEmailBrandProfileForVertical('tickets');
        const listHtml = links
            .map(
                (item) =>
                    `<li style="margin-bottom:10px;"><strong>${escapeHtml(item.title)}</strong> (${escapeHtml(item.date)}) — ${escapeHtml(item.publicId)} · <a href="${escapeHtml(item.url)}">Ver entradas y QR</a></li>`,
            )
            .join('');
        const first = links[0]!;
        const headline = 'Aquí tienes el acceso a tus entradas';
        const buttonLabel = 'Abrir mi entrada más reciente';
        const footnote = 'Por seguridad, no reenvíes estos enlaces a terceros si no deseas transferir tus entradas.';
        const bodyHtml = `
            <p style="margin:0 0 12px;">Encontramos ${links.length} compra(s) asociada(s) a <strong>${escapeHtml(normalizedEmail)}</strong>:</p>
            <ul style="padding-left:18px;margin:12px 0;">${listHtml}</ul>
        `;
        const emailPkg = buildActionEmailPackage({
            brand,
            preheader: 'Tus entradas y códigos QR en SimpleTickets',
            eyebrow: 'Recuperación de entradas',
            headline,
            bodyHtml,
            buttonLabel,
            actionUrl: first.url,
            footnote,
        });

        await transporter.sendMail({
            from: formatAuthFromAddress(brand),
            to: normalizedEmail,
            subject: 'Tus entradas en SimpleTickets',
            html: emailPkg.html,
            text: buildActionEmailText({
                appName: brand.appName,
                headline,
                body: `Encontramos ${links.length} compra(s) asociada(s) a ${normalizedEmail}. Accede aquí: ${first.url}`,
                buttonLabel,
                actionUrl: first.url,
                footnote,
                supportEmail: brand.supportEmail,
            }),
            attachments: emailPkg.attachments,
        });
    } catch (error) {
        logger.error('[simpletickets:recover] failed to send recovery email', error);
    }

    return { ok: true, message: genericMessage };
}
