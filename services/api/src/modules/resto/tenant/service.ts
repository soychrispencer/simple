import { randomBytes } from 'node:crypto';
import { and, asc, eq, sql } from 'drizzle-orm';
import { isActiveAccount } from '../../accounts/active-account.js';
import { accountUsers, accounts } from '../../../db/schema.js';
import { restoLocations, restoOffers } from '../../../db/schema/resto.js';
import { DomainError } from '../../platform/domain/errors.js';
import { buildEvent, type CommandContext, type DomainEventEnvelope } from '../../platform/domain/events.js';
import { stableStringify } from '../../platform/domain/idempotency.js';
import { writeOutbox } from '../../platform/domain/outbox.js';
import { normalizePhone } from '../delivery/phone.js';
import {
    parseLocationSettings,
    resolveEnabledFlags,
    type RestoFlag,
    type RestoLocationSettings,
} from '../shared/flags.js';
import {
    permissionsForRole,
    restoRoleFromAccountRole,
    type RestoPermission,
    type RestoRole,
} from '../shared/permissions.js';
import { locationCapabilityChangedV1, locationCreatedV1, locationSettingsUpdatedV1 } from './events.js';
import { RESERVED_RESTO_SLUGS, type CreateLocationInput, type SetCapabilityInput, type UpdateLocationSettingsInput } from './schemas.js';

export const RESTO_VERTICAL = 'resto';

/** Quién actúa: identidad + Business activo (cuenta predeterminada) + rol Resto. */
export type RestoActor = {
    userId: string;
    businessId: string;
    businessName: string;
    isPersonalBusiness: boolean;
    accountRole: string;
    role: RestoRole;
    permissions: readonly RestoPermission[];
    /** Quién autorizó con su clave lo que esta persona no puede hacer sola. */
    approvedBy?: string;
};

/**
 * Resuelve el Business activo desde la membresía predeterminada del Core. En
 * commands se llama dentro de la transacción con `lock` para que un cambio de
 * rol concurrente no se cuele entre la autorización y la escritura.
 */
export async function resolveRestoActor(dbOrTx: any, userId: string, options: { lock?: boolean } = {}): Promise<RestoActor> {
    let query = dbOrTx.select({
        accountId: accountUsers.accountId,
        role: accountUsers.role,
        accountName: accounts.name,
        isPersonal: accounts.isPersonal,
    })
        .from(accountUsers)
        .innerJoin(accounts, eq(accounts.id, accountUsers.accountId))
        .where(and(eq(accountUsers.userId, userId), isActiveAccount('resto')))
        .limit(1);
    if (options.lock) query = query.for('share', { of: accountUsers });
    const [membership] = await query;
    if (!membership) {
        throw new DomainError('forbidden', 'Tu usuario no tiene un espacio de trabajo activo.');
    }
    const role = restoRoleFromAccountRole(membership.role);
    if (!role) throw new DomainError('forbidden', 'Tu rol en este espacio no permite usar SimpleResto.');
    return {
        userId,
        businessId: membership.accountId,
        businessName: membership.accountName,
        isPersonalBusiness: Boolean(membership.isPersonal),
        accountRole: membership.role,
        role,
        permissions: permissionsForRole(role),
    };
}

export function requirePermission(actor: RestoActor, permission: RestoPermission): void {
    if (!actor.permissions.includes(permission)) {
        throw new DomainError('forbidden', 'No tienes permiso para realizar esta acción.', { permission });
    }
}

/** Ajustes que se guardan tal como llegan, ya validados por el esquema. */
const PLAIN_SETTINGS = ['pickup', 'guestPayments', 'tableCalls', 'menuLanguages', 'autoSoldOut', 'aiMonthlyLimit', 'loyalty', 'reservations', 'feedback', 'whatsapp'] as const;

export type RestoLocationRow = typeof restoLocations.$inferSelect;

export type RestoLocationDto = {
    id: string;
    businessId: string;
    name: string;
    slug: string;
    businessType: string;
    countryCode: string;
    currency: string;
    timezone: string;
    addressLine: string | null;
    phone: string | null;
    status: string;
    version: number;
    settings: Pick<RestoLocationSettings, 'capabilities' | 'pricesIncludeTax' | 'taxRateBasisPoints' | 'tipSuggestionPercent' | 'publicMenu' | 'deliveryPickup' | 'openingHours' | (typeof PLAIN_SETTINGS)[number]>;
    flags: Record<RestoFlag, boolean>;
    createdAt: string;
    updatedAt: string;
};

export function toLocationDto(row: RestoLocationRow): RestoLocationDto {
    const settings = parseLocationSettings(row.settings);
    return {
        id: row.id,
        businessId: row.accountId,
        name: row.name,
        slug: row.slug,
        businessType: row.businessType,
        countryCode: row.countryCode,
        currency: row.currency,
        timezone: row.timezone,
        addressLine: row.addressLine,
        phone: row.phone,
        status: row.status,
        version: row.version,
        settings: {
            capabilities: settings.capabilities,
            pricesIncludeTax: settings.pricesIncludeTax,
            taxRateBasisPoints: settings.taxRateBasisPoints,
            tipSuggestionPercent: settings.tipSuggestionPercent,
            publicMenu: settings.publicMenu,
            deliveryPickup: settings.deliveryPickup,
            openingHours: settings.openingHours,
            ...Object.fromEntries(PLAIN_SETTINGS.map((key) => [key, settings[key]])) as Pick<RestoLocationSettings, (typeof PLAIN_SETTINGS)[number]>,
        },
        flags: resolveEnabledFlags(settings),
        createdAt: row.createdAt.toISOString(),
        updatedAt: row.updatedAt.toISOString(),
    };
}

export async function listLocations(db: any, actor: RestoActor): Promise<RestoLocationRow[]> {
    return db.select().from(restoLocations)
        .where(and(eq(restoLocations.accountId, actor.businessId), eq(restoLocations.status, 'active')))
        .orderBy(asc(restoLocations.createdAt));
}

/**
 * Aislamiento multi-tenant: un local de otro Business responde `not_found`
 * (no `forbidden`), para no confirmar que el id existe.
 */
export async function loadLocationForActor(
    dbOrTx: any,
    actor: RestoActor,
    locationId: string,
    options: { forUpdate?: boolean } = {},
): Promise<RestoLocationRow> {
    let query = dbOrTx.select().from(restoLocations)
        .where(and(eq(restoLocations.id, locationId), eq(restoLocations.accountId, actor.businessId)))
        .limit(1);
    if (options.forUpdate) query = query.for('update');
    const [row] = await query;
    if (!row || row.status !== 'active') throw new DomainError('not_found', 'No encontramos ese local.');
    return row;
}

function assertVersion(row: RestoLocationRow, expectedVersion: number): void {
    if (row.version !== expectedVersion) {
        throw new DomainError('version_conflict', 'El local cambió mientras editabas. Revisa los datos actualizados.', {
            location: toLocationDto(row),
        });
    }
}

/** "Café Ñuñoa Centro" → "cafe-nunoa-centro" (máx. 50, deja espacio a un sufijo). */
export function slugifyLocationName(name: string): string {
    const base = name
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, 50)
        .replace(/-+$/g, '');
    return base.length >= 3 ? base : `local-${base || 'resto'}`.replace(/-+$/g, '');
}

async function isSlugTaken(tx: any, slug: string, exceptId?: string): Promise<boolean> {
    const [row] = await tx.select({ id: restoLocations.id }).from(restoLocations)
        .where(exceptId
            ? and(sql`lower(${restoLocations.slug}) = lower(${slug})`, sql`${restoLocations.id} <> ${exceptId}`)
            : sql`lower(${restoLocations.slug}) = lower(${slug})`)
        .limit(1);
    return Boolean(row);
}

/** Slug libre a partir del nombre; si está tomado agrega un sufijo corto aleatorio. */
async function allocateSlug(tx: any, name: string): Promise<string> {
    const base = slugifyLocationName(name);
    if (!RESERVED_RESTO_SLUGS.has(base) && !(await isSlugTaken(tx, base))) return base;
    for (let attempt = 0; attempt < 5; attempt += 1) {
        const candidate = `${base}-${randomBytes(3).toString('hex')}`;
        if (!(await isSlugTaken(tx, candidate))) return candidate;
    }
    throw new DomainError('conflict', 'No pudimos generar la dirección del menú. Intenta con otro nombre.');
}

function slugTakenError(): DomainError {
    return new DomainError('conflict', 'Esa dirección ya la usa otro local.', { fieldErrors: { slug: 'Esa dirección ya está en uso.' } });
}

type CommandOutput<T> = { value: T; events: DomainEventEnvelope[] };

/** Lo que tiene sentido repetir en otro local. La dirección, el teléfono y el menú público son de cada uno. */
function settingsForBranch(source: RestoLocationSettings): RestoLocationSettings {
    return { ...source, publicMenu: false, deliveryPickup: null };
}

/** La carta es del negocio; el precio es de cada local, así que se copia. */
async function copyPrices(tx: any, from: RestoLocationRow, toLocationId: string): Promise<void> {
    await tx.execute(sql`
        INSERT INTO ${restoOffers} (account_id, product_id, location_id, amount_minor, currency)
        SELECT account_id, product_id, ${toLocationId}::uuid, amount_minor, currency FROM ${restoOffers} WHERE location_id = ${from.id}
        ON CONFLICT DO NOTHING`);
}

export async function createLocationCommand(
    tx: any,
    actor: RestoActor,
    context: CommandContext,
    input: CreateLocationInput,
): Promise<CommandOutput<RestoLocationDto>> {
    requirePermission(actor, 'location:manage');

    const [duplicate] = await tx.select({ id: restoLocations.id }).from(restoLocations)
        .where(and(
            eq(restoLocations.accountId, actor.businessId),
            eq(restoLocations.status, 'active'),
            sql`lower(${restoLocations.name}) = lower(${input.name})`,
        ))
        .limit(1);
    if (duplicate) throw new DomainError('conflict', 'Ya tienes un local con ese nombre.');

    const source = input.copyFromLocationId ? await loadLocationForActor(tx, actor, input.copyFromLocationId) : null;
    if (source && source.currency !== input.currency) {
        throw new DomainError('validation', 'Para copiar los precios, ambos locales deben usar la misma moneda.', { fieldErrors: { currency: 'Usa la moneda del local que copias.' } });
    }
    const settings = source ? settingsForBranch(parseLocationSettings(source.settings)) : parseLocationSettings({});
    const slug = await allocateSlug(tx, input.name);
    const [row] = await tx.insert(restoLocations).values({
        accountId: actor.businessId,
        name: input.name,
        slug,
        businessType: input.businessType,
        countryCode: input.countryCode,
        currency: input.currency,
        timezone: input.timezone,
        addressLine: input.addressLine || null,
        phone: input.phone || null,
        settings,
        createdByUserId: actor.userId,
    }).returning();
    if (source) await copyPrices(tx, source, row.id);

    const event = buildEvent(locationCreatedV1, { ...context, locationId: row.id }, {
        aggregateId: row.id,
        payload: {
            name: row.name,
            businessType: row.businessType,
            countryCode: row.countryCode,
            currency: row.currency,
            timezone: row.timezone,
        },
    });
    await writeOutbox(tx, [event]);
    return { value: toLocationDto(row), events: [event] };
}

export async function updateLocationSettingsCommand(
    tx: any,
    actor: RestoActor,
    context: CommandContext,
    locationId: string,
    input: UpdateLocationSettingsInput,
): Promise<CommandOutput<RestoLocationDto>> {
    requirePermission(actor, 'location:manage');
    const row = await loadLocationForActor(tx, actor, locationId, { forUpdate: true });
    assertVersion(row, input.expectedVersion);

    const settings = parseLocationSettings(row.settings);
    const changes: Record<string, { from: unknown; to: unknown }> = {};
    const columnPatch: Partial<RestoLocationRow> = {};
    const track = <K extends keyof RestoLocationRow>(column: K, next: RestoLocationRow[K] | undefined) => {
        if (next === undefined || row[column] === next) return;
        changes[column as string] = { from: row[column], to: next };
        columnPatch[column] = next;
    };
    track('name', input.name);
    track('businessType', input.businessType);
    track('timezone', input.timezone);
    track('addressLine', input.addressLine === undefined ? undefined : input.addressLine || null);
    track('phone', input.phone === undefined ? undefined : input.phone || null);
    track('slug', input.slug);

    const nextSettings = { ...settings };
    if (input.pricesIncludeTax !== undefined && input.pricesIncludeTax !== settings.pricesIncludeTax) {
        changes.pricesIncludeTax = { from: settings.pricesIncludeTax, to: input.pricesIncludeTax };
        nextSettings.pricesIncludeTax = input.pricesIncludeTax;
    }
    if (input.taxRateBasisPoints !== undefined && input.taxRateBasisPoints !== settings.taxRateBasisPoints) {
        changes.taxRateBasisPoints = { from: settings.taxRateBasisPoints, to: input.taxRateBasisPoints };
        nextSettings.taxRateBasisPoints = input.taxRateBasisPoints;
    }
    if (input.tipSuggestionPercent !== undefined && input.tipSuggestionPercent !== settings.tipSuggestionPercent) {
        changes.tipSuggestionPercent = { from: settings.tipSuggestionPercent, to: input.tipSuggestionPercent };
        nextSettings.tipSuggestionPercent = input.tipSuggestionPercent;
    }
    if (input.publicMenu !== undefined && input.publicMenu !== settings.publicMenu) {
        changes.publicMenu = { from: settings.publicMenu, to: input.publicMenu };
        nextSettings.publicMenu = input.publicMenu;
    }
    if (input.deliveryPickup !== undefined) {
        const phone = normalizePhone(input.deliveryPickup.phone, row.countryCode);
        if (!phone) {
            const message = 'Revisa el teléfono de retiro.';
            throw new DomainError('validation', message, { fieldErrors: { 'deliveryPickup.phone': message } });
        }
        const next = { ...input.deliveryPickup, phone };
        if (stableStringify(next) !== stableStringify(settings.deliveryPickup)) {
            changes.deliveryPickup = { from: settings.deliveryPickup, to: next };
            nextSettings.deliveryPickup = next;
        }
    }

    if (input.openingHours !== undefined && stableStringify(input.openingHours) !== stableStringify(settings.openingHours)) {
        changes.openingHours = { from: settings.openingHours, to: input.openingHours };
        nextSettings.openingHours = input.openingHours;
    }

    for (const key of PLAIN_SETTINGS) {
        const next = input[key];
        if (next === undefined || stableStringify(next) === stableStringify(settings[key])) continue;
        changes[key] = { from: settings[key], to: next };
        Object.assign(nextSettings, { [key]: next });
    }

    if (Object.keys(changes).length === 0) return { value: toLocationDto(row), events: [] };

    if (columnPatch.name) {
        const [duplicate] = await tx.select({ id: restoLocations.id }).from(restoLocations)
            .where(and(
                eq(restoLocations.accountId, actor.businessId),
                eq(restoLocations.status, 'active'),
                sql`lower(${restoLocations.name}) = lower(${columnPatch.name})`,
                sql`${restoLocations.id} <> ${row.id}`,
            ))
            .limit(1);
        if (duplicate) throw new DomainError('conflict', 'Ya tienes un local con ese nombre.');
    }

    if (columnPatch.slug && await isSlugTaken(tx, columnPatch.slug, row.id)) throw slugTakenError();

    const nextVersion = row.version + 1;
    const [updated] = await tx.update(restoLocations)
        .set({ ...columnPatch, settings: nextSettings, version: nextVersion, updatedAt: new Date() })
        .where(and(eq(restoLocations.id, row.id), eq(restoLocations.version, row.version)))
        .returning();
    if (!updated) throw new DomainError('version_conflict', 'El local cambió mientras editabas.');

    const event = buildEvent(locationSettingsUpdatedV1, { ...context, locationId: row.id }, {
        aggregateId: row.id,
        payload: { changes, version: nextVersion },
    });
    await writeOutbox(tx, [event]);
    return { value: toLocationDto(updated), events: [event] };
}

export async function setLocationCapabilityCommand(
    tx: any,
    actor: RestoActor,
    context: CommandContext,
    locationId: string,
    input: SetCapabilityInput,
): Promise<CommandOutput<RestoLocationDto>> {
    requirePermission(actor, 'location:manage');
    const row = await loadLocationForActor(tx, actor, locationId, { forUpdate: true });
    assertVersion(row, input.expectedVersion);

    const settings = parseLocationSettings(row.settings);
    if (settings.capabilities[input.capability] === input.enabled) return { value: toLocationDto(row), events: [] };

    const nextSettings: RestoLocationSettings = {
        ...settings,
        capabilities: { ...settings.capabilities, [input.capability]: input.enabled },
    };
    const nextVersion = row.version + 1;
    const [updated] = await tx.update(restoLocations)
        .set({ settings: nextSettings, version: nextVersion, updatedAt: new Date() })
        .where(and(eq(restoLocations.id, row.id), eq(restoLocations.version, row.version)))
        .returning();
    if (!updated) throw new DomainError('version_conflict', 'El local cambió mientras editabas.');

    const event = buildEvent(locationCapabilityChangedV1, { ...context, locationId: row.id }, {
        aggregateId: row.id,
        payload: { capability: input.capability, enabled: input.enabled, version: nextVersion },
    });
    await writeOutbox(tx, [event]);
    return { value: toLocationDto(updated), events: [event] };
}
