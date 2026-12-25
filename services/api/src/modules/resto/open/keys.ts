import { createHash, randomBytes } from 'node:crypto';
import { and, asc, eq, isNull, lt, or, sql } from 'drizzle-orm';
import { z } from 'zod';
import { accounts, accountUsers } from '../../../db/schema.js';
import { RESTO_API_SCOPES, restoApiKeys, restoLocations, type RestoApiScope } from '../../../db/schema/resto.js';
import { DomainError } from '../../platform/domain/errors.js';
import { isRestoFeatureEnabled, parseLocationSettings } from '../shared/flags.js';
import { permissionsForRole, restoRoleFromAccountRole } from '../shared/permissions.js';
import { loadLocationForActor, requirePermission, type RestoActor, type RestoLocationRow } from '../tenant/service.js';

export type ApiKeyRow = typeof restoApiKeys.$inferSelect;
export type ApiKeyDto = { id: string; name: string; prefix: string; scopes: RestoApiScope[]; createdAt: string; lastUsedAt: string | null };
export type ApiAccess = { key: ApiKeyRow; actor: RestoActor; location: RestoLocationRow };

const MAX_KEYS = 20;
const TOKEN_RE = /^srk_[A-Za-z0-9_-]{43}$/;
const hashOf = (token: string) => createHash('sha256').update(token).digest('hex');
const toDto = (row: ApiKeyRow): ApiKeyDto => ({ id: row.id, name: row.name, prefix: row.prefix, scopes: row.scopes, createdAt: row.createdAt.toISOString(), lastUsedAt: row.lastUsedAt?.toISOString() ?? null });

export const createApiKeySchema = z.object({
    name: z.string().trim().min(1, 'Ponle un nombre.').max(60, 'Usa hasta 60 caracteres.'),
    scopes: z.array(z.enum(RESTO_API_SCOPES)).transform((values) => RESTO_API_SCOPES.filter((scope) => scope === 'read' || values.includes(scope))),
});

const enabled = (location: RestoLocationRow) => isRestoFeatureEnabled(parseLocationSettings(location.settings), 'api');

export async function loadApiLocation(db: any, actor: RestoActor, locationId: string): Promise<RestoLocationRow> {
    requirePermission(actor, 'location:manage');
    const location = await loadLocationForActor(db, actor, locationId);
    if (!enabled(location)) throw new DomainError('feature_disabled', 'Las integraciones aún no están disponibles para este local.');
    return location;
}

const activeOf = (locationId: string) => and(eq(restoApiKeys.locationId, locationId), isNull(restoApiKeys.revokedAt));

export async function listApiKeys(db: any, location: RestoLocationRow): Promise<ApiKeyDto[]> {
    const rows: ApiKeyRow[] = await db.select().from(restoApiKeys).where(activeOf(location.id)).orderBy(asc(restoApiKeys.createdAt));
    return rows.map(toDto);
}

/** La llave completa se entrega una sola vez. */
export async function createApiKey(db: any, actor: RestoActor, location: RestoLocationRow, input: z.infer<typeof createApiKeySchema>): Promise<ApiKeyDto & { token: string }> {
    if ((await listApiKeys(db, location)).length >= MAX_KEYS) throw new DomainError('conflict', `Puedes tener hasta ${MAX_KEYS} llaves. Quita una que no uses.`);
    const token = `srk_${randomBytes(32).toString('base64url')}`;
    const [row]: ApiKeyRow[] = await db.insert(restoApiKeys).values({
        accountId: location.accountId, locationId: location.id, name: input.name, prefix: token.slice(0, 10), keyHash: hashOf(token), scopes: input.scopes, createdByUserId: actor.userId,
    }).returning();
    return { ...toDto(row), token };
}

export async function revokeApiKey(db: any, location: RestoLocationRow, id: string): Promise<void> {
    const rows = await db.update(restoApiKeys).set({ revokedAt: new Date() }).where(and(eq(restoApiKeys.id, id), activeOf(location.id))).returning({ id: restoApiKeys.id });
    if (rows.length === 0) throw new DomainError('not_found', 'No encontramos esa llave.');
}

/** Una llave vale mientras quien la creó siga administrando el negocio. */
export async function authenticateApiKey(db: any, authorization: string | undefined): Promise<ApiAccess> {
    const denied = () => new DomainError('unauthenticated', 'La llave no es válida o fue anulada.');
    const token = /^Bearer\s+(\S+)$/i.exec(authorization ?? '')?.[1];
    if (!token || !TOKEN_RE.test(token)) throw denied();
    const [row] = await db.select({ key: restoApiKeys, location: restoLocations, role: accountUsers.role, business: accounts.name, isPersonal: accounts.isPersonal }).from(restoApiKeys)
        .innerJoin(restoLocations, eq(restoLocations.id, restoApiKeys.locationId))
        .innerJoin(accounts, eq(accounts.id, restoApiKeys.accountId))
        .innerJoin(accountUsers, and(eq(accountUsers.accountId, restoApiKeys.accountId), eq(accountUsers.userId, restoApiKeys.createdByUserId)))
        .where(and(eq(restoApiKeys.keyHash, hashOf(token)), isNull(restoApiKeys.revokedAt), eq(restoLocations.status, 'active'))).limit(1);
    const role = restoRoleFromAccountRole(row?.role);
    if (!row || role !== 'owner' || !enabled(row.location)) throw denied();
    // Basta saber si se usa; no se escribe en cada llamada.
    await db.update(restoApiKeys).set({ lastUsedAt: new Date() }).where(and(eq(restoApiKeys.id, row.key.id), or(isNull(restoApiKeys.lastUsedAt), lt(restoApiKeys.lastUsedAt, sql`now() - interval '1 minute'`))));
    return {
        key: row.key,
        location: row.location,
        actor: { userId: row.key.createdByUserId, businessId: row.key.accountId, businessName: row.business, isPersonalBusiness: Boolean(row.isPersonal), accountRole: row.role, role, permissions: permissionsForRole(role) },
    };
}
