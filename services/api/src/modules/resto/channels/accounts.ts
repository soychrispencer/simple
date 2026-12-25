import { and, eq } from 'drizzle-orm';
import { z } from 'zod';
import { RESTO_CHANNEL_PROVIDERS, restoChannelAccounts, type RestoChannelProvider } from '../../../db/schema/resto.js';
import { rappiGateway } from '../../delivery-apps/rappi.js';
import { DeliveryAppError, type DeliveryAppGateway } from '../../delivery-apps/types.js';
import { uberEatsGateway } from '../../delivery-apps/uber-eats.js';
import { DomainError } from '../../platform/domain/errors.js';
import { isRestoFeatureEnabled, parseLocationSettings } from '../shared/flags.js';
import { openOptional, openSecret, sealOptional, sealSecret } from '../shared/secrets.js';
import { loadLocationForActor, requirePermission, type RestoActor, type RestoLocationRow } from '../tenant/service.js';

export type ChannelAccount = typeof restoChannelAccounts.$inferSelect;
export type ChannelGateways = Record<RestoChannelProvider, DeliveryAppGateway>;
export const channelGateways: ChannelGateways = { uber_eats: uberEatsGateway, rappi: rappiGateway };
export const CHANNEL_NAME: Record<RestoChannelProvider, string> = { uber_eats: 'Uber Eats', rappi: 'Rappi' };

/** Rappi cambia de dominio por país y solo el de Chile está comprobado. */
const supported = (provider: RestoChannelProvider, location: RestoLocationRow) => provider !== 'rappi' || location.countryCode === 'CL';

const text = (max: number, message: string) => z.string().trim().min(1, message).max(max, `Usa hasta ${max} caracteres.`);
export const connectChannelSchema = z.object({
    storeId: text(80, 'Escribe el ID de la tienda.'),
    clientId: text(160, 'Escribe el Client ID.'),
    clientSecret: text(300, 'Escribe el Client Secret.'),
});
export const updateChannelSchema = z.object({ autoAccept: z.boolean().optional(), prepMinutes: z.number().int().min(5, 'Mínimo 5 minutos.').max(120, 'Máximo 120 minutos.').optional() });

export type ChannelDto = {
    provider: RestoChannelProvider;
    supported: boolean;
    connected: boolean;
    storeId: string | null;
    storeName: string | null;
    autoAccept: boolean;
    prepMinutes: number;
    /** Dirección que se copia en el panel de la app; null si se registra sola. */
    webhookUrl: string | null;
    /** false: la app no nos avisará si cancela un pedido. */
    cancelNotices: boolean;
    lastOrderAt: string | null;
    lastError: string | null;
};

const webhookUrl = (provider: RestoChannelProvider) => {
    const base = process.env.API_BASE_URL?.trim().replace(/\/+$/, '');
    return base ? `${base}/api/resto/v1/public/channels/${provider}/webhook` : null;
};

const toDto = (provider: RestoChannelProvider, location: RestoLocationRow, account?: ChannelAccount): ChannelDto => ({
    provider,
    supported: supported(provider, location),
    connected: Boolean(account),
    storeId: account?.storeId ?? null,
    storeName: account?.storeName ?? null,
    autoAccept: account?.autoAccept ?? false,
    prepMinutes: account?.prepMinutes ?? 20,
    webhookUrl: provider === 'uber_eats' ? webhookUrl(provider) : null,
    cancelNotices: provider === 'uber_eats' || Boolean(account?.webhookSecret),
    lastOrderAt: account?.lastOrderAt?.toISOString() ?? null,
    lastError: account?.lastError ?? null,
});

export async function loadChannelLocation(db: any, actor: RestoActor, locationId: string): Promise<RestoLocationRow> {
    requirePermission(actor, 'location:manage');
    const location = await loadLocationForActor(db, actor, locationId);
    if (!channelsEnabled(location)) throw new DomainError('feature_disabled', 'Las apps de delivery aún no están disponibles para este local.');
    return location;
}
export const channelsEnabled = (location: RestoLocationRow): boolean => {
    const settings = parseLocationSettings(location.settings);
    return isRestoFeatureEnabled(settings, 'channels') && isRestoFeatureEnabled(settings, 'ordering');
};

export async function listChannels(db: any, location: RestoLocationRow): Promise<ChannelDto[]> {
    const rows: ChannelAccount[] = await db.select().from(restoChannelAccounts).where(eq(restoChannelAccounts.locationId, location.id));
    return RESTO_CHANNEL_PROVIDERS.map((provider) => toDto(provider, location, rows.find((row) => row.provider === provider)));
}

const opened = (row: ChannelAccount): ChannelAccount => ({ ...row, clientSecret: openSecret(row.clientSecret), webhookSecret: openOptional(row.webhookSecret), accessToken: openOptional(row.accessToken) });

export async function getChannelAccount(db: any, locationId: string, provider: RestoChannelProvider): Promise<ChannelAccount | null> {
    const [row]: ChannelAccount[] = await db.select().from(restoChannelAccounts).where(and(eq(restoChannelAccounts.locationId, locationId), eq(restoChannelAccounts.provider, provider))).limit(1);
    return row ? opened(row) : null;
}

/** Más de un negocio puede declarar la misma tienda: decide la firma, hecha con sus propias credenciales. */
export async function accountsForStore(db: any, provider: RestoChannelProvider, storeId: string): Promise<ChannelAccount[]> {
    const rows: ChannelAccount[] = await db.select().from(restoChannelAccounts).where(and(eq(restoChannelAccounts.provider, provider), eq(restoChannelAccounts.storeId, storeId)));
    return rows.map(opened);
}
/** La clave de avisos de Rappi podría ser una sola por cuenta y cambiar al sumar otra tienda. */
export async function sharedSecrets(db: any, account: ChannelAccount): Promise<string[]> {
    const rows: ChannelAccount[] = await db.select().from(restoChannelAccounts)
        .where(and(eq(restoChannelAccounts.provider, account.provider), eq(restoChannelAccounts.accountId, account.accountId), eq(restoChannelAccounts.clientId, account.clientId)));
    return rows.map((row) => openOptional(row.webhookSecret)).filter((secret): secret is string => secret !== null);
}

/** Las apps limitan cuántos accesos se piden: se guarda y se renueva si vence o lo rechazan. */
export async function withChannelToken<T>(db: any, gateway: DeliveryAppGateway, account: ChannelAccount, run: (token: string) => Promise<T>): Promise<T> {
    const renew = async () => {
        const token = await gateway.login(account.clientId, account.clientSecret);
        await db.update(restoChannelAccounts).set({ accessToken: sealSecret(token.accessToken), accessTokenExpiresAt: token.expiresAt })
            .where(and(eq(restoChannelAccounts.id, account.id), eq(restoChannelAccounts.connectedAt, account.connectedAt)));
        return token.accessToken;
    };
    const fresh = account.accessToken && account.accessTokenExpiresAt && account.accessTokenExpiresAt.getTime() > Date.now() + 60_000;
    const token = fresh ? account.accessToken as string : await renew();
    try {
        return await run(token);
    } catch (error) {
        if (!fresh || !(error instanceof DeliveryAppError) || error.status !== 401) throw error;
        return run(await renew());
    }
}

export async function connectChannel(db: any, gateways: ChannelGateways, actor: RestoActor, location: RestoLocationRow, provider: RestoChannelProvider, input: z.infer<typeof connectChannelSchema>): Promise<ChannelDto[]> {
    if (!supported(provider, location)) throw new DomainError('precondition_failed', 'Rappi está disponible solo para locales en Chile.');
    const gateway = gateways[provider];
    const name = CHANNEL_NAME[provider];
    let token;
    let storeName: string | null;
    try {
        token = await gateway.login(input.clientId, input.clientSecret);
    } catch (error) {
        console.warn('[resto] no se pudo entrar a la app de delivery', provider, error instanceof Error ? error.message : error);
        if (!(error instanceof DeliveryAppError) || error.transient) throw new DomainError('conflict', `${name} no respondió. Inténtalo de nuevo.`);
        throw new DomainError('validation', `${name} no aceptó estas credenciales.`, { fieldErrors: { clientSecret: 'Revisa el Client ID y el Client Secret.' } });
    }
    try {
        storeName = await gateway.verifyStore(token.accessToken, input.storeId);
    } catch (error) {
        if (!(error instanceof DeliveryAppError) || error.transient) throw new DomainError('conflict', `${name} no respondió. Inténtalo de nuevo.`);
        throw new DomainError('validation', `Tu cuenta no tiene acceso a esa tienda en ${name}.`, { fieldErrors: { storeId: 'Revisa el ID de la tienda.' } });
    }
    let webhookSecret: string | null = null;
    const url = webhookUrl(provider);
    if (gateway.subscribe && url) {
        // Sin este aviso igual entran los pedidos; la tarjeta dice que falta.
        webhookSecret = await gateway.subscribe(token.accessToken, input.storeId, url).catch((error) => {
            console.warn('[resto] no se registró el aviso de cancelaciones', provider, error instanceof Error ? error.message : error);
            return null;
        });
    }
    const now = new Date();
    const values = {
        storeId: input.storeId, storeName, clientId: input.clientId, clientSecret: sealSecret(input.clientSecret), webhookSecret: sealOptional(webhookSecret),
        accessToken: sealSecret(token.accessToken), accessTokenExpiresAt: token.expiresAt, lastError: null,
        nextPollAt: gateway.listNew ? now : null, connectedByUserId: actor.userId, connectedAt: now, updatedAt: now,
    };
    await db.insert(restoChannelAccounts).values({ accountId: location.accountId, locationId: location.id, provider, ...values })
        .onConflictDoUpdate({ target: [restoChannelAccounts.locationId, restoChannelAccounts.provider], set: values });
    return listChannels(db, location);
}

const own = (location: RestoLocationRow, provider: RestoChannelProvider) => and(eq(restoChannelAccounts.locationId, location.id), eq(restoChannelAccounts.provider, provider));

export async function updateChannel(db: any, location: RestoLocationRow, provider: RestoChannelProvider, input: z.infer<typeof updateChannelSchema>): Promise<ChannelDto[]> {
    const updated = await db.update(restoChannelAccounts).set({ ...input, updatedAt: new Date() }).where(own(location, provider)).returning({ id: restoChannelAccounts.id });
    if (updated.length === 0) throw new DomainError('not_found', 'Esta app no está conectada.');
    return listChannels(db, location);
}
export async function disconnectChannel(db: any, location: RestoLocationRow, provider: RestoChannelProvider): Promise<ChannelDto[]> {
    await db.delete(restoChannelAccounts).where(own(location, provider));
    return listChannels(db, location);
}
