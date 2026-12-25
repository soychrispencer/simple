import type { Context, Hono } from 'hono';
import { eq } from 'drizzle-orm';
import { restoLocations } from '../../../db/schema/resto.js';
import { DomainError } from '../../platform/domain/errors.js';
import { PUBLIC_TOKEN_RE } from '../ordering/public.js';
import { commandContext, correlationOf, parseBody, parseUuid, readJson, requireIdempotencyKey, type RestoRouteKit } from '../shared/http.js';
import type { RestoLocationRow } from '../tenant/service.js';
import { connectWhatsapp, disconnectWhatsapp, getWhatsappAccountByToken, getWhatsappConnection } from './account.js';
import { getChat, listChats, loadMessagingLocation, markChatRead, messagingEnabled, receiveMessages, replyCommand, setChatModeCommand } from './inbox.js';
import { chatModeSchema, chatReplySchema, connectWhatsappSchema } from './schemas.js';
import { parseWebhook, verifyWebhookSignature, type WhatsappGateway } from './whatsapp.js';

export function registerMessagingRoutes(app: Hono, { db, readActor, runCommand, afterCommit }: RestoRouteKit, gateway: WhatsappGateway): void {
    const base = '/locations/:locationId';
    async function read(c: Context) {
        const actor = await readActor(c);
        c.header('Cache-Control', 'no-store');
        return { actor, location: await loadMessagingLocation(db, actor, parseUuid(c.req.param('locationId'), 'Local')) };
    }
    const chatId = (c: Context) => parseUuid(c.req.param('id'), 'Conversación');

    app.get(`${base}/whatsapp`, async (c) => {
        const { actor, location } = await read(c);
        return c.json({ ok: true, data: await getWhatsappConnection(db, actor, location) });
    });
    app.put(`${base}/whatsapp`, async (c) => {
        const { actor, location } = await read(c);
        await connectWhatsapp(db, gateway, actor, location, parseBody(connectWhatsappSchema, await readJson(c)));
        return c.json({ ok: true, data: await getWhatsappConnection(db, actor, location) });
    });
    app.delete(`${base}/whatsapp`, async (c) => {
        const { actor, location } = await read(c);
        await disconnectWhatsapp(db, actor, location);
        return c.json({ ok: true, data: await getWhatsappConnection(db, actor, location) });
    });

    app.get(`${base}/chats`, async (c) => {
        const { actor, location } = await read(c);
        return c.json({ ok: true, data: await listChats(db, actor, location) });
    });
    app.get(`${base}/chats/:id`, async (c) => {
        const { actor, location } = await read(c);
        return c.json({ ok: true, data: await getChat(db, actor, location, chatId(c)) });
    });
    app.post(`${base}/chats/:id/read`, async (c) => {
        const { actor, location } = await read(c);
        await markChatRead(db, actor, location, chatId(c));
        return c.json({ ok: true, data: null });
    });
    app.post(`${base}/chats/:id/messages`, async (c) => {
        requireIdempotencyKey(c);
        const locationId = parseUuid(c.req.param('locationId'), 'Local');
        const id = chatId(c);
        const { body } = parseBody(chatReplySchema, await readJson(c));
        return runCommand(c, { scope: `chat-reply:${id}`, request: { body }, status: 201 }, async (tx, actor) => replyCommand(tx, actor, commandContext(c, actor, locationId), await loadMessagingLocation(tx, actor, locationId), id, body));
    });
    app.put(`${base}/chats/:id/mode`, async (c) => {
        const locationId = parseUuid(c.req.param('locationId'), 'Local');
        const id = chatId(c);
        const { mode } = parseBody(chatModeSchema, await readJson(c));
        return runCommand(c, { scope: `chat-mode:${id}`, request: { mode } }, async (tx, actor) => setChatModeCommand(tx, actor, commandContext(c, actor, locationId), await loadMessagingLocation(tx, actor, locationId), id, mode));
    });

    // ── Meta ──────────────────────────────────────────────────────────────────

    const accountOf = async (c: Context) => {
        const token = c.req.param('token') ?? '';
        const account = PUBLIC_TOKEN_RE.test(token) ? await getWhatsappAccountByToken(db, token) : null;
        if (!account) throw new DomainError('not_found', 'No encontrado.');
        return account;
    };
    /** Meta comprueba la dirección al registrarla. */
    app.get('/public/whatsapp/:token', async (c) => {
        const account = await accountOf(c);
        if (c.req.query('hub.mode') !== 'subscribe' || c.req.query('hub.verify_token') !== account.webhookToken) throw new DomainError('forbidden', 'La clave no coincide.');
        return c.text((c.req.query('hub.challenge') ?? '').slice(0, 200));
    });
    app.post('/public/whatsapp/:token', async (c) => {
        const account = await accountOf(c);
        const rawBody = await c.req.text();
        if (!verifyWebhookSignature(rawBody, c.req.header('x-hub-signature-256'), account.appSecret)) throw new DomainError('unauthenticated', 'Firma de webhook inválida o ausente.');
        let payload: unknown;
        try { payload = JSON.parse(rawBody); } catch { throw new DomainError('validation', 'El aviso no es JSON válido.'); }
        const { messages, updates } = parseWebhook(payload, account.phoneNumberId);
        const [location]: RestoLocationRow[] = await db.select().from(restoLocations).where(eq(restoLocations.id, account.locationId)).limit(1);
        // Si falla la lectura responde 500 y Meta reintenta.
        if (location && messagingEnabled(location)) afterCommit(await receiveMessages(db, location, messages, updates, correlationOf(c)));
        return c.json({ ok: true });
    });
}
