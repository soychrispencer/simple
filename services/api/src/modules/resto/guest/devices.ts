import { and, eq } from 'drizzle-orm';
import webpush from 'web-push';
import { restoPushDevices } from '../../../db/schema/resto.js';
import type { DomainEventEnvelope } from '../../platform/domain/events.js';
import type { OutboxHandler } from '../../platform/domain/outbox.js';

type DeviceRow = typeof restoPushDevices.$inferSelect;
type Notice = { title: string; body: string; url: string; tag: string };

/** null = el servidor no tiene claves de avisos; la app no ofrece activarlos. */
export const pushPublicKey = (): string | null => (process.env.VAPID_PRIVATE_KEY && process.env.VAPID_PUBLIC_KEY) || null;

export async function saveDevice(db: any, locationId: string, userId: string, input: { endpoint: string; keys: { p256dh: string; auth: string } }): Promise<void> {
    const values = { locationId, userId, endpoint: input.endpoint, ...input.keys };
    // El mismo teléfono puede cambiar de local o de persona: manda lo último.
    await db.insert(restoPushDevices).values(values).onConflictDoUpdate({ target: restoPushDevices.endpoint, set: values });
}

export async function removeDevice(db: any, userId: string, endpoint: string): Promise<void> {
    await db.delete(restoPushDevices).where(and(eq(restoPushDevices.endpoint, endpoint), eq(restoPushDevices.userId, userId)));
}

const PLACES: Record<string, string> = { delivery: 'A domicilio', takeaway: 'Para llevar', counter: 'En el local', table: 'Desde la mesa' };

/** Qué merece interrumpir a alguien del equipo. Lo que hizo el propio equipo, no. */
export function noticeFor(event: DomainEventEnvelope): Notice | null {
    const payload = event.payload as Record<string, unknown>;
    if (event.actor.type !== 'public') return null;
    if (event.type === 'order.placed') {
        const count = Number(payload.itemCount);
        return { title: `Pedido nuevo #${payload.number}`, body: `${PLACES[String(payload.channel)] ?? 'Pedido'} · ${count} ${count === 1 ? 'producto' : 'productos'}`, url: '/panel/pedidos', tag: `order-${event.aggregateId}` };
    }
    if (event.type === 'table.called') {
        return { title: String(payload.tableName), body: payload.kind === 'bill' ? 'Pide la cuenta' : 'Llama al garzón', url: '/panel/mesas', tag: `call-${event.aggregateId}` };
    }
    if (event.type === 'chat.handoff') return { title: 'Un cliente espera tu respuesta', body: 'WhatsApp', url: '/panel/mensajes', tag: `chat-${event.aggregateId}` };
    if (event.type === 'chat.message_received' && payload.needsPerson) return { title: 'Mensaje de WhatsApp', body: 'Un cliente te escribió', url: '/panel/mensajes', tag: `chat-${event.aggregateId}` };
    if (event.type === 'reservation.created') {
        const count = Number(payload.partySize);
        const waiting = payload.kind === 'waitlist';
        return { title: waiting ? 'Alguien espera mesa' : payload.status === 'pending' ? 'Reserva por confirmar' : 'Reserva nueva', body: `${count} ${count === 1 ? 'persona' : 'personas'}`, url: '/panel/reservas', tag: `reservation-${event.aggregateId}` };
    }
    if (event.type === 'feedback.received' && Number(payload.rating) <= 2) {
        return { title: 'Un cliente tuvo una mala experiencia', body: 'Revisa su opinión', url: '/panel/clientes', tag: `feedback-${event.aggregateId}` };
    }
    return null;
}

async function send(db: any, devices: DeviceRow[], notice: Notice): Promise<void> {
    await Promise.all(devices.map(async (device) => {
        try {
            await webpush.sendNotification({ endpoint: device.endpoint, keys: { p256dh: device.p256dh, auth: device.auth } }, JSON.stringify(notice), { TTL: 15 * 60, urgency: 'high', timeout: 10_000 });
        } catch (error) {
            const status = (error as { statusCode?: number }).statusCode;
            if (status === 404 || status === 410) await db.delete(restoPushDevices).where(eq(restoPushDevices.id, device.id));
            else console.warn('[resto] no se pudo enviar un aviso', status ?? error);
        }
    }));
}

/** El envío no retiene la transacción del outbox: un aviso perdido no debe frenar al resto. */
export function restoPushHandler(db: any): OutboxHandler {
    return {
        name: 'resto.push',
        accepts: (event) => event.vertical === 'resto' && Boolean(event.locationId) && Boolean(pushPublicKey()) && noticeFor(event) !== null,
        async handle(event, tx) {
            const devices: DeviceRow[] = await tx.select().from(restoPushDevices).where(eq(restoPushDevices.locationId, event.locationId as string));
            const notice = noticeFor(event);
            if (notice && devices.length > 0) void send(db, devices, notice).catch((error) => console.warn('[resto] avisos', error));
        },
    };
}
