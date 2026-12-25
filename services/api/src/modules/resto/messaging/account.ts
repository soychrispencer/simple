import { and, eq, ne } from 'drizzle-orm';
import { restoWhatsappAccounts } from '../../../db/schema/resto.js';
import { DomainError } from '../../platform/domain/errors.js';
import { newPublicToken } from '../ordering/service.js';
import { openSecret, sealSecret } from '../shared/secrets.js';
import { requirePermission, type RestoActor, type RestoLocationRow } from '../tenant/service.js';
import type { ConnectWhatsappInput } from './schemas.js';
import { WhatsappError, type WhatsappGateway } from './whatsapp.js';

export type WhatsappAccount = typeof restoWhatsappAccounts.$inferSelect;
export type WhatsappConnectionDto = {
    connected: boolean; displayPhone: string | null; verifiedName: string | null; connectedAt: string | null;
    /** Lo que se pega en Meta. Solo lo ve el dueño. */
    webhook: { url: string | null; verifyToken: string } | null;
    /** Último aviso de Meta: confirma que los mensajes están llegando. */
    lastWebhookAt: string | null;
};

const open = (row: WhatsappAccount | undefined): WhatsappAccount | null => (row ? { ...row, accessToken: openSecret(row.accessToken), appSecret: openSecret(row.appSecret) } : null);

export async function getWhatsappAccount(dbOrTx: any, locationId: string): Promise<WhatsappAccount | null> {
    return open((await dbOrTx.select().from(restoWhatsappAccounts).where(eq(restoWhatsappAccounts.locationId, locationId)).limit(1))[0]);
}
export async function getWhatsappAccountByToken(dbOrTx: any, token: string): Promise<WhatsappAccount | null> {
    return open((await dbOrTx.select().from(restoWhatsappAccounts).where(eq(restoWhatsappAccounts.webhookToken, token)).limit(1))[0]);
}

export async function getWhatsappConnection(db: any, actor: RestoActor, location: RestoLocationRow): Promise<WhatsappConnectionDto> {
    requirePermission(actor, 'location:manage');
    const [row]: WhatsappAccount[] = await db.select().from(restoWhatsappAccounts).where(eq(restoWhatsappAccounts.locationId, location.id)).limit(1);
    if (!row) return { connected: false, displayPhone: null, verifiedName: null, connectedAt: null, webhook: null, lastWebhookAt: null };
    const base = (process.env.API_BASE_URL ?? '').trim().replace(/\/$/, '');
    return {
        connected: true, displayPhone: row.displayPhone, verifiedName: row.verifiedName, connectedAt: row.connectedAt.toISOString(),
        webhook: { url: base ? `${base}/api/resto/v1/public/whatsapp/${row.webhookToken}` : null, verifyToken: row.webhookToken },
        lastWebhookAt: row.lastWebhookAt?.toISOString() ?? null,
    };
}

/** Comprueba el número, la llave y la clave secreta con Meta antes de guardar. */
export async function connectWhatsapp(db: any, gateway: WhatsappGateway, actor: RestoActor, location: RestoLocationRow, input: ConnectWhatsappInput): Promise<void> {
    requirePermission(actor, 'location:manage');
    const [taken] = await db.select({ id: restoWhatsappAccounts.locationId }).from(restoWhatsappAccounts)
        .where(and(eq(restoWhatsappAccounts.phoneNumberId, input.phoneNumberId), ne(restoWhatsappAccounts.locationId, location.id))).limit(1);
    if (taken) throw new DomainError('conflict', 'Ese número ya está conectado a otro local.', { fieldErrors: { phoneNumberId: 'Usa un número distinto para cada local.' } });
    let phone: Awaited<ReturnType<WhatsappGateway['getPhone']>>;
    try {
        phone = await gateway.getPhone(input);
        await gateway.subscribe(input, input.wabaId);
    } catch (error) {
        if (error instanceof WhatsappError && error.definitive) {
            const field = /appsecret_proof/i.test(error.message) ? 'appSecret' : error.status === 401 || error.code === 190 ? 'accessToken' : null;
            const message = field === 'appSecret' ? 'La clave secreta no corresponde a la app del token.' : field === 'accessToken' ? 'Meta no reconoce este token o ya venció.' : 'Meta no encontró ese número o el token no tiene permiso sobre él.';
            throw new DomainError('validation', message, field ? { fieldErrors: { [field]: message } } : undefined);
        }
        throw new DomainError('conflict', 'Meta no respondió. Inténtalo de nuevo en unos minutos.', { reason: 'provider_unavailable' });
    }
    const values = {
        accountId: actor.businessId, phoneNumberId: input.phoneNumberId, wabaId: input.wabaId, displayPhone: phone.displayPhone, verifiedName: phone.verifiedName,
        accessToken: sealSecret(input.accessToken), appSecret: sealSecret(input.appSecret), connectedByUserId: actor.userId, connectedAt: new Date(), lastWebhookAt: null,
    };
    await db.insert(restoWhatsappAccounts).values({ locationId: location.id, webhookToken: newPublicToken(), ...values })
        .onConflictDoUpdate({ target: restoWhatsappAccounts.locationId, set: values });
}

export async function disconnectWhatsapp(db: any, actor: RestoActor, location: RestoLocationRow): Promise<void> {
    requirePermission(actor, 'location:manage');
    await db.delete(restoWhatsappAccounts).where(eq(restoWhatsappAccounts.locationId, location.id));
}
