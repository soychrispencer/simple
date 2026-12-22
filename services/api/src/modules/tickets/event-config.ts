import { and, asc, eq, inArray, ne, sql } from 'drizzle-orm';
import { db } from '../../db/index.js';
import {
    ticketAddons,
    ticketCoupons,
    ticketEvents,
    ticketFollows,
    ticketReviews,
    ticketTypes,
} from '../../db/schema/tickets.js';
import { mapAddonToView } from './addons.js';
import { resolveEventSettings } from './pricing.js';
import { listEventResale } from './resale.js';
import { hashOpaqueToken, TicketDomainError } from './utils.js';
import type { TicketEventView, TicketTicketTypeInput } from '@simple/types';

type EventRow = typeof ticketEvents.$inferSelect;
type TypeRow = typeof ticketTypes.$inferSelect;

export function hashInviteCode(code: string): string {
    return hashOpaqueToken(`invite:${code.trim().toLowerCase()}`);
}

/** Un evento solo con invitación y código configurado exige ese código para verse completo y comprar. */
export function isInviteLocked(event: EventRow, code?: string | null): boolean {
    if (event.visibility !== 'invite_only' || !event.inviteCodeHash) return false;
    return !code?.trim() || hashInviteCode(code) !== event.inviteCodeHash;
}

/** Tipos de entrada que un código habilita. `null` = el código no abre nada. */
export async function resolveCodeOnlyUnlock(event: EventRow, code?: string | null): Promise<((typeId: string) => boolean) | null> {
    const clean = code?.trim().toLowerCase();
    if (!clean) return null;
    const [coupon] = await db.select().from(ticketCoupons).where(and(
        eq(ticketCoupons.accountId, event.accountId),
        sql`lower(${ticketCoupons.code}) = ${clean}`,
        eq(ticketCoupons.isActive, true),
    )).limit(1);
    const now = new Date();
    if (
        !coupon
        || (coupon.eventId && coupon.eventId !== event.id)
        || (coupon.startsAt && coupon.startsAt > now)
        || (coupon.endsAt && coupon.endsAt <= now)
        || (coupon.maxUses != null && coupon.usedCount >= coupon.maxUses)
    ) return null;
    const only = Array.isArray(coupon.applicableTicketTypeIds) ? coupon.applicableTicketTypeIds : [];
    return (typeId) => only.length === 0 || only.includes(typeId);
}

/** Campos modernos de un tipo de entrada; los ausentes quedan sin tocar al editar. */
export function normalizeModernTypeFields(item: TicketTicketTypeInput, kind: string) {
    const isPaid = kind !== 'free' && kind !== 'courtesy';
    return {
        pricePhases: item.pricePhases === undefined ? undefined : (isPaid ? item.pricePhases : []).map((p) => ({
            id: p.id,
            name: p.name.trim(),
            price: p.price,
            endsAt: p.endsAt ? new Date(p.endsAt).toISOString() : null,
            maxSold: p.maxSold ?? null,
        })),
        admitsPerUnit: item.admitsPerUnit,
        flexiblePrice: item.flexiblePrice === undefined ? undefined : isPaid && item.flexiblePrice,
        requiresApproval: item.requiresApproval,
        passEventIds: item.passEventIds === undefined ? undefined : [...new Set(item.passEventIds)],
    };
}

export async function assertModernTypesValid(accountId: string, items: TicketTicketTypeInput[]): Promise<void> {
    for (const item of items) {
        for (const phase of item.pricePhases ?? []) {
            if (!phase.endsAt && phase.maxSold == null) {
                throw new TicketDomainError(`La etapa "${phase.name}" necesita una fecha de término o una cantidad.`, 'INVALID_PRICE_PHASE', 400);
            }
        }
    }
    const passIds = [...new Set(items.flatMap((i) => i.passEventIds ?? []))];
    if (passIds.length === 0) return;
    const rows = await db.select({ id: ticketEvents.id }).from(ticketEvents)
        .where(and(eq(ticketEvents.accountId, accountId), inArray(ticketEvents.id, passIds)));
    if (rows.length !== passIds.length) {
        throw new TicketDomainError('Un abono solo puede incluir eventos de tu cuenta.', 'INVALID_PASS_EVENT', 400);
    }
}

async function attachPassEvents(view: TicketEventView, typeRows: TypeRow[]): Promise<void> {
    const ids = [...new Set(typeRows.flatMap((t) => t.passEventIds ?? []))];
    if (ids.length === 0) return;
    const rows = await db.select({ id: ticketEvents.id, title: ticketEvents.title, slug: ticketEvents.slug, startsAt: ticketEvents.startsAt })
        .from(ticketEvents).where(inArray(ticketEvents.id, ids)).orderBy(asc(ticketEvents.startsAt));
    const byType = new Map(typeRows.map((t) => [t.id, new Set(t.passEventIds ?? [])]));
    for (const type of view.ticketTypes) {
        type.passEvents = rows.filter((r) => byType.get(type.id)?.has(r.id))
            .map((r) => ({ id: r.id, title: r.title, slug: r.slug, startsAt: r.startsAt.toISOString() }));
    }
}

/** Completa la ficha con adicionales, otras fechas, reventa y reputación del organizador. */
export async function attachEventExtras(view: TicketEventView, event: EventRow, typeRows: TypeRow[], isPublic: boolean): Promise<TicketEventView> {
    const settings = resolveEventSettings(event.settings);
    const [addonRows, otherDates, resale, reputation] = await Promise.all([
        db.select().from(ticketAddons).where(isPublic
            ? and(eq(ticketAddons.eventId, event.id), eq(ticketAddons.isActive, true))
            : eq(ticketAddons.eventId, event.id)).orderBy(asc(ticketAddons.sortOrder), asc(ticketAddons.createdAt)),
        event.seriesId
            ? db.select({ slug: ticketEvents.slug, startsAt: ticketEvents.startsAt, status: ticketEvents.status, visibility: ticketEvents.visibility })
                .from(ticketEvents).where(and(
                    eq(ticketEvents.seriesId, event.seriesId),
                    ne(ticketEvents.id, event.id),
                    ...(isPublic ? [inArray(ticketEvents.status, ['published', 'sold_out']), eq(ticketEvents.visibility, 'public'), sql`${ticketEvents.endsAt} > now()`] : []),
                )).orderBy(asc(ticketEvents.startsAt)).limit(60)
            : [],
        isPublic && settings.allowResale ? listEventResale(event.id) : [],
        isPublic ? getOrganizerReputation(event.organizerId) : null,
        attachPassEvents(view, typeRows),
    ]);
    view.addons = addonRows.map(mapAddonToView).map((a) => (isPublic ? { ...a, sold: 0, stock: null } : a));
    view.otherDates = otherDates.map((d) => ({ slug: d.slug, startsAt: d.startsAt.toISOString(), status: d.status as TicketEventView['status'] }));
    view.resale = resale;
    if (view.organizer && reputation) view.organizer = { ...view.organizer, ...reputation };
    return view;
}

export async function getOrganizerReputation(organizerId: string): Promise<{ rating: { average: number; count: number } | null; followers: number }> {
    const [[rating], [followers]] = await Promise.all([
        db.select({ average: sql<number>`COALESCE(AVG(${ticketReviews.rating}), 0)::float`, count: sql<number>`COUNT(*)::int` })
            .from(ticketReviews).where(eq(ticketReviews.organizerId, organizerId)),
        db.select({ count: sql<number>`COUNT(*)::int` }).from(ticketFollows).where(eq(ticketFollows.organizerId, organizerId)),
    ]);
    return {
        rating: rating && rating.count > 0 ? { average: Math.round(rating.average * 10) / 10, count: rating.count } : null,
        followers: followers?.count ?? 0,
    };
}

/** Quita de la ficha pública lo que solo debe ver el organizador o quien ya pagó. */
export function toPublicEventView(view: TicketEventView): TicketEventView {
    const showCount = view.settings?.showAttendeeCount ?? false;
    return {
        ...view,
        onlineAccessUrl: null,
        grossSales: 0,
        ticketsSold: showCount ? view.ticketsSold : 0,
        ticketTypes: view.ticketTypes.map((t) => ({ ...t, sold: 0, reserved: 0, quantity: t.available ?? 0 })),
        organizer: view.organizer ? { ...view.organizer, mpUserId: null, bankTransferInstructions: null } : null,
    };
}
