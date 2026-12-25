import { randomBytes } from 'node:crypto';
import { and, asc, desc, eq, gte, inArray, isNotNull, lte, sql } from 'drizzle-orm';
import { restoCampaignRecipients, restoCampaigns, restoCoupons, restoCustomers, restoLocations, type RestoCampaignSegment } from '../../../db/schema/resto.js';
import { users } from '../../../db/schema/users.js';
import { escapeHtml } from '../../../lib/email-template.js';
import { getMercadoPagoOperatorAppOrigin } from '../../mercadopago/operator-oauth.js';
import { DomainError } from '../../platform/domain/errors.js';
import { buildEvent, type CommandContext, type DomainEventEnvelope } from '../../platform/domain/events.js';
import { writeOutbox } from '../../platform/domain/outbox.js';
import type { SendReceiptMail } from '../fiscal/public.js';
import { localDate } from '../reports/service.js';
import { nameOf, userNames } from '../shared/users.js';
import { zonedToDate } from '../shared/zoned.js';
import { requirePermission, type RestoActor, type RestoLocationRow } from '../tenant/service.js';
import { customersEnabled } from './benefits.js';
import { campaignCancelledV1, campaignCreatedV1, customerUnsubscribedV1 } from './events.js';
import type { CampaignTestInput, CreateCampaignInput } from './schemas.js';

type CampaignRow = typeof restoCampaigns.$inferSelect;
type RecipientRow = typeof restoCampaignRecipients.$inferSelect;
type CouponRow = typeof restoCoupons.$inferSelect;
type Output<T> = { value: T; events: DomainEventEnvelope[] };
type Mail = Parameters<SendReceiptMail>[0];

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;
/** Todos los negocios envían desde el mismo dominio: un abuso haría caer en spam también las boletas. */
export const MONTHLY_LIMIT = 2000;
/** Nadie recibe más de una campaña del negocio en este plazo. */
const REST_DAYS = 3;
const MAX_DAYS_AHEAD = 60;
/** Una visita hasta aquí después del correo se cuenta como "volvió". */
export const RETURN_DAYS = 14;
const MAX_ATTEMPTS = 3;
const TOKEN_RE = /^[A-Za-z0-9_-]{24,40}$/;

// ── A quién ──────────────────────────────────────────────────────────────────

type Person = { id: string; orders: number; recent: number; lastOrderAt: Date | null; rested: boolean };

/** Quién acepta promociones y tiene correo, con lo necesario para clasificarlo. */
async function reachable(dbOrTx: any, accountId: string, now: Date): Promise<Person[]> {
    const rows: Array<Omit<Person, 'lastOrderAt'> & { lastOrderAt: Date | string | null }> = await dbOrTx.select({
        id: restoCustomers.id,
        orders: sql<number>`(select count(*)::int from resto_orders o where o.customer_id = "resto_customers"."id" and o.status <> 'cancelled')`,
        recent: sql<number>`(select count(*)::int from resto_orders o where o.customer_id = "resto_customers"."id" and o.status <> 'cancelled' and o.placed_at >= ${new Date(now.getTime() - 90 * DAY).toISOString()}::timestamptz)`,
        lastOrderAt: sql<Date | string | null>`(select max(o.placed_at) from resto_orders o where o.customer_id = "resto_customers"."id" and o.status <> 'cancelled')`,
        rested: sql<boolean>`not exists (select 1 from resto_campaign_recipients r where r.customer_id = "resto_customers"."id" and (r.status = 'queued' or r.sent_at >= ${new Date(now.getTime() - REST_DAYS * DAY).toISOString()}::timestamptz))`,
    }).from(restoCustomers).where(and(eq(restoCustomers.accountId, accountId), isNotNull(restoCustomers.marketingAt), isNotNull(restoCustomers.email)));
    return rows.map((row) => ({ ...row, lastOrderAt: row.lastOrderAt ? new Date(row.lastOrderAt) : null }));
}

export function inSegment(person: Omit<Person, 'id' | 'rested'>, segment: RestoCampaignSegment, now: Date): boolean {
    if (segment === 'frequent') return person.recent >= 3;
    if (segment === 'once') return person.orders === 1;
    if (segment === 'inactive') return person.lastOrderAt !== null && person.lastOrderAt.getTime() < now.getTime() - 30 * DAY;
    return true;
}

async function sentThisMonth(dbOrTx: any, accountId: string, now: Date): Promise<number> {
    const [row] = await dbOrTx.select({ count: sql<number>`count(*)::int` }).from(restoCampaignRecipients)
        .innerJoin(restoCampaigns, eq(restoCampaigns.id, restoCampaignRecipients.campaignId))
        .where(and(eq(restoCampaigns.accountId, accountId), inArray(restoCampaignRecipients.status, ['queued', 'sent']), gte(restoCampaigns.sendAt, new Date(now.getTime() - 30 * DAY))));
    return row.count;
}

export type AudiencesDto = {
    segments: Record<RestoCampaignSegment, number>;
    /** Aceptaron promociones, pero no tienen correo. */
    withoutEmail: number;
    /** Ya tienen una campaña reciente o en camino. */
    resting: number;
    /** Correos que quedan en 30 días. */
    remaining: number;
};

export async function getAudiences(db: any, actor: RestoActor, now = new Date()): Promise<AudiencesDto> {
    requirePermission(actor, 'customers:manage');
    const [people, [missing], used] = await Promise.all([
        reachable(db, actor.businessId, now),
        db.select({ count: sql<number>`count(*)::int` }).from(restoCustomers).where(and(eq(restoCustomers.accountId, actor.businessId), isNotNull(restoCustomers.marketingAt), sql`${restoCustomers.email} is null`)),
        sentThisMonth(db, actor.businessId, now),
    ]);
    const ready = people.filter((person) => person.rested);
    const count = (segment: RestoCampaignSegment) => ready.filter((person) => inSegment(person, segment, now)).length;
    return {
        segments: { all: ready.length, frequent: count('frequent'), inactive: count('inactive'), once: count('once') },
        withoutEmail: missing.count, resting: people.length - ready.length, remaining: Math.max(0, MONTHLY_LIMIT - used),
    };
}

// ── Lista y resultados ───────────────────────────────────────────────────────

export type CampaignDto = {
    id: string; segment: RestoCampaignSegment; subject: string; body: string; couponCode: string | null;
    status: 'scheduled' | 'sending' | 'sent' | 'cancelled';
    sendAt: string; by: string | null;
    recipients: number; sent: number; failed: number; unsubscribed: number;
    /** Personas que pidieron en los 14 días siguientes y lo que pagaron. */
    returned: number; returnedMinor: number;
};

export async function listCampaigns(db: any, actor: RestoActor, location: RestoLocationRow, now = new Date(), id?: string): Promise<CampaignDto[]> {
    requirePermission(actor, 'customers:manage');
    const rows: Array<{ campaign: CampaignRow; couponCode: string | null; recipients: number; sent: number; failed: number; unsubscribed: number }> = await db.select({
        campaign: restoCampaigns, couponCode: restoCoupons.code,
        recipients: sql<number>`count(${restoCampaignRecipients.id})::int`,
        sent: sql<number>`count(*) filter (where ${restoCampaignRecipients.status} = 'sent')::int`,
        failed: sql<number>`count(*) filter (where ${restoCampaignRecipients.status} = 'failed')::int`,
        unsubscribed: sql<number>`count(${restoCampaignRecipients.unsubscribedAt})::int`,
    }).from(restoCampaigns)
        .leftJoin(restoCampaignRecipients, eq(restoCampaignRecipients.campaignId, restoCampaigns.id))
        .leftJoin(restoCoupons, eq(restoCoupons.id, restoCampaigns.couponId))
        .where(and(eq(restoCampaigns.locationId, location.id), id ? eq(restoCampaigns.id, id) : undefined))
        .groupBy(restoCampaigns.id, restoCoupons.code).orderBy(desc(restoCampaigns.createdAt)).limit(50);
    if (rows.length === 0) return [];
    const ids = rows.map((row) => row.campaign.id);
    const [names, back] = await Promise.all([
        userNames(db, rows.map((row) => row.campaign.createdByUserId)),
        db.select({
            id: restoCampaignRecipients.campaignId,
            people: sql<number>`count(distinct o.customer_id)::int`,
            totalMinor: sql<number>`coalesce(sum(o.paid_minor), 0)::float8`,
        }).from(restoCampaignRecipients)
            .innerJoin(sql`resto_orders o`, sql`o.customer_id = ${restoCampaignRecipients.customerId} and o.status <> 'cancelled' and o.placed_at > ${restoCampaignRecipients.sentAt} and o.placed_at < ${restoCampaignRecipients.sentAt} + make_interval(days => ${RETURN_DAYS})`)
            .where(inArray(restoCampaignRecipients.campaignId, ids)).groupBy(restoCampaignRecipients.campaignId) as Promise<Array<{ id: string; people: number; totalMinor: number }>>,
    ]);
    return rows.map(({ campaign, couponCode, ...counts }) => {
        const result = back.find((row) => row.id === campaign.id);
        return {
            id: campaign.id, segment: campaign.segment, subject: campaign.subject, body: campaign.body, couponCode,
            status: campaign.status !== 'queued' ? campaign.status : campaign.sendAt > now ? 'scheduled' : 'sending',
            sendAt: campaign.sendAt.toISOString(), by: nameOf(names, campaign.createdByUserId), ...counts,
            returned: result?.people ?? 0, returnedMinor: result?.totalMinor ?? 0,
        };
    });
}

// ── Crear y cancelar ─────────────────────────────────────────────────────────

/** El cupón tiene que servir el día en que llega el correo. */
async function loadCoupon(dbOrTx: any, location: RestoLocationRow, couponId: string | null, on: Date): Promise<CouponRow | null> {
    if (!couponId) return null;
    const [coupon]: CouponRow[] = await dbOrTx.select().from(restoCoupons).where(and(eq(restoCoupons.id, couponId), eq(restoCoupons.locationId, location.id))).limit(1);
    const day = localDate(location.timezone, on);
    if (!coupon || !coupon.active || (coupon.endsOn && coupon.endsOn < day) || (coupon.maxUses !== null && coupon.usedCount >= coupon.maxUses)) {
        throw new DomainError('validation', 'Ese cupón ya no estará vigente cuando salga el correo.', { fieldErrors: { couponId: 'Elige un cupón vigente.' } });
    }
    return coupon;
}

export async function createCampaignCommand(tx: any, actor: RestoActor, context: CommandContext, location: RestoLocationRow, input: CreateCampaignInput): Promise<Output<CampaignDto>> {
    requirePermission(actor, 'customers:manage');
    const now = context.now ?? new Date();
    const sendAt = input.sendAt ? zonedToDate(input.sendAt, location.timezone) : now;
    if (!sendAt || (input.sendAt && sendAt.getTime() < now.getTime() - 5 * MINUTE) || sendAt.getTime() > now.getTime() + MAX_DAYS_AHEAD * DAY) {
        throw new DomainError('validation', `Elige una fecha dentro de los próximos ${MAX_DAYS_AHEAD} días.`, { fieldErrors: { sendAt: 'Revisa la fecha.' } });
    }
    await loadCoupon(tx, location, input.couponId, sendAt);
    // Dos campañas a la vez no pueden pasar juntas el tope ni escribirle a la misma persona.
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`resto:campaign:${actor.businessId}`}))`);
    const people = (await reachable(tx, actor.businessId, now)).filter((person) => person.rested && inSegment(person, input.segment, now));
    if (people.length === 0) throw new DomainError('precondition_failed', 'No hay a quién enviarle en este grupo.', { reason: 'empty' });
    const remaining = MONTHLY_LIMIT - await sentThisMonth(tx, actor.businessId, now);
    if (people.length > remaining) throw new DomainError('precondition_failed', `Este mes te quedan ${Math.max(0, remaining)} correos y este grupo tiene ${people.length} personas.`, { reason: 'limit' });

    const [row]: CampaignRow[] = await tx.insert(restoCampaigns).values({
        accountId: actor.businessId, locationId: location.id, segment: input.segment, subject: input.subject, body: input.body, couponId: input.couponId, sendAt, createdByUserId: actor.userId, createdAt: now,
    }).returning();
    for (let start = 0; start < people.length; start += 500) {
        await tx.insert(restoCampaignRecipients).values(people.slice(start, start + 500).map((person) => ({ campaignId: row.id, customerId: person.id, token: randomBytes(24).toString('base64url'), nextAttemptAt: sendAt })));
    }
    const events = [buildEvent(campaignCreatedV1, { ...context, locationId: location.id }, { aggregateId: row.id, payload: { label: row.subject, segment: row.segment, recipients: people.length } })];
    await writeOutbox(tx, events);
    return { value: (await listCampaigns(tx, actor, location, now, row.id))[0], events };
}

/** Lo que ya salió no vuelve; lo pendiente no sale. */
export async function cancelCampaignCommand(tx: any, actor: RestoActor, context: CommandContext, location: RestoLocationRow, id: string): Promise<Output<CampaignDto>> {
    requirePermission(actor, 'customers:manage');
    const now = context.now ?? new Date();
    const [row]: CampaignRow[] = await tx.select().from(restoCampaigns).where(and(eq(restoCampaigns.id, id), eq(restoCampaigns.locationId, location.id))).limit(1).for('update');
    if (!row) throw new DomainError('not_found', 'No encontramos esa campaña.');
    if (row.status !== 'queued') throw new DomainError('conflict', row.status === 'sent' ? 'Esta campaña ya se envió.' : 'Esta campaña ya estaba cancelada.');
    const pending = await tx.update(restoCampaignRecipients).set({ status: 'skipped', nextAttemptAt: null })
        .where(and(eq(restoCampaignRecipients.campaignId, id), eq(restoCampaignRecipients.status, 'queued'))).returning({ id: restoCampaignRecipients.id });
    await tx.update(restoCampaigns).set({ status: 'cancelled', finishedAt: now }).where(eq(restoCampaigns.id, id));
    const events = [buildEvent(campaignCancelledV1, { ...context, locationId: location.id }, { aggregateId: id, payload: { label: row.subject, pending: pending.length } })];
    await writeOutbox(tx, events);
    return { value: (await listCampaigns(tx, actor, location, now, id))[0], events };
}

// ── El correo ────────────────────────────────────────────────────────────────

const appUrl = (path: string) => `${getMercadoPagoOperatorAppOrigin('resto').replace(/\/$/, '')}${path}`;

function couponText(coupon: CouponRow, location: RestoLocationRow): string {
    const money = (minor: number) => {
        const format = new Intl.NumberFormat('es-CL', { style: 'currency', currency: location.currency });
        return format.format(minor / 10 ** (format.resolvedOptions().maximumFractionDigits ?? 0));
    };
    const until = coupon.endsOn ? new Intl.DateTimeFormat('es-CL', { day: 'numeric', month: 'long', timeZone: 'UTC' }).format(new Date(`${coupon.endsOn}T12:00:00Z`)) : null;
    return [`${coupon.kind === 'percent' ? `${coupon.value}%` : money(coupon.value)} de descuento`, coupon.minSubtotalMinor > 0 ? `desde ${money(coupon.minSubtotalMinor)}` : null, until ? `hasta el ${until}` : null].filter(Boolean).join(', ');
}

/** Lo firma el local, no SimpleResto. Sin `token` es una prueba y no lleva enlace de baja. */
export function campaignMail(location: RestoLocationRow, input: { subject: string; body: string }, coupon: CouponRow | null, person: { name: string; email: string; token: string | null }): Mail {
    const first = person.name.trim().split(/\s+/)[0];
    const menuUrl = appUrl(`/${location.slug}`);
    const leaveUrl = person.token ? appUrl(`/${location.slug}/suscripcion/${person.token}`) : null;
    const font = 'font-family:-apple-system,BlinkMacSystemFont,\'Segoe UI\',Roboto,Helvetica,Arial,sans-serif;';
    const paragraphs = input.body.split(/\n{2,}/).map((part) => `<p style="margin:0 0 16px;">${escapeHtml(part).replace(/\n/g, '<br />')}</p>`).join('');
    const couponHtml = coupon ? `<div style="margin:8px 0 24px;padding:20px;border:2px dashed #FAB42F;border-radius:14px;text-align:center;"><div style="font-size:24px;font-weight:700;letter-spacing:0.08em;color:#111111;">${escapeHtml(coupon.code)}</div><div style="margin-top:6px;font-size:14px;color:#525252;">${escapeHtml(couponText(coupon, location))}</div></div>` : '';
    const address = [location.name, location.addressLine].filter(Boolean).join(', ');
    const html = `<!DOCTYPE html><html lang="es"><head><meta charset="utf-8" /><meta name="viewport" content="width=device-width, initial-scale=1" /><title>${escapeHtml(input.subject)}</title></head>
<body style="margin:0;padding:0;background:#f5f5f4;"><table role="presentation" width="100%" cellspacing="0" cellpadding="0"><tr><td align="center" style="padding:32px 16px;">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:560px;"><tr><td style="background:#ffffff;border-radius:18px;padding:36px 32px;${font}font-size:16px;line-height:1.6;color:#262626;">
<div style="margin:0 0 20px;font-size:14px;font-weight:700;color:#111111;">${escapeHtml(location.name)}</div>
<h1 style="margin:0 0 20px;font-size:26px;line-height:1.2;letter-spacing:-0.02em;color:#111111;">${escapeHtml(input.subject)}</h1>
<p style="margin:0 0 16px;">Hola ${escapeHtml(first)},</p>${paragraphs}${couponHtml}
<a href="${escapeHtml(menuUrl)}" style="display:inline-block;padding:14px 26px;border-radius:12px;background:#FAB42F;color:#111111;font-weight:700;font-size:15px;text-decoration:none;">Ver la carta</a>
</td></tr><tr><td style="padding:20px 12px;${font}font-size:12px;line-height:1.6;color:#737373;text-align:center;">Lo recibes porque aceptaste promociones de ${escapeHtml(address)}.<br />${leaveUrl ? `<a href="${escapeHtml(leaveUrl)}" style="color:#525252;">No quiero recibir más</a> · ` : ''}Enviado con SimpleResto</td></tr></table>
</td></tr></table></body></html>`;
    const text = [`Hola ${first},`, input.body, ...(coupon ? [`Cupón ${coupon.code}: ${couponText(coupon, location)}`] : []), `Ver la carta: ${menuUrl}`, '—', `Lo recibes porque aceptaste promociones de ${address}.`, ...(leaveUrl ? [`No quiero recibir más: ${leaveUrl}`] : [])].join('\n\n');
    return {
        fromName: location.name, to: person.email, subject: input.subject, html, text,
        ...(person.token ? { headers: { 'List-Unsubscribe': `<${appUrl(`/api/resto/v1/public/subscriptions/${person.token}/unsubscribe`)}>`, 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' } } : {}),
    };
}

/** Una prueba al correo de quien la pide, nunca a otro. */
export async function sendCampaignTest(db: any, sendMail: SendReceiptMail | undefined, actor: RestoActor, location: RestoLocationRow, input: CampaignTestInput): Promise<void> {
    requirePermission(actor, 'customers:manage');
    if (!sendMail) throw new DomainError('precondition_failed', 'El envío de correos no está configurado.');
    const [user] = await db.select({ email: users.email, name: users.name }).from(users).where(eq(users.id, actor.userId)).limit(1);
    if (!user?.email) throw new DomainError('precondition_failed', 'Tu cuenta no tiene correo.');
    const mail = campaignMail(location, input, await loadCoupon(db, location, input.couponId, new Date()), { name: user.name ?? '', email: user.email, token: null });
    try {
        await sendMail({ ...mail, subject: `[Prueba] ${mail.subject}` });
    } catch (error) {
        console.warn('[resto] no se pudo enviar la prueba de una campaña', error instanceof Error ? error.message : error);
        throw new DomainError('precondition_failed', 'No pudimos enviar la prueba. Intenta de nuevo en unos minutos.');
    }
}

// ── Envío ────────────────────────────────────────────────────────────────────

/** Envía el siguiente correo en espera. `false` si no hay. */
export async function sendNextCampaignMail(db: any, sendMail: SendReceiptMail, now = new Date()): Promise<boolean> {
    const claimed: RecipientRow | null = await db.transaction(async (tx: any) => {
        const [row]: RecipientRow[] = await tx.select().from(restoCampaignRecipients)
            .where(and(eq(restoCampaignRecipients.status, 'queued'), lte(restoCampaignRecipients.nextAttemptAt, now)))
            .orderBy(asc(restoCampaignRecipients.nextAttemptAt)).limit(1).for('update', { skipLocked: true });
        if (!row) return null;
        await tx.update(restoCampaignRecipients).set({ attempts: row.attempts + 1, nextAttemptAt: new Date(now.getTime() + 10 * MINUTE) }).where(eq(restoCampaignRecipients.id, row.id));
        return row;
    });
    if (!claimed) return false;
    const [{ campaign, customer, location, coupon }] = await db.select({ campaign: restoCampaigns, customer: restoCustomers, location: restoLocations, coupon: restoCoupons }).from(restoCampaigns)
        .innerJoin(restoLocations, eq(restoLocations.id, restoCampaigns.locationId))
        .innerJoin(restoCustomers, eq(restoCustomers.id, claimed.customerId))
        .leftJoin(restoCoupons, eq(restoCoupons.id, restoCampaigns.couponId))
        .where(eq(restoCampaigns.id, claimed.campaignId)).limit(1);
    const settle = async (patch: Partial<RecipientRow>) => {
        await db.update(restoCampaignRecipients).set(patch).where(eq(restoCampaignRecipients.id, claimed.id));
        await db.update(restoCampaigns).set({ status: 'sent', finishedAt: now }).where(and(eq(restoCampaigns.id, campaign.id), eq(restoCampaigns.status, 'queued'),
            sql`not exists (select 1 from resto_campaign_recipients r where r.campaign_id = ${campaign.id} and r.status = 'queued')`));
    };
    // Pudo cambiar de opinión, o el local cerrar, desde que se programó.
    if (campaign.status !== 'queued' || !customer.marketingAt || !customer.email || location.status !== 'active' || !customersEnabled(location)) {
        await settle({ status: 'skipped', nextAttemptAt: null });
        return true;
    }
    try {
        await sendMail(campaignMail(location, campaign, coupon?.active ? coupon : null, { name: customer.name, email: customer.email, token: claimed.token }));
        await settle({ status: 'sent', sentAt: now, nextAttemptAt: null });
    } catch (error) {
        console.warn('[resto] envío de una campaña', error instanceof Error ? error.message : error);
        const attempts = claimed.attempts + 1;
        await settle(attempts >= MAX_ATTEMPTS ? { status: 'failed', nextAttemptAt: null } : { nextAttemptAt: new Date(now.getTime() + attempts * 10 * MINUTE) });
    }
    return true;
}

export function startCampaignWorker(db: any, sendMail: SendReceiptMail, options: { intervalMs?: number } = {}): { stop: () => void } {
    let stopped = false;
    let timer: ReturnType<typeof setTimeout>;
    const schedule = (delay: number) => {
        if (stopped) return;
        timer = setTimeout(async () => {
            let worked = false;
            try {
                worked = await sendNextCampaignMail(db, sendMail);
            } catch (error) {
                console.error('[resto] campañas', error);
            }
            // De a uno por segundo: las boletas y confirmaciones salen por el mismo servidor de correo.
            schedule(worked ? 1000 : options.intervalMs ?? 15_000);
        }, delay);
        timer.unref?.();
    };
    schedule(5000);
    return { stop: () => { stopped = true; clearTimeout(timer); } };
}

// ── Baja ─────────────────────────────────────────────────────────────────────

export type SubscriptionDto = { token: string; subscribed: boolean; location: { name: string; slug: string } };

async function loadSubscription(dbOrTx: any, token: string) {
    const [row] = !TOKEN_RE.test(token) ? [] : await dbOrTx.select({ recipient: restoCampaignRecipients, customer: restoCustomers, location: restoLocations }).from(restoCampaignRecipients)
        .innerJoin(restoCampaigns, eq(restoCampaigns.id, restoCampaignRecipients.campaignId))
        .innerJoin(restoCustomers, eq(restoCustomers.id, restoCampaignRecipients.customerId))
        .innerJoin(restoLocations, eq(restoLocations.id, restoCampaigns.locationId))
        .where(eq(restoCampaignRecipients.token, token)).limit(1);
    if (!row) throw new DomainError('not_found', 'Este enlace ya no es válido.');
    return row as { recipient: RecipientRow; customer: typeof restoCustomers.$inferSelect; location: RestoLocationRow };
}

export async function getSubscription(db: any, token: string): Promise<SubscriptionDto> {
    const { customer, location } = await loadSubscription(db, token);
    return { token, subscribed: customer.marketingAt !== null, location: { name: location.name, slug: location.slug } };
}

/** Deja de recibir promociones de todo el negocio. Repetirlo no cambia nada. */
export async function unsubscribeCommand(tx: any, token: string, base: Omit<CommandContext, 'businessId' | 'locationId'>): Promise<Output<SubscriptionDto>> {
    const { recipient, customer, location } = await loadSubscription(tx, token);
    const value: SubscriptionDto = { token, subscribed: false, location: { name: location.name, slug: location.slug } };
    if (!customer.marketingAt) return { value, events: [] };
    const now = base.now ?? new Date();
    await tx.update(restoCustomers).set({ marketingAt: null, updatedAt: now }).where(eq(restoCustomers.id, customer.id));
    await tx.update(restoCampaignRecipients).set({ unsubscribedAt: now }).where(eq(restoCampaignRecipients.id, recipient.id));
    const events = [buildEvent(customerUnsubscribedV1, { ...base, businessId: location.accountId, locationId: location.id } as CommandContext, { aggregateId: customer.id, payload: { campaignId: recipient.campaignId } })];
    await writeOutbox(tx, events);
    return { value, events };
}
