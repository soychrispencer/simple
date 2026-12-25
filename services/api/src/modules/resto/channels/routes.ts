import type { Context, Hono } from 'hono';
import { z } from 'zod';
import { RESTO_CHANNEL_PROVIDERS } from '../../../db/schema/resto.js';
import { verifyRappiSignature } from '../../delivery-apps/rappi.js';
import { verifyUberEatsSignature } from '../../delivery-apps/uber-eats.js';
import { DomainError } from '../../platform/domain/errors.js';
import { correlationOf, parseBody, parseUuid, readJson, type RestoRouteKit } from '../shared/http.js';
import { accountsForStore, connectChannel, connectChannelSchema, disconnectChannel, listChannels, loadChannelLocation, sharedSecrets, updateChannel, updateChannelSchema, type ChannelGateways } from './accounts.js';
import { cancelFromChannel, findLink, syncChannelOrder } from './orders.js';

const providerSchema = z.enum(RESTO_CHANNEL_PROVIDERS);
const idText = z.union([z.string(), z.number()]).transform(String);
const uberNotice = z.object({ event_type: z.string(), meta: z.object({ resource_id: z.string().min(1).max(120), user_id: z.string().min(1).max(80) }) });
const rappiNotice = z.object({ event: z.string().optional(), order_id: idText.optional(), store_id: idText });

const parse = <T>(schema: z.ZodType<T>, raw: string): T | null => {
    try {
        return schema.safeParse(JSON.parse(raw)).data ?? null;
    } catch {
        return null;
    }
};
const badSignature = () => new DomainError('unauthenticated', 'Firma de webhook inválida o ausente.');

export function registerChannelRoutes(app: Hono, { db, readActor, afterCommit }: RestoRouteKit, gateways: ChannelGateways): void {
    const base = '/locations/:locationId/channels';
    const read = async (c: Context) => {
        c.header('Cache-Control', 'no-store');
        const actor = await readActor(c);
        return { actor, location: await loadChannelLocation(db, actor, parseUuid(c.req.param('locationId'), 'Local')) };
    };
    const providerOf = (c: Context) => {
        const parsed = providerSchema.safeParse(c.req.param('provider'));
        if (!parsed.success) throw new DomainError('not_found', 'App no encontrada.');
        return parsed.data;
    };
    app.get(base, async (c) => c.json({ ok: true, data: await listChannels(db, (await read(c)).location) }));
    app.put(`${base}/:provider`, async (c) => {
        const { actor, location } = await read(c);
        return c.json({ ok: true, data: await connectChannel(db, gateways, actor, location, providerOf(c), parseBody(connectChannelSchema, await readJson(c))) });
    });
    app.patch(`${base}/:provider`, async (c) => {
        const { location } = await read(c);
        return c.json({ ok: true, data: await updateChannel(db, location, providerOf(c), parseBody(updateChannelSchema, await readJson(c))) });
    });
    app.delete(`${base}/:provider`, async (c) => c.json({ ok: true, data: await disconnectChannel(db, (await read(c)).location, providerOf(c)) }));

    /** Uber usa una sola dirección por aplicación: el aviso dice de qué tienda es y se vuelve a leer allá. */
    app.post('/public/channels/uber_eats/webhook', async (c) => {
        const raw = await c.req.text();
        const notice = parse(uberNotice, raw);
        const accounts = notice ? await accountsForStore(db, 'uber_eats', notice.meta.user_id) : [];
        const signed = accounts.filter((account) => verifyUberEatsSignature(raw, c.req.header('x-uber-signature'), account.clientSecret));
        if (!notice || signed.length === 0) throw badSignature();
        // Si no se puede leer, responde 500 y Uber reintenta.
        if (notice.event_type.startsWith('orders.')) for (const account of signed) afterCommit(await syncChannelOrder(db, gateways, account, notice.meta.resource_id, correlationOf(c)));
        return c.body(null, 200);
    });

    /** Rappi avisa las cancelaciones, y cada tres minutos pregunta si la tienda sigue conectada. */
    app.post('/public/channels/rappi/webhook', async (c) => {
        const raw = await c.req.text();
        const notice = parse(rappiNotice, raw);
        const accounts = notice ? await accountsForStore(db, 'rappi', notice.store_id) : [];
        if (notice && !notice.order_id) return accounts.length > 0 ? c.json({ status: 'OK', description: 'Conectada' }) : c.json({ status: 'KO', description: 'Tienda desconocida' }, 404);
        let valid = false;
        for (const account of accounts) {
            if (!(await sharedSecrets(db, account)).some((secret) => verifyRappiSignature(raw, c.req.header('rappi-signature'), secret))) continue;
            valid = true;
            const link = await findLink(db, account, notice!.order_id!);
            if (link && notice!.event?.startsWith('cancel')) afterCommit(await cancelFromChannel(db, link.orderId, 'Cancelado en Rappi', correlationOf(c)));
        }
        if (!valid) throw badSignature();
        return c.json({ status: 'OK' });
    });
}
