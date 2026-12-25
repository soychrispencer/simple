import { and, eq, sql } from 'drizzle-orm';
import { restoLocations, restoOrders } from '../../../db/schema/resto.js';
import { DomainError } from '../../platform/domain/errors.js';
import type { DomainEventEnvelope } from '../../platform/domain/events.js';
import { normalizePhone } from '../delivery/phone.js';
import { insertOrder, publicOrderView, type PublicCommandBase, type PublicOrderDto } from '../ordering/public.js';
import { isRestoFeatureEnabled, parseLocationSettings, type RestoLocationSettings } from '../shared/flags.js';
import { openingStatus } from '../shared/hours.js';
import type { RestoLocationRow } from '../tenant/service.js';
import type { PlacePickupOrderInput } from './schemas.js';

const SLOT_MS = 15 * 60_000;
const DAYS_AHEAD = 3;
const MAX_PENDING_PER_PHONE = 3;

export function pickupEnabled(settings: RestoLocationSettings): boolean {
    return settings.pickup.enabled && settings.publicMenu
        && isRestoFeatureEnabled(settings, 'public_menu') && isRestoFeatureEnabled(settings, 'catalog') && isRestoFeatureEnabled(settings, 'ordering');
}

/** Se puede pedir para retirar: ahora, o dejando una hora elegida si está cerrado. */
export function acceptsPickup(settings: RestoLocationSettings, timezone: string): boolean {
    if (!pickupEnabled(settings)) return false;
    return !settings.openingHours || settings.pickup.scheduling || openingStatus(settings.openingHours, timezone).open;
}

async function resolvePickup(dbOrTx: any, slug: string, forUpdate = false): Promise<{ location: RestoLocationRow; settings: RestoLocationSettings }> {
    let query = dbOrTx.select().from(restoLocations)
        .where(and(sql`lower(${restoLocations.slug}) = lower(${slug})`, eq(restoLocations.status, 'active'))).limit(1);
    if (forUpdate) query = query.for('update');
    const [location]: RestoLocationRow[] = await query;
    const settings = location && parseLocationSettings(location.settings);
    if (!location || !settings || !pickupEnabled(settings)) throw new DomainError('not_found', 'Este local no está recibiendo pedidos para retirar.');
    return { location, settings };
}

/** Sin horario publicado no se ofrecen horas: nadie sabría si a esa hora hay alguien. */
export function pickupSlots(settings: RestoLocationSettings, timezone: string, now = new Date()): string[] {
    const { openingHours, pickup } = settings;
    if (!pickup.scheduling || !openingHours) return [];
    const first = Math.ceil((now.getTime() + pickup.prepMinutes * 60_000) / SLOT_MS) * SLOT_MS;
    const slots: string[] = [];
    for (let at = first; at < now.getTime() + DAYS_AHEAD * 24 * 60 * 60_000; at += SLOT_MS) {
        if (openingStatus(openingHours, timezone, new Date(at)).open) slots.push(new Date(at).toISOString());
    }
    return slots;
}

export async function getPickupSlots(db: any, slug: string): Promise<{ prepMinutes: number; asap: boolean; slots: string[] }> {
    const { location, settings } = await resolvePickup(db, slug);
    return {
        prepMinutes: settings.pickup.prepMinutes,
        asap: !settings.openingHours || openingStatus(settings.openingHours, location.timezone).open,
        slots: pickupSlots(settings, location.timezone),
    };
}

export async function placePickupOrderCommand(tx: any, slug: string, input: PlacePickupOrderInput, base: PublicCommandBase): Promise<{ value: PublicOrderDto; events: DomainEventEnvelope[] }> {
    const { location, settings } = await resolvePickup(tx, slug, true);
    const now = base.now ?? new Date();
    if (input.scheduledFor) {
        if (!pickupSlots(settings, location.timezone, now).includes(input.scheduledFor.toISOString())) {
            throw new DomainError('conflict', 'Esa hora ya no está disponible. Elige otra.', { reason: 'slot_unavailable' });
        }
    } else if (settings.openingHours && !openingStatus(settings.openingHours, location.timezone, now).open) {
        throw new DomainError('conflict', 'El local está cerrado en este momento. Elige una hora para retirar.', { reason: 'closed' });
    }
    const phone = normalizePhone(input.phone, location.countryCode);
    if (!phone) throw new DomainError('validation', 'Revisa tu teléfono.', { fieldErrors: { phone: 'Revisa el número: el local te avisa ahí si pasa algo.' } });
    const [{ pending }] = await tx.select({ pending: sql<number>`count(*)::int` }).from(restoOrders)
        .where(and(eq(restoOrders.locationId, location.id), eq(restoOrders.customerPhone, phone), eq(restoOrders.status, 'received')));
    if (pending >= MAX_PENDING_PER_PHONE) throw new DomainError('conflict', 'Ya tienes varios pedidos sin confirmar en este local. Espera a que los tomen o llama al local.');
    const { order, items, events } = await insertOrder(tx, location, input, {
        channel: 'takeaway', table: null, customerName: input.name, customerPhone: phone, scheduledFor: input.scheduledFor, deliveryFeeMinor: 0,
    }, base);
    return { value: await publicOrderView(tx, order, items, location), events };
}
