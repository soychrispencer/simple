import { and, eq } from 'drizzle-orm';
import { restoUberDirectAccounts } from '../../../db/schema/resto.js';
import { UberDirectError, type UberDirectAuth, type UberDirectGateway } from '../../uber-direct/service.js';
import { openOptional, openSecret, sealOptional, sealSecret } from '../shared/secrets.js';
import type { ConnectUberDirectInput } from './schemas.js';

/** Cuenta de Uber Direct del negocio. Las credenciales no deben salir de la API en ningún DTO. */
export type UberDirectAccount = typeof restoUberDirectAccounts.$inferSelect;

export async function getUberDirectAccount(dbOrTx: any, accountId: string): Promise<UberDirectAccount | null> {
    const [row] = await dbOrTx.select().from(restoUberDirectAccounts).where(eq(restoUberDirectAccounts.accountId, accountId)).limit(1);
    if (!row) return null;
    return {
        ...row,
        clientSecret: openSecret(row.clientSecret),
        webhookSigningKey: openOptional(row.webhookSigningKey),
        accessToken: openOptional(row.accessToken),
    };
}

export async function saveUberDirectAccount(
    db: any,
    accountId: string,
    userId: string,
    input: ConnectUberDirectInput,
    token: { accessToken: string; expiresAt: Date },
): Promise<void> {
    const now = new Date();
    const previous = await getUberDirectAccount(db, accountId);
    const values = {
        customerId: input.customerId,
        clientId: input.clientId,
        clientSecret: sealSecret(input.clientSecret),
        // Al renovar el secreto de la misma cuenta, el webhook sigue siendo el mismo.
        webhookSigningKey: sealOptional(input.webhookSigningKey ?? (previous?.customerId === input.customerId ? previous.webhookSigningKey : null)),
        testMode: input.testMode,
        accessToken: sealSecret(token.accessToken),
        accessTokenExpiresAt: token.expiresAt,
        connectedByUserId: userId,
        connectedAt: now,
        updatedAt: now,
    };
    await db.insert(restoUberDirectAccounts).values({ accountId, ...values })
        .onConflictDoUpdate({ target: restoUberDirectAccounts.accountId, set: values });
}

export async function setUberDirectWebhookKey(db: any, accountId: string, webhookSigningKey: string): Promise<void> {
    await db.update(restoUberDirectAccounts).set({ webhookSigningKey: sealSecret(webhookSigningKey), updatedAt: new Date() }).where(eq(restoUberDirectAccounts.accountId, accountId));
}

export async function deleteUberDirectAccount(db: any, accountId: string): Promise<void> {
    await db.delete(restoUberDirectAccounts).where(eq(restoUberDirectAccounts.accountId, accountId));
}

/** El token dura 30 días y Uber limita cuántos se piden: se guarda y se renueva solo si vence o lo rechazan. */
export async function withUberDirect<T>(
    db: any,
    gateway: UberDirectGateway,
    account: UberDirectAccount,
    run: (auth: UberDirectAuth) => Promise<T>,
): Promise<T> {
    const renew = async () => {
        const token = await gateway.requestToken(account.clientId, account.clientSecret);
        // Solo si la cuenta sigue siendo la misma: pudo reconectarse mientras tanto.
        await db.update(restoUberDirectAccounts)
            .set({ accessToken: sealSecret(token.accessToken), accessTokenExpiresAt: token.expiresAt, updatedAt: new Date() })
            .where(and(eq(restoUberDirectAccounts.accountId, account.accountId), eq(restoUberDirectAccounts.connectedAt, account.connectedAt)));
        return token.accessToken;
    };
    const fresh = account.accessToken && account.accessTokenExpiresAt && account.accessTokenExpiresAt.getTime() > Date.now() + 60_000;
    const accessToken = fresh ? account.accessToken as string : await renew();
    try {
        return await run({ customerId: account.customerId, accessToken });
    } catch (error) {
        if (!fresh || !(error instanceof UberDirectError) || error.status !== 401) throw error;
        return run({ customerId: account.customerId, accessToken: await renew() });
    }
}
