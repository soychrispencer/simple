import { and, asc, count, eq, gt, isNotNull, lte, sql } from 'drizzle-orm';
import { restoChatMessages, restoChats, restoLocations } from '../../../db/schema/resto.js';
import type { DomainEventEnvelope } from '../../platform/domain/events.js';
import { buildEvent } from '../../platform/domain/events.js';
import { writeOutbox } from '../../platform/domain/outbox.js';
import type { RestoAi } from '../ai/runs.js';
import type { RestoLocationRow } from '../tenant/service.js';
import { getWhatsappAccount } from './account.js';
import { confirmDraft, confirming, decideReply, loadPlace, transcribe, type Reply } from './assistant.js';
import { chatUpdatedV1 } from './events.js';
import { handoff, messagingEnabled, pendingMessages, publicContext, purgeOldChats, queueMessage, setDraft, type ChatRow, type MessageRow } from './inbox.js';
import { WhatsappError, type WhatsappGateway } from './whatsapp.js';

const MINUTE = 60_000;
/** Mientras se atiende, nadie más la toma; si el proceso se cae, otro la retoma. */
const LEASE_MS = 2 * MINUTE;
const MAX_ATTEMPTS = 3;
/** Freno a conversaciones sin fin: después de esto responde una persona. */
const MAX_REPLIES_PER_DAY = 40;
const RETRY_MINUTES = [0.2, 1, 5, 20];

export type MessagingDeps = { db: any; gateway: WhatsappGateway; ai: RestoAi | null };

async function finish(db: any, chatId: string, handled: string[], run: (tx: any, chat: ChatRow) => Promise<void>): Promise<void> {
    await db.transaction(async (tx: any) => {
        const [chat]: ChatRow[] = await tx.select().from(restoChats).where(eq(restoChats.id, chatId)).limit(1).for('update');
        if (!chat) return;
        await tx.update(restoChatMessages).set({ status: 'handled' }).where(and(eq(restoChatMessages.chatId, chatId), eq(restoChatMessages.status, 'received'), sql`${restoChatMessages.id} = ANY(${sql.param(handled)}::uuid[])`));
        // Si llegó algo más mientras tanto, se atiende enseguida.
        const newer = (await pendingMessages(tx, chatId)).length > 0;
        await tx.update(restoChats).set({ attempts: 0, dueAt: newer && chat.mode === 'assistant' ? new Date() : null }).where(eq(restoChats.id, chatId));
        await run(tx, chat);
    });
}

async function answer(deps: MessagingDeps, chat: ChatRow, location: RestoLocationRow, now: Date): Promise<void> {
    const { db, gateway, ai } = deps;
    const account = await getWhatsappAccount(db, location.id);
    const pending = await pendingMessages(db, chat.id);
    const ids = pending.map((message) => message.id);
    if (!account || !messagingEnabled(location) || pending.length === 0) return finish(db, chat.id, [], async () => {});
    await gateway.markRead(account, pending[pending.length - 1].providerId as string, chat.mode === 'assistant').catch(() => {});

    for (const message of pending.filter((item) => item.kind === 'audio' && !item.body && item.payload?.mediaId)) {
        try {
            message.body = await transcribe(db, ai, location, await gateway.downloadMedia(account, message.payload!.mediaId as string));
            await db.update(restoChatMessages).set({ body: message.body }).where(eq(restoChatMessages.id, message.id));
        } catch (error) {
            console.warn('[resto] no se pudo transcribir un audio', error instanceof Error ? error.message : error);
        }
    }
    if (chat.mode === 'person') {
        return finish(db, chat.id, ids, async (tx) => writeOutbox(tx, [buildEvent(chatUpdatedV1, publicContext(location, chat.id), { aggregateId: chat.id, payload: {} })]));
    }

    const [{ replies }] = await db.select({ replies: count() }).from(restoChatMessages)
        .where(and(eq(restoChatMessages.chatId, chat.id), eq(restoChatMessages.author, 'assistant'), gt(restoChatMessages.createdAt, new Date(now.getTime() - 24 * 60 * MINUTE))));
    if (replies >= MAX_REPLIES_PER_DAY) return finish(db, chat.id, ids, async (tx) => { await handoff(tx, location, chat.id, 'limit', 'Le aviso al equipo para que siga contigo por aquí.'); });

    const place = await loadPlace(db, location);
    const decision = confirming(chat, pending, now);
    const reply: Reply | null = decision === 'yes' ? null : decision === 'expired' ? { body: 'Ese resumen ya no está vigente. Dime qué necesitas y lo armamos de nuevo.', draft: null } : await decideReply(db, ai, place, chat, pending, now);

    await finish(db, chat.id, ids, async (tx, current) => {
        // Una persona tomó la conversación mientras se pensaba la respuesta.
        if (current.mode === 'person') return;
        const events: DomainEventEnvelope[] = [];
        let final = reply;
        if (!final) {
            // Solo vale lo que el cliente vio: el mismo borrador, sin usar.
            if (current.draft?.id !== chat.draft?.id || !current.draft) return;
            const outcome = await confirmDraft(tx, place, current, current.draft, now);
            final = outcome.reply;
            events.push(...outcome.events);
        }
        if (final.person) return void await handoff(tx, location, chat.id, final.person, final.body);
        if (final.draft !== undefined) await setDraft(tx, chat.id, final.draft);
        await tx.update(restoChats).set({ unread: 0 }).where(eq(restoChats.id, chat.id));
        await queueMessage(tx, chat.id, { author: 'assistant', body: final.body, buttons: final.buttons });
        await writeOutbox(tx, [buildEvent(chatUpdatedV1, publicContext(location, chat.id), { aggregateId: chat.id, payload: {} })]);
    });
}

/** Atiende la siguiente conversación pendiente. `false` si no hay. */
export async function processNextChat(deps: MessagingDeps, now = new Date()): Promise<boolean> {
    const { db } = deps;
    const claimed: ChatRow | null = await db.transaction(async (tx: any) => {
        const [row]: ChatRow[] = await tx.select().from(restoChats).where(and(isNotNull(restoChats.dueAt), lte(restoChats.dueAt, now))).orderBy(asc(restoChats.dueAt)).limit(1).for('update', { skipLocked: true });
        if (!row) return null;
        await tx.update(restoChats).set({ dueAt: new Date(now.getTime() + LEASE_MS), attempts: row.attempts + 1 }).where(eq(restoChats.id, row.id));
        return row;
    });
    if (!claimed) return false;
    const [location]: RestoLocationRow[] = await db.select().from(restoLocations).where(eq(restoLocations.id, claimed.locationId)).limit(1);
    try {
        await answer(deps, claimed, location, now);
    } catch (error) {
        console.error('[resto] no se pudo responder una conversación', claimed.id, error);
        if (claimed.attempts + 1 >= MAX_ATTEMPTS) {
            const ids = (await pendingMessages(db, claimed.id)).map((message) => message.id);
            await finish(db, claimed.id, ids, async (tx, chat) => { if (chat.mode === 'assistant') await handoff(tx, location, claimed.id, 'failed', 'Tuve un problema para responderte. Ya le avisé al equipo.'); });
        } else await db.update(restoChats).set({ dueAt: new Date(now.getTime() + 10_000) }).where(eq(restoChats.id, claimed.id));
    }
    return true;
}

/** Envía el siguiente mensaje en espera, respetando el orden de cada conversación. */
export async function sendNextMessage({ db, gateway }: MessagingDeps, now = new Date()): Promise<boolean> {
    const claimed: MessageRow | null = await db.transaction(async (tx: any) => {
        const [row]: MessageRow[] = await tx.select().from(restoChatMessages).where(and(
            eq(restoChatMessages.status, 'queued'), lte(restoChatMessages.nextAttemptAt, now),
            sql`NOT EXISTS (SELECT 1 FROM ${restoChatMessages} earlier WHERE earlier.chat_id = ${restoChatMessages.chatId} AND earlier.status = 'queued' AND earlier.created_at < ${restoChatMessages.createdAt})`,
        )).orderBy(asc(restoChatMessages.createdAt)).limit(1).for('update', { skipLocked: true });
        if (!row) return null;
        await tx.update(restoChatMessages).set({ attempts: row.attempts + 1, nextAttemptAt: new Date(now.getTime() + MINUTE) }).where(eq(restoChatMessages.id, row.id));
        return row;
    });
    if (!claimed) return false;
    const [{ chat, location }]: Array<{ chat: ChatRow; location: RestoLocationRow }> = await db.select({ chat: restoChats, location: restoLocations }).from(restoChats).innerJoin(restoLocations, eq(restoLocations.id, restoChats.locationId)).where(eq(restoChats.id, claimed.chatId)).limit(1);
    const settle = async (patch: Partial<typeof restoChatMessages.$inferInsert>) => db.transaction(async (tx: any) => {
        await tx.update(restoChatMessages).set(patch).where(eq(restoChatMessages.id, claimed.id));
        await writeOutbox(tx, [buildEvent(chatUpdatedV1, publicContext(location, chat.id), { aggregateId: chat.id, payload: {} })]);
    });
    const account = await getWhatsappAccount(db, location.id);
    if (!account) {
        await settle({ status: 'failed', nextAttemptAt: null, error: 'WhatsApp está desconectado.' });
        return true;
    }
    try {
        const providerId = await gateway.send(account, chat.phone, { body: claimed.body, buttons: claimed.payload?.buttons });
        await settle({ status: 'sent', providerId, nextAttemptAt: null, error: null });
    } catch (error) {
        const definitive = error instanceof WhatsappError && error.definitive;
        const expired = error instanceof WhatsappError && (error.status === 401 || error.code === 190);
        if (definitive || claimed.attempts >= RETRY_MINUTES.length) await settle({ status: 'failed', nextAttemptAt: null, error: expired ? 'Meta ya no acepta el token. Vuelve a conectar WhatsApp en Ajustes.' : 'WhatsApp no aceptó el mensaje.' });
        else await db.update(restoChatMessages).set({ nextAttemptAt: new Date(now.getTime() + RETRY_MINUTES[claimed.attempts] * MINUTE) }).where(eq(restoChatMessages.id, claimed.id));
        console.warn('[resto] envío de WhatsApp', error instanceof Error ? error.message : error);
    }
    return true;
}

export function startMessagingWorker(deps: MessagingDeps, options: { intervalMs?: number; onProcessed?: () => void } = {}): { stop: () => void } {
    let stopped = false;
    const timers = new Set<ReturnType<typeof setTimeout>>();
    // Pensar una respuesta toma segundos: los envíos van por su cuenta para no esperar.
    const loop = (step: () => Promise<boolean>) => {
        const schedule = (delay: number) => {
            if (stopped) return;
            const timer = setTimeout(async () => {
                timers.delete(timer);
                let worked = false;
                try {
                    worked = await step();
                    if (worked) options.onProcessed?.();
                } catch (error) {
                    console.error('[resto] mensajes de WhatsApp', error);
                }
                schedule(worked ? 0 : options.intervalMs ?? 1500);
            }, delay);
            timer.unref?.();
            timers.add(timer);
        };
        schedule(options.intervalMs ?? 1500);
    };
    // Dos a la vez: una respuesta lenta no deja esperando a los demás locales.
    loop(() => processNextChat(deps));
    loop(() => processNextChat(deps));
    loop(() => sendNextMessage(deps));
    const cleaner = setInterval(() => void purgeOldChats(deps.db).catch((error) => console.error('[resto] limpieza de conversaciones', error)), 24 * 60 * MINUTE);
    cleaner.unref?.();
    return { stop: () => { stopped = true; timers.forEach(clearTimeout); clearInterval(cleaner); } };
}
