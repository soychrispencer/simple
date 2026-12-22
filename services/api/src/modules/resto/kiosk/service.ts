import { and, asc, eq, sql } from 'drizzle-orm';
import { z } from 'zod';
import { restoKiosks, restoLocations, restoOrders } from '../../../db/schema/resto.js';
import { DomainError } from '../../platform/domain/errors.js';
import type { DomainEventEnvelope } from '../../platform/domain/events.js';
import { insertOrder, publicOrderView, PUBLIC_TOKEN_RE, type PublicCommandBase, type PublicOrderDto } from '../ordering/public.js';
import { placeTableOrderSchema } from '../ordering/schemas.js';
import { newPublicToken } from '../ordering/service.js';
import { buildLocationMenu, type PublicMenuDto } from '../public/service.js';
import { createPaymentLink } from '../settlement/mercadopago.js';
import { getRestoMercadoPagoAccount } from '../settlement/mercadopago-account.js';
import { isRestoFeatureEnabled, parseLocationSettings } from '../shared/flags.js';
import { openingStatus } from '../shared/hours.js';
import { loadLocationForActor, requirePermission, RESTO_VERTICAL, type RestoActor, type RestoLocationRow } from '../tenant/service.js';

export type KioskRow = typeof restoKiosks.$inferSelect;
export type KioskDto = { id: string; name: string; publicToken: string; terminalId: string | null; lastSeenAt: string | null };

const MAX_KIOSKS = 20;
/** Pedidos de tótem sin tomar: más que esto es alguien jugando con la pantalla. */
const MAX_PENDING = 40;

export const kioskSchema = z.object({ name: z.string().trim().min(1, 'Escribe un nombre.').max(40, 'Usa hasta 40 caracteres.') });
export const updateKioskSchema = kioskSchema.partial().extend({ terminalId: z.string().trim().min(1).max(80).nullable().optional() });
export const placeKioskOrderSchema = placeTableOrderSchema.extend({ channel: z.enum(['counter', 'takeaway']) });

const kioskOn = (location: RestoLocationRow) => {
    const settings = parseLocationSettings(location.settings);
    return location.status === 'active' && (['kiosk', 'ordering', 'catalog'] as const).every((flag) => isRestoFeatureEnabled(settings, flag));
};
export const toKioskDto = (row: KioskRow): KioskDto => ({ id: row.id, name: row.name, publicToken: row.publicToken, terminalId: row.terminalId, lastSeenAt: row.lastSeenAt?.toISOString() ?? null });

export async function loadKioskLocation(dbOrTx: any, actor: RestoActor, locationId: string): Promise<RestoLocationRow> {
    requirePermission(actor, 'location:manage');
    const location = await loadLocationForActor(dbOrTx, actor, locationId);
    if (!kioskOn(location)) throw new DomainError('feature_disabled', 'El tótem aún no está disponible para este local.');
    return location;
}
export const listKiosks = async (db: any, location: RestoLocationRow): Promise<KioskDto[]> =>
    ((await db.select().from(restoKiosks).where(eq(restoKiosks.locationId, location.id)).orderBy(asc(restoKiosks.createdAt))) as KioskRow[]).map(toKioskDto);

export async function createKiosk(tx: any, location: RestoLocationRow, input: z.output<typeof kioskSchema>): Promise<KioskDto> {
    const existing = await listKiosks(tx, location);
    if (existing.length >= MAX_KIOSKS) throw new DomainError('conflict', `Puedes tener hasta ${MAX_KIOSKS} tótems por local.`);
    const [row] = await tx.insert(restoKiosks).values({ accountId: location.accountId, locationId: location.id, name: input.name, publicToken: newPublicToken() }).returning();
    return toKioskDto(row);
}
const own = (location: RestoLocationRow, id: string) => and(eq(restoKiosks.id, id), eq(restoKiosks.locationId, location.id));
export async function updateKiosk(tx: any, location: RestoLocationRow, id: string, patch: { name?: string; publicToken?: string; terminalId?: string | null }): Promise<KioskDto> {
    const [row] = await tx.update(restoKiosks).set(patch).where(own(location, id)).returning();
    if (!row) throw new DomainError('not_found', 'No encontramos ese tótem.');
    return toKioskDto(row);
}
export const deleteKiosk = (tx: any, location: RestoLocationRow, id: string) => tx.delete(restoKiosks).where(own(location, id));

// ── En la pantalla ───────────────────────────────────────────────────────────

const inactive = () => new DomainError('not_found', 'Este tótem no está activo. Pide ayuda al personal.');

export async function resolveKiosk(dbOrTx: any, token: string, options: { forUpdate?: boolean } = {}): Promise<{ kiosk: KioskRow; location: RestoLocationRow }> {
    if (!PUBLIC_TOKEN_RE.test(token)) throw inactive();
    const [kiosk]: KioskRow[] = await dbOrTx.select().from(restoKiosks).where(eq(restoKiosks.publicToken, token)).limit(1);
    if (!kiosk) throw inactive();
    let query = dbOrTx.select().from(restoLocations).where(eq(restoLocations.id, kiosk.locationId)).limit(1);
    if (options.forUpdate) query = query.for('update');
    const [location]: RestoLocationRow[] = await query;
    if (!location || !kioskOn(location)) throw inactive();
    return { kiosk, location };
}

export type PublicKioskDto = {
    menu: PublicMenuDto;
    /** false = fuera de horario: la pantalla lo avisa y no toma pedidos. */
    open: boolean;
    /** Cómo se puede pagar en la pantalla; si está vacío, se paga en caja. */
    payment: { qr: boolean; card: boolean };
};

export async function getPublicKiosk(db: any, token: string, now = new Date()): Promise<PublicKioskDto> {
    const { kiosk, location } = await resolveKiosk(db, token);
    const settings = parseLocationSettings(location.settings);
    const connected = isRestoFeatureEnabled(settings, 'settlement') && Boolean(await getRestoMercadoPagoAccount(db, location.accountId));
    await db.update(restoKiosks).set({ lastSeenAt: now }).where(eq(restoKiosks.id, kiosk.id));
    return {
        menu: await buildLocationMenu(db, location),
        open: !settings.openingHours || openingStatus(settings.openingHours, location.timezone, now).open,
        payment: { qr: connected, card: connected && kiosk.terminalId !== null },
    };
}

export async function placeKioskOrderCommand(tx: any, token: string, input: z.output<typeof placeKioskOrderSchema>, base: PublicCommandBase): Promise<{ value: PublicOrderDto; events: DomainEventEnvelope[] }> {
    const { location } = await resolveKiosk(tx, token, { forUpdate: true });
    const settings = parseLocationSettings(location.settings);
    if (settings.openingHours && !openingStatus(settings.openingHours, location.timezone, base.now ?? new Date()).open) throw new DomainError('conflict', 'El local está cerrado en este momento.', { reason: 'closed' });
    const [{ pending }] = await tx.select({ pending: sql<number>`count(*)::int` }).from(restoOrders).where(and(eq(restoOrders.locationId, location.id), eq(restoOrders.source, 'kiosk'), eq(restoOrders.status, 'received')));
    if (pending >= MAX_PENDING) throw new DomainError('conflict', 'Hay muchos pedidos en espera. Pide ayuda al personal.');
    const { order, items, events } = await insertOrder(tx, location, input, { channel: input.channel, source: 'kiosk', table: null, customerName: input.customerName, deliveryFeeMinor: 0 }, base);
    return { value: await publicOrderView(tx, order, items, location), events };
}

/** Cobro del pedido recién hecho en la terminal que está junto a esta pantalla. */
export async function requestKioskCardPayment(tx: any, token: string, trackingToken: string, base: PublicCommandBase) {
    const { kiosk, location } = await resolveKiosk(tx, token);
    if (!kiosk.terminalId) throw new DomainError('precondition_failed', 'Este tótem no tiene terminal. Paga en la caja.');
    const [order] = await tx.select({ id: restoOrders.id }).from(restoOrders)
        .where(and(eq(restoOrders.trackingToken, trackingToken), eq(restoOrders.locationId, location.id), eq(restoOrders.source, 'kiosk'))).limit(1);
    if (!order) throw new DomainError('not_found', 'No encontramos este pedido.');
    return createPaymentLink(tx, { actor: { type: 'public' }, vertical: RESTO_VERTICAL, businessId: location.accountId, locationId: location.id, ...base },
        location, { orderIds: [order.id], split: null, tipMinor: 0, expectedAmountMinor: null }, null, null, kiosk.terminalId);
}
