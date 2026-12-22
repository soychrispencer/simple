import { and, eq } from 'drizzle-orm';
import { restoLocations, restoMercadopagoAccounts } from '../../../db/schema/resto.js';
import { openOptional, openSecret, sealOptional, sealSecret } from '../shared/secrets.js';
import type { MercadoPagoOperatorTokens } from '../../mercadopago/operator-oauth.js';

/**
 * Cuenta de Mercado Pago del negocio. La conexión (OAuth) es la del Core; aquí
 * solo se guarda. Las credenciales no deben salir de la API en ningún DTO.
 */
export type RestoMercadoPagoAccount = typeof restoMercadopagoAccounts.$inferSelect;

export async function getRestoMercadoPagoAccount(dbOrTx: any, accountId: string): Promise<RestoMercadoPagoAccount | null> {
    const [row] = await dbOrTx.select().from(restoMercadopagoAccounts)
        .where(eq(restoMercadopagoAccounts.accountId, accountId))
        .limit(1);
    return row ? { ...row, mpAccessToken: openSecret(row.mpAccessToken), mpRefreshToken: openOptional(row.mpRefreshToken) } : null;
}

export async function saveRestoMercadoPagoAccount(
    dbOrTx: any,
    accountId: string,
    userId: string,
    tokens: MercadoPagoOperatorTokens,
): Promise<void> {
    const now = new Date();
    const values = {
        mpAccessToken: sealSecret(tokens.accessToken),
        mpPublicKey: tokens.publicKey,
        mpUserId: tokens.userId,
        mpRefreshToken: sealOptional(tokens.refreshToken),
        connectedByUserId: userId,
        connectedAt: now,
        updatedAt: now,
    };
    await dbOrTx.insert(restoMercadopagoAccounts)
        .values({ accountId, ...values })
        .onConflictDoUpdate({ target: restoMercadopagoAccounts.accountId, set: values });
}

/** Renovación del token: no cambia quién conectó la cuenta ni cuándo. */
export async function updateRestoMercadoPagoTokens(
    dbOrTx: any,
    account: RestoMercadoPagoAccount,
    tokens: MercadoPagoOperatorTokens,
): Promise<void> {
    await dbOrTx.update(restoMercadopagoAccounts).set({
        mpAccessToken: sealSecret(tokens.accessToken),
        mpRefreshToken: sealOptional(tokens.refreshToken ?? account.mpRefreshToken),
        mpPublicKey: tokens.publicKey ?? account.mpPublicKey,
        updatedAt: new Date(),
    }).where(eq(restoMercadopagoAccounts.accountId, account.accountId));
}

export async function deleteRestoMercadoPagoAccount(dbOrTx: any, accountId: string): Promise<void> {
    await dbOrTx.delete(restoMercadopagoAccounts).where(eq(restoMercadopagoAccounts.accountId, accountId));
}

export async function restoAccountHasLocation(dbOrTx: any, accountId: string): Promise<boolean> {
    const [row] = await dbOrTx.select({ id: restoLocations.id }).from(restoLocations)
        .where(and(eq(restoLocations.accountId, accountId), eq(restoLocations.status, 'active')))
        .limit(1);
    return Boolean(row);
}
