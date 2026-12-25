import { eq } from 'drizzle-orm';
import { restoFiscalAccounts, type RestoFiscalIssuer, type RestoPaymentMethod } from '../../../db/schema/resto.js';
import { OpenFacturaError, type OpenFacturaGateway } from '../../openfactura/client.js';
import { DomainError } from '../../platform/domain/errors.js';
import { openSecret, sealSecret } from '../shared/secrets.js';
import { requirePermission, type RestoActor, type RestoLocationRow } from '../tenant/service.js';
import { CREDIT_NOTE, EXEMPT_RECEIPT, RECEIPT } from './dte.js';
import type { ConnectFiscalInput } from './schemas.js';

export type FiscalAccount = typeof restoFiscalAccounts.$inferSelect;

export type FiscalConnectionDto = {
    /** Solo Chile, en pesos. */
    supported: boolean;
    connected: boolean;
    testMode: boolean;
    issuer: Pick<RestoFiscalIssuer, 'rut' | 'legalName' | 'activity' | 'address' | 'commune'> | null;
    autoMethods: RestoPaymentMethod[];
    connectedAt: string | null;
};

/** La máquina de tarjetas suele entregar su propio comprobante válido como boleta: emitir otra duplicaría la venta. */
const DEFAULT_AUTO_METHODS: RestoPaymentMethod[] = ['cash', 'mercadopago', 'other'];

export const fiscalSupported = (location: Pick<RestoLocationRow, 'countryCode' | 'currency'>): boolean => location.countryCode === 'CL' && location.currency === 'CLP';

export async function getFiscalAccount(dbOrTx: any, accountId: string): Promise<FiscalAccount | null> {
    const [row]: FiscalAccount[] = await dbOrTx.select().from(restoFiscalAccounts).where(eq(restoFiscalAccounts.accountId, accountId)).limit(1);
    return row ? { ...row, apiKey: openSecret(row.apiKey) } : null;
}

export async function getFiscalConnection(db: any, location: RestoLocationRow): Promise<FiscalConnectionDto> {
    const account = await getFiscalAccount(db, location.accountId);
    const issuer = account?.issuer;
    return {
        supported: fiscalSupported(location),
        connected: Boolean(account),
        testMode: account?.testMode ?? false,
        issuer: issuer ? { rut: issuer.rut, legalName: issuer.legalName, activity: issuer.activity, address: issuer.address, commune: issuer.commune } : null,
        autoMethods: account?.autoMethods ?? [],
        connectedAt: account?.connectedAt.toISOString() ?? null,
    };
}

/** Comprueba la llave leyendo los datos del emisor antes de guardarla. */
export async function connectFiscal(db: any, gateway: OpenFacturaGateway, actor: RestoActor, location: RestoLocationRow, input: ConnectFiscalInput): Promise<void> {
    requirePermission(actor, 'location:manage');
    if (!fiscalSupported(location)) throw new DomainError('precondition_failed', 'La boleta electrónica está disponible solo para locales en Chile.');
    let issuer: RestoFiscalIssuer;
    let folios: Map<number, number>;
    try {
        issuer = await gateway.getOrganization(input);
        folios = await gateway.getFolios(input);
    } catch (error) {
        if (error instanceof OpenFacturaError && (error.status === 401 || error.status === 403)) {
            const message = input.testMode ? 'OpenFactura no reconoce esta llave en el ambiente de prueba.' : 'OpenFactura no reconoce esta llave.';
            throw new DomainError('validation', message, { fieldErrors: { apiKey: message } });
        }
        console.error('[resto] no se pudo leer la empresa en OpenFactura', error);
        throw new DomainError('conflict', 'OpenFactura no respondió. Inténtalo de nuevo en unos minutos.', { reason: 'provider_unavailable' });
    }
    if (!issuer.activity || !issuer.address || !issuer.commune) {
        throw new DomainError('precondition_failed', 'Completa el giro, la dirección y la comuna de tu empresa en OpenFactura y vuelve a conectar.');
    }
    if (![RECEIPT, EXEMPT_RECEIPT].some((type) => (folios.get(type) ?? 0) > 0) || !folios.has(CREDIT_NOTE)) {
        throw new DomainError('precondition_failed', 'Tu empresa aún no está autorizada para boletas y notas de crédito electrónicas en OpenFactura.');
    }
    const now = new Date();
    const previous = await getFiscalAccount(db, actor.businessId);
    const values = {
        testMode: input.testMode,
        apiKey: sealSecret(input.apiKey),
        issuer,
        autoMethods: previous?.autoMethods ?? DEFAULT_AUTO_METHODS,
        connectedByUserId: actor.userId,
        connectedAt: now,
        updatedAt: now,
    };
    await db.insert(restoFiscalAccounts).values({ accountId: actor.businessId, ...values })
        .onConflictDoUpdate({ target: restoFiscalAccounts.accountId, set: values });
}

export async function updateFiscalSettings(db: any, actor: RestoActor, autoMethods: RestoPaymentMethod[]): Promise<void> {
    requirePermission(actor, 'location:manage');
    const updated = await db.update(restoFiscalAccounts).set({ autoMethods, updatedAt: new Date() })
        .where(eq(restoFiscalAccounts.accountId, actor.businessId)).returning({ id: restoFiscalAccounts.accountId });
    if (updated.length === 0) throw new DomainError('precondition_failed', 'Conecta tu cuenta de OpenFactura primero.');
}

export async function disconnectFiscal(db: any, actor: RestoActor): Promise<void> {
    requirePermission(actor, 'location:manage');
    await db.delete(restoFiscalAccounts).where(eq(restoFiscalAccounts.accountId, actor.businessId));
}
