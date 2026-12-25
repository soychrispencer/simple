import { and, asc, desc, eq, inArray, isNotNull, lt, sql } from 'drizzle-orm';
import { restoChatMessages, restoChats, restoOrders, restoWhatsappAccounts, type RestoChatButton, type RestoChatDraft } from '../../../db/schema/resto.js';
import { DomainError } from '../../platform/domain/errors.js';
import { buildEvent, type CommandContext, type DomainEventEnvelope } from '../../platform/domain/events.js';
import { writeOutbox, type OutboxHandler } from '../../platform/domain/outbox.js';
import { isRestoFeatureEnabled, parseLocationSettings } from '../shared/flags.js';
import { nameOf, userNames } from '../shared/users.js';
import { loadLocationForActor, requirePermission, RESTO_VERTICAL, type RestoActor, type RestoLocationRow } from '../tenant/service.js';
import { chatHandoffV1, chatReceivedV1, chatUpdatedV1 } from './events.js';
import type { DeliveryUpdate, InboundMessage } from './whatsapp.js';

export type ChatRow = typeof restoChats.$inferSelect;
export type MessageRow = typeof restoChatMessages.$inferSelect;
type Output<T> = { value: T; events: DomainEventEnvelope[] };

/** Meta solo permite responder libremente hasta 24 horas después del último mensaje del cliente. */
export const REPLY_WINDOW_MS = 24 * 60 * 60_000;
/** Mucha gente escribe en varios mensajes cortos: se espera un momento y se responde a todos juntos. */
const SETTLE_MS = 2500;

export const messagingEnabled = (location: RestoLocationRow) => isRestoFeatureEnabled(parseLocationSettings(location.settings), 'messaging');
export const canReply = (chat: Pick<ChatRow, 'lastInboundAt'>, now = new Date()) => chat.lastInboundAt !== null && now.getTime() - chat.lastInboundAt.getTime() < REPLY_WINDOW_MS;

export async function loadMessagingLocation(db: any, actor: RestoActor, locationId: string): Promise<RestoLocationRow> {
    const location = await loadLocationForActor(db, actor, locationId);
    if (!messagingEnabled(location)) throw new DomainError('feature_disabled', 'Los mensajes de WhatsApp no están disponibles en este local.');
    return location;
}

export const publicContext = (location: RestoLocationRow, correlationId: string): CommandContext => ({
    actor: { type: 'public' }, vertical: RESTO_VERTICAL, businessId: location.accountId, locationId: location.id, correlationId, causationId: null,
});

// ── Lo que llega de Meta ─────────────────────────────────────────────────────

export async function receiveMessages(db: any, location: RestoLocationRow, inbound: InboundMessage[], updates: DeliveryUpdate[], correlationId: string): Promise<DomainEventEnvelope[]> {
    const settings = parseLocationSettings(location.settings).whatsapp;
    return db.transaction(async (tx: any) => {
        const now = new Date();
        const events: DomainEventEnvelope[] = [];
        await tx.update(restoWhatsappAccounts).set({ lastWebhookAt: now }).where(eq(restoWhatsappAccounts.locationId, location.id));
        for (const message of inbound) {
            await tx.insert(restoChats).values({ accountId: location.accountId, locationId: location.id, phone: message.from, name: message.name, mode: settings.assistant ? 'assistant' : 'person' }).onConflictDoNothing();
            const [chat]: ChatRow[] = await tx.select().from(restoChats).where(and(eq(restoChats.locationId, location.id), eq(restoChats.phone, message.from))).limit(1).for('update');
            const inserted = await tx.insert(restoChatMessages).values({
                chatId: chat.id, author: 'customer', kind: message.kind, body: message.body, status: 'received', providerId: message.providerId, createdAt: now,
                payload: message.buttonId ? { buttonId: message.buttonId } : message.mediaId ? { mediaId: message.mediaId } : null,
            }).onConflictDoNothing().returning({ id: restoChatMessages.id });
            // Meta repite los avisos que no alcanza a confirmar.
            if (inserted.length === 0) continue;
            const person = chat.mode === 'person' || !settings.assistant;
            await tx.update(restoChats).set({
                name: message.name ?? chat.name, lastMessageAt: now, unread: sql`${restoChats.unread} + 1`, attempts: 0,
                lastInboundAt: message.at < now ? message.at : now,
                dueAt: person && message.kind !== 'audio' ? null : new Date(now.getTime() + SETTLE_MS),
            }).where(eq(restoChats.id, chat.id));
            events.push(buildEvent(chatReceivedV1, publicContext(location, correlationId), { aggregateId: chat.id, payload: { needsPerson: person } }));
        }
        for (const update of updates) {
            // Los avisos llegan desordenados: "entregado" no debe pisar a "leído".
            const before = { sent: ['queued'], delivered: ['queued', 'sent'], read: ['queued', 'sent', 'delivered'], failed: ['queued', 'sent'] } as const;
            const changed = await tx.update(restoChatMessages).set({ status: update.status, error: update.error }).where(and(
                eq(restoChatMessages.providerId, update.providerId), inArray(restoChatMessages.status, [...before[update.status]]),
                sql`${restoChatMessages.chatId} IN (SELECT id FROM ${restoChats} WHERE ${restoChats.locationId} = ${location.id})`,
            )).returning({ chatId: restoChatMessages.chatId });
            for (const { chatId } of changed) events.push(buildEvent(chatUpdatedV1, publicContext(location, correlationId), { aggregateId: chatId, payload: {} }));
        }
        await writeOutbox(tx, events);
        return events;
    });
}

// ── Bandeja del equipo ───────────────────────────────────────────────────────

export type ChatDto = {
    id: string; phone: string; name: string | null; mode: 'assistant' | 'person'; unread: number; lastMessageAt: string; preview: string; previewAuthor: MessageRow['author'] | null;
    /** Hasta cuándo se puede responder; null = ya pasó. */
    replyUntil: string | null;
};
export type MessageDto = { id: string; author: MessageRow['author']; kind: MessageRow['kind']; body: string; buttons: string[]; status: MessageRow['status']; error: string | null; sentBy: string | null; createdAt: string };
export type ChatDetailDto = ChatDto & { draft: boolean; lastOrder: { id: string; number: number; status: string } | null; messages: MessageDto[] };

const chatDto = (row: ChatRow, last: MessageRow | undefined, now: Date): ChatDto => ({
    id: row.id, phone: row.phone, name: row.name, mode: row.mode, unread: row.unread, lastMessageAt: row.lastMessageAt.toISOString(),
    preview: last ? last.body || (last.kind === 'audio' ? 'Mensaje de voz' : 'Archivo') : '', previewAuthor: last?.author ?? null,
    replyUntil: canReply(row, now) ? new Date(row.lastInboundAt!.getTime() + REPLY_WINDOW_MS).toISOString() : null,
});

export async function listChats(db: any, actor: RestoActor, location: RestoLocationRow): Promise<{ connected: boolean; waiting: number; items: ChatDto[] }> {
    requirePermission(actor, 'chats:reply');
    const [account] = await db.select({ id: restoWhatsappAccounts.locationId }).from(restoWhatsappAccounts).where(eq(restoWhatsappAccounts.locationId, location.id)).limit(1);
    const rows: ChatRow[] = await db.select().from(restoChats).where(eq(restoChats.locationId, location.id)).orderBy(desc(restoChats.lastMessageAt)).limit(100);
    const last: MessageRow[] = rows.length === 0 ? [] : await db.selectDistinctOn([restoChatMessages.chatId]).from(restoChatMessages)
        .where(inArray(restoChatMessages.chatId, rows.map((row) => row.id))).orderBy(restoChatMessages.chatId, desc(restoChatMessages.createdAt));
    const now = new Date();
    return { connected: Boolean(account), waiting: rows.filter((row) => row.mode === 'person' && row.unread > 0).length, items: rows.map((row) => chatDto(row, last.find((message) => message.chatId === row.id), now)) };
}

export async function loadChat(dbOrTx: any, location: RestoLocationRow, id: string, forUpdate = false): Promise<ChatRow> {
    let query = dbOrTx.select().from(restoChats).where(and(eq(restoChats.id, id), eq(restoChats.locationId, location.id))).limit(1);
    if (forUpdate) query = query.for('update');
    const [row]: ChatRow[] = await query;
    if (!row) throw new DomainError('not_found', 'No encontramos esa conversación.');
    return row;
}

export async function getChat(db: any, actor: RestoActor, location: RestoLocationRow, id: string): Promise<ChatDetailDto> {
    requirePermission(actor, 'chats:reply');
    const row = await loadChat(db, location, id);
    const messages: MessageRow[] = (await db.select().from(restoChatMessages).where(eq(restoChatMessages.chatId, id)).orderBy(desc(restoChatMessages.createdAt)).limit(100)).reverse();
    const names = await userNames(db, messages.map((message) => message.sentByUserId));
    const [order] = row.lastOrderId ? await db.select({ id: restoOrders.id, number: restoOrders.number, status: restoOrders.status }).from(restoOrders).where(eq(restoOrders.id, row.lastOrderId)).limit(1) : [];
    return {
        ...chatDto(row, messages.at(-1), new Date()), draft: row.draft !== null, lastOrder: order ?? null,
        messages: messages.map((message) => ({
            id: message.id, author: message.author, kind: message.kind, body: message.body, buttons: message.payload?.buttons?.map((button) => button.title) ?? [],
            status: message.status, error: message.error, sentBy: nameOf(names, message.sentByUserId), createdAt: message.createdAt.toISOString(),
        })),
    };
}

export async function markChatRead(db: any, actor: RestoActor, location: RestoLocationRow, id: string): Promise<void> {
    requirePermission(actor, 'chats:reply');
    await db.update(restoChats).set({ unread: 0 }).where(and(eq(restoChats.id, id), eq(restoChats.locationId, location.id)));
}

/** Deja un mensaje listo para enviar. El envío lo hace el proceso de mensajes, que reintenta si Meta no responde. */
export async function queueMessage(tx: any, chatId: string, message: { author: 'assistant' | 'staff'; body: string; buttons?: RestoChatButton[]; userId?: string }, now = new Date()): Promise<MessageRow> {
    const [row]: MessageRow[] = await tx.insert(restoChatMessages).values({
        chatId, author: message.author, body: message.body.slice(0, message.buttons ? 1024 : 4000), payload: message.buttons ? { buttons: message.buttons } : null,
        status: 'queued', nextAttemptAt: now, sentByUserId: message.userId ?? null, createdAt: now,
    }).returning();
    await tx.update(restoChats).set({ lastMessageAt: now }).where(eq(restoChats.id, chatId));
    return row;
}

export async function replyCommand(tx: any, actor: RestoActor, context: CommandContext, location: RestoLocationRow, id: string, body: string): Promise<Output<{ id: string }>> {
    requirePermission(actor, 'chats:reply');
    const chat = await loadChat(tx, location, id, true);
    if (!canReply(chat)) throw new DomainError('conflict', 'Pasaron más de 24 horas desde su último mensaje. WhatsApp solo permite responder cuando el cliente escriba de nuevo.', { reason: 'window_closed' });
    const message = await queueMessage(tx, id, { author: 'staff', body, userId: actor.userId });
    // Si una persona responde, el asistente se hace a un lado.
    await tx.update(restoChats).set({ mode: 'person', unread: 0, dueAt: null, draft: null }).where(eq(restoChats.id, id));
    const events = [buildEvent(chatUpdatedV1, { ...context, locationId: location.id }, { aggregateId: id, payload: {} })];
    await writeOutbox(tx, events);
    return { value: { id: message.id }, events };
}

export async function setChatModeCommand(tx: any, actor: RestoActor, context: CommandContext, location: RestoLocationRow, id: string, mode: 'assistant' | 'person'): Promise<Output<{ id: string }>> {
    requirePermission(actor, 'chats:reply');
    await loadChat(tx, location, id, true);
    if (mode === 'assistant' && !parseLocationSettings(location.settings).whatsapp.assistant) throw new DomainError('precondition_failed', 'Activa el asistente en Ajustes primero.');
    // Lo pendiente queda para la persona; al devolverla, el asistente parte de lo próximo que escriban.
    await tx.update(restoChats).set({ mode, dueAt: null, ...(mode === 'person' ? { draft: null } : { unread: 0 }) }).where(eq(restoChats.id, id));
    await tx.update(restoChatMessages).set({ status: 'handled' }).where(and(eq(restoChatMessages.chatId, id), eq(restoChatMessages.status, 'received')));
    const events = [buildEvent(chatUpdatedV1, { ...context, locationId: location.id }, { aggregateId: id, payload: {} })];
    await writeOutbox(tx, events);
    return { value: { id }, events };
}

export async function handoff(tx: any, location: RestoLocationRow, chatId: string, reason: 'requested' | 'assistant' | 'failed' | 'limit', body: string): Promise<DomainEventEnvelope[]> {
    await tx.update(restoChats).set({ mode: 'person', draft: null, dueAt: null, attempts: 0 }).where(eq(restoChats.id, chatId));
    await queueMessage(tx, chatId, { author: 'assistant', body });
    const events = [buildEvent(chatHandoffV1, publicContext(location, chatId), { aggregateId: chatId, payload: { reason } })];
    await writeOutbox(tx, events);
    return events;
}

export const setDraft = (tx: any, chatId: string, draft: RestoChatDraft | null) => tx.update(restoChats).set({ draft }).where(eq(restoChats.id, chatId));

// ── Avisos del pedido ────────────────────────────────────────────────────────

/** Pedidos hechos por WhatsApp: se avisa ahí mismo cuando los toman, están listos o se anulan. */
export const restoChatNoticeHandler: OutboxHandler = {
    name: 'resto.chat_notices',
    accepts: (event) => event.vertical === 'resto' && ['order.accepted', 'order.ready', 'order.cancelled'].includes(event.type),
    async handle(event, tx) {
        const [row]: Array<{ chat: ChatRow; order: typeof restoOrders.$inferSelect }> = await tx.select({ chat: restoChats, order: restoOrders }).from(restoChats)
            .innerJoin(restoOrders, eq(restoOrders.id, restoChats.lastOrderId)).where(eq(restoChats.lastOrderId, event.aggregateId)).limit(1);
        if (!row || !canReply(row.chat)) return;
        const text = {
            'order.accepted': `Ya estamos preparando tu pedido #${row.order.number}.`,
            'order.ready': `Tu pedido #${row.order.number} está listo para retirar.`,
            'order.cancelled': `El local anuló tu pedido #${row.order.number}. Si tienes dudas, escribe aquí.`,
        }[event.type] as string;
        await queueMessage(tx, row.chat.id, { author: 'assistant', body: text });
    },
};

/** Al borrar a un cliente se borran también sus conversaciones. */
export const deleteChatsByPhone = (tx: any, accountId: string, phone: string) => tx.delete(restoChats).where(and(eq(restoChats.accountId, accountId), eq(restoChats.phone, phone)));

/** Lo conversado no se guarda para siempre. */
export async function purgeOldChats(db: any, now = new Date()): Promise<void> {
    await db.delete(restoChats).where(and(isNotNull(restoChats.lastMessageAt), lt(restoChats.lastMessageAt, new Date(now.getTime() - 365 * 24 * 60 * 60_000))));
}

export const pendingMessages = (dbOrTx: any, chatId: string): Promise<MessageRow[]> => dbOrTx.select().from(restoChatMessages)
    .where(and(eq(restoChatMessages.chatId, chatId), eq(restoChatMessages.status, 'received'))).orderBy(asc(restoChatMessages.createdAt));
