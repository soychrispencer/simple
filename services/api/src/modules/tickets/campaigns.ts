import { and, desc, eq, sql, type SQL } from 'drizzle-orm';
import { db } from '../../db/index.js';
import { ticketCampaignRecipients, ticketCampaigns, ticketEmailOptouts, ticketEvents, ticketOrders, ticketOrganizers } from '../../db/schema/tickets.js';
import { deliverSingleTicketEmail, enqueueTicketDeliveryTx } from './deliveries.js';
import { buildUnsubscribeUrl, sendTicketsMail, verifyUnsubscribe } from './mailer.js';
import { formatEventDateCl, logTicketAudit, resolveTicketsAppOrigin, TicketDomainError } from './utils.js';
import type { CreateTicketCampaignInput, TicketCampaignView } from '@simple/types';

const MAX_CAMPAIGNS_PER_DAY = 10;

function resultRows<T>(result: unknown): T[] {
    return ((result as { rows?: T[] }).rows ?? result) as T[];
}

/** Destinatarios según público. Las novedades solo van a quien las aceptó y no se dio de baja. */
function audienceQuery(event: typeof ticketEvents.$inferSelect, audience: string): SQL {
    const notOptedOut = sql`NOT EXISTS (SELECT 1 FROM ticket_email_optouts x WHERE x.account_id = ${event.accountId} AND x.email = lower(src.email))`;
    if (audience === 'followers') {
        return sql`SELECT email, name FROM (SELECT u.email, COALESCE(u.name, '') AS name FROM ticket_follows f JOIN users u ON u.id = f.user_id WHERE f.organizer_id = ${event.organizerId}) src WHERE ${notOptedOut}`;
    }
    if (audience === 'subscribers') {
        return sql`SELECT email, name FROM (SELECT o.buyer_email AS email, o.buyer_first_name AS name FROM ticket_orders o WHERE o.account_id = ${event.accountId} AND o.marketing_opt_in AND o.status IN ('paid', 'partially_refunded')) src WHERE src.email <> '' AND ${notOptedOut}`;
    }
    const status = audience === 'admitted' ? sql`t.status = 'used'` : audience === 'not_admitted' ? sql`t.status = 'valid'` : sql`t.status IN ('valid', 'used')`;
    return sql`SELECT a.email, a.first_name AS name FROM tickets t JOIN ticket_attendees a ON a.id = t.attendee_id WHERE t.event_id = ${event.id} AND ${status} AND a.email <> ''`;
}

async function insertCampaign(input: {
    event: typeof ticketEvents.$inferSelect;
    kind: TicketCampaignView['kind'];
    audience: TicketCampaignView['audience'];
    subject: string;
    body: string;
    actorUserId: string | null;
}): Promise<{ id: string; recipients: number }> {
    return db.transaction(async (tx) => {
        const [campaign] = await tx.insert(ticketCampaigns).values({
            accountId: input.event.accountId, eventId: input.event.id, kind: input.kind, audience: input.audience,
            subject: input.subject.trim(), body: input.body.trim(), createdByUserId: input.actorUserId,
        }).returning();
        const inserted = resultRows(await tx.execute(sql`
            INSERT INTO ticket_campaign_recipients (campaign_id, email, name)
            SELECT ${campaign!.id}::uuid, lower(q.email), left(MAX(q.name), 240) FROM (${audienceQuery(input.event, input.audience)}) q GROUP BY lower(q.email)
            RETURNING id`));
        if (inserted.length === 0) {
            await tx.update(ticketCampaigns).set({ status: 'sent', finishedAt: new Date() }).where(eq(ticketCampaigns.id, campaign!.id));
        }
        return { id: campaign!.id, recipients: inserted.length };
    });
}

export async function createCampaign(accountId: string, actorUserId: string, data: CreateTicketCampaignInput): Promise<{ id: string; recipients: number }> {
    const [event] = await db.select().from(ticketEvents).where(and(eq(ticketEvents.id, data.eventId), eq(ticketEvents.accountId, accountId)));
    if (!event) throw new TicketDomainError('Evento no encontrado.', 'EVENT_NOT_FOUND', 404);
    const [recent] = await db.select({ count: sql<number>`COUNT(*)::int` }).from(ticketCampaigns)
        .where(and(eq(ticketCampaigns.accountId, accountId), sql`${ticketCampaigns.kind} <> 'new_event'`, sql`${ticketCampaigns.createdAt} > now() - interval '1 day'`));
    if ((recent?.count ?? 0) >= MAX_CAMPAIGNS_PER_DAY) {
        throw new TicketDomainError(`Puedes enviar hasta ${MAX_CAMPAIGNS_PER_DAY} mensajes masivos por día.`, 'CAMPAIGN_LIMIT', 429);
    }
    const created = await insertCampaign({ ...data, event, kind: data.audience === 'subscribers' ? 'marketing' : 'attendees', actorUserId });
    await logTicketAudit({
        accountId, eventId: event.id, actorUserId, entityType: 'campaign', entityId: created.id, action: 'create',
        metadata: { audience: data.audience, recipients: created.recipients },
    });
    return created;
}

/** Avisa a quienes siguen al organizador la primera vez que se publica un evento. */
export async function announceNewEvent(eventId: string): Promise<void> {
    const [event] = await db.select().from(ticketEvents).where(eq(ticketEvents.id, eventId));
    if (!event || event.status !== 'published' || event.visibility !== 'public') return;
    // Una serie de fechas se anuncia una sola vez.
    const [already] = await db.select({ id: ticketCampaigns.id }).from(ticketCampaigns).innerJoin(ticketEvents, eq(ticketEvents.id, ticketCampaigns.eventId))
        .where(and(eq(ticketCampaigns.kind, 'new_event'), event.seriesId ? eq(ticketEvents.seriesId, event.seriesId) : eq(ticketEvents.id, event.id))).limit(1);
    if (already) return;
    const organizer = await db.query.ticketOrganizers.findFirst({ where: eq(ticketOrganizers.id, event.organizerId) });
    await insertCampaign({
        event, kind: 'new_event', audience: 'followers', actorUserId: null,
        subject: `${organizer?.displayName ?? 'Un organizador que sigues'} publicó ${event.title}`.slice(0, 160),
        body: `${event.title}\n${formatEventDateCl(event.startsAt, event.timezone)}\n${event.venueName}\n\nLas entradas ya están disponibles.`,
    });
}

export async function listCampaigns(accountId: string, eventId?: string | null): Promise<TicketCampaignView[]> {
    const count = (status: string) => sql<number>`COUNT(${ticketCampaignRecipients.id}) FILTER (WHERE ${ticketCampaignRecipients.status} = ${sql.raw(`'${status}'`)})::int`;
    const rows = await db.select({
        campaign: ticketCampaigns, eventTitle: ticketEvents.title,
        recipients: sql<number>`COUNT(${ticketCampaignRecipients.id})::int`, sent: count('sent'), failed: count('failed'), skipped: count('skipped'),
    }).from(ticketCampaigns)
        .leftJoin(ticketEvents, eq(ticketEvents.id, ticketCampaigns.eventId))
        .leftJoin(ticketCampaignRecipients, eq(ticketCampaignRecipients.campaignId, ticketCampaigns.id))
        .where(and(eq(ticketCampaigns.accountId, accountId), ...(eventId ? [eq(ticketCampaigns.eventId, eventId)] : [])))
        .groupBy(ticketCampaigns.id, ticketEvents.title).orderBy(desc(ticketCampaigns.createdAt)).limit(100);
    return rows.map(({ campaign, ...r }) => ({
        id: campaign.id, eventTitle: r.eventTitle, kind: campaign.kind as TicketCampaignView['kind'], audience: campaign.audience as TicketCampaignView['audience'],
        subject: campaign.subject, status: campaign.status as TicketCampaignView['status'], recipients: r.recipients, sent: r.sent, failed: r.failed,
        skipped: r.skipped, createdAt: campaign.createdAt.toISOString(),
    }));
}

/** Envía por tandas. Cada destinatario se reclama antes de enviar, para nunca escribirle dos veces. */
export async function processCampaigns(limit = 40): Promise<number> {
    const claimed = resultRows<{ id: string; campaign_id: string; email: string; name: string }>(await db.execute(sql`
        UPDATE ticket_campaign_recipients SET status = 'sending' WHERE id IN (
            SELECT id FROM ticket_campaign_recipients WHERE status = 'queued' LIMIT ${limit} FOR UPDATE SKIP LOCKED
        ) RETURNING id, campaign_id, email, name`));
    const campaigns = new Map<string, { campaign: typeof ticketCampaigns.$inferSelect; event: typeof ticketEvents.$inferSelect; organizer: typeof ticketOrganizers.$inferSelect }>();
    for (const row of claimed) {
        if (!campaigns.has(row.campaign_id)) {
            const [data] = await db.select({ campaign: ticketCampaigns, event: ticketEvents, organizer: ticketOrganizers }).from(ticketCampaigns)
                .innerJoin(ticketEvents, eq(ticketEvents.id, ticketCampaigns.eventId)).innerJoin(ticketOrganizers, eq(ticketOrganizers.id, ticketEvents.organizerId))
                .where(eq(ticketCampaigns.id, row.campaign_id));
            if (data) campaigns.set(row.campaign_id, data);
        }
        const data = campaigns.get(row.campaign_id);
        const isMarketing = data ? data.campaign.kind !== 'attendees' : false;
        const result = data ? await sendTicketsMail({
            to: row.email,
            subject: data.campaign.subject,
            headline: data.campaign.subject,
            body: `${row.name ? `Hola ${row.name},\n\n` : ''}${data.campaign.body}`,
            buttonLabel: 'Ver el evento',
            actionUrl: `${resolveTicketsAppOrigin()}/evento/${data.event.slug}?utm_source=correo`,
            organizerName: data.organizer.displayName,
            supportEmail: data.organizer.supportEmail ?? data.organizer.contactEmail,
            unsubscribeUrl: isMarketing ? buildUnsubscribeUrl(data.campaign.accountId, row.email) : null,
        }) : { status: 'failed' as const, error: 'Campaña no encontrada' };
        await db.update(ticketCampaignRecipients).set({ status: result.status, errorMessage: result.error ?? null, sentAt: result.status === 'sent' ? new Date() : null })
            .where(eq(ticketCampaignRecipients.id, row.id));
    }
    await db.execute(sql`UPDATE ticket_campaigns c SET status = 'sent', finished_at = now() WHERE c.status = 'sending'
        AND NOT EXISTS (SELECT 1 FROM ticket_campaign_recipients r WHERE r.campaign_id = c.id AND r.status = 'queued')`);
    return claimed.length;
}

export async function setEmailPreference(input: { accountId: string; email: string; signature: string; subscribed: boolean }): Promise<{ ok: true; organizerName: string; subscribed: boolean }> {
    if (!verifyUnsubscribe(input.accountId, input.email, input.signature)) throw new TicketDomainError('El enlace no es válido.', 'INVALID_LINK', 403);
    const email = input.email.trim().toLowerCase();
    if (input.subscribed) await db.delete(ticketEmailOptouts).where(and(eq(ticketEmailOptouts.accountId, input.accountId), eq(ticketEmailOptouts.email, email)));
    else await db.insert(ticketEmailOptouts).values({ accountId: input.accountId, email }).onConflictDoNothing();
    const [organizer] = await db.select().from(ticketOrganizers).where(eq(ticketOrganizers.accountId, input.accountId)).orderBy(desc(ticketOrganizers.isDefault)).limit(1);
    return { ok: true, organizerName: organizer?.displayName ?? 'este organizador', subscribed: input.subscribed };
}

/** Un único recordatorio a quien dejó una compra sin pagar, si todavía hay venta. */
export async function recoverAbandonedOrders(limit = 30): Promise<number> {
    const claimed = resultRows<{ id: string }>(await db.execute(sql`
        UPDATE ticket_orders SET recovery_sent_at = now() WHERE id IN (
            SELECT o.id FROM ticket_orders o JOIN ticket_events e ON e.id = o.event_id
            WHERE o.status IN ('expired', 'failed') AND o.channel = 'online' AND o.recovery_sent_at IS NULL AND o.buyer_email <> ''
              AND o.created_at > now() - interval '2 days' AND o.expires_at < now() - interval '30 minutes'
              AND e.status = 'published' AND e.starts_at > now() AND (e.sales_end_at IS NULL OR e.sales_end_at > now())
              AND COALESCE((e.settings->>'abandonedRecovery')::boolean, true)
              AND NOT EXISTS (SELECT 1 FROM ticket_email_optouts x WHERE x.account_id = o.account_id AND x.email = lower(o.buyer_email))
              AND NOT EXISTS (SELECT 1 FROM ticket_orders p WHERE p.event_id = o.event_id AND lower(p.buyer_email) = lower(o.buyer_email) AND p.id <> o.id
                AND (p.status IN ('paid', 'partially_refunded', 'awaiting_payment', 'pending', 'payment_pending') OR p.recovery_sent_at IS NOT NULL OR p.created_at > o.created_at))
            LIMIT ${limit} FOR UPDATE OF o SKIP LOCKED
        ) RETURNING id`));
    for (const { id } of claimed) {
        const [row] = await db.select({ order: ticketOrders, event: ticketEvents }).from(ticketOrders).innerJoin(ticketEvents, eq(ticketEvents.id, ticketOrders.eventId)).where(eq(ticketOrders.id, id));
        const items = resultRows<{ ticket_type_id: string; quantity: number }>(await db.execute(sql`SELECT ticket_type_id, quantity FROM ticket_order_items WHERE order_id = ${id}`));
        const cart = items.map((i) => `${i.ticket_type_id}:${i.quantity}`).join(',');
        const delivery = await enqueueTicketDeliveryTx(db, {
            accountId: row!.order.accountId, orderId: id, recipientEmail: row!.order.buyerEmail, kind: 'payment_recovery',
            payload: {
                subject: `tu compra para ${row!.event.title} quedó pendiente`,
                headline: '¿Todavía quieres ir?',
                body: `Hola ${row!.order.buyerFirstName}, no se completó el pago de tus entradas para ${row!.event.title}.\n\n${formatEventDateCl(row!.event.startsAt, row!.event.timezone)}\n${row!.event.venueName}\n\nGuardamos tu selección. Los cupos se liberaron, así que depende de que queden disponibles.`,
                buttonLabel: 'Terminar mi compra',
                actionPath: `/evento/${row!.event.slug}?carrito=${encodeURIComponent(cart)}&utm_source=recuperacion`,
            },
        });
        void deliverSingleTicketEmail(delivery.id);
    }
    return claimed.length;
}
