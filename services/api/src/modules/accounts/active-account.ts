import { AsyncLocalStorage } from 'node:async_hooks';
import { and, eq, exists, inArray, sql, type SQL } from 'drizzle-orm';
import {
    accountUsers,
    accountVerticalSettings,
    agendaProfessionalProfiles,
    restoLocations,
    ticketEvents,
    tiendaProducts,
    tiendaStores,
    userAppAccounts,
} from '../../db/schema.js';

/**
 * Con qué cuenta trabaja cada persona, app por app.
 *
 * En una app se trabaja con la cuenta que la persona eligió ahí; si nunca eligió, con su cuenta
 * personal (`account_users.is_default`). Elegir en una app no cambia nada en las demás.
 */
export const ACCOUNT_APPS = ['agenda', 'autos', 'propiedades', 'resto', 'tickets', 'tiendas'] as const;
export type AccountApp = (typeof ACCOUNT_APPS)[number];

const LOCAL_PORTS: Record<string, AccountApp> = {
    3002: 'autos', 3003: 'propiedades', 3004: 'agenda', 3006: 'tickets', 3007: 'resto', 3009: 'tiendas',
};

const requestApp = new AsyncLocalStorage<AccountApp | null>();

export function runWithAccountApp<T>(app: AccountApp | null, run: () => T): T {
    return requestApp.run(app, run);
}

/** App desde la que llega la petición en curso. */
export function currentAccountApp(): AccountApp | null {
    return requestApp.getStore() ?? null;
}

export function accountAppFromOrigin(origin: string | null | undefined): AccountApp | null {
    if (!origin) return null;
    try {
        const { hostname, port } = new URL(origin);
        const host = hostname.toLowerCase();
        return ACCOUNT_APPS.find((app) => host === `simple${app}.app` || host.endsWith(`.simple${app}.app`))
            ?? (host === 'localhost' || host === '127.0.0.1' ? LOCAL_PORTS[port] ?? null : null);
    } catch {
        return null;
    }
}

/**
 * Condición «esta fila de account_users es la cuenta activa». Sirve en `where` y como columna.
 * Los nombres van escritos completos: la subconsulta usa las mismas columnas que la fila de afuera.
 */
export function isActiveAccount(app: AccountApp | null = currentAccountApp()): SQL<boolean> {
    if (!app) return sql<boolean>`"account_users"."is_default"`;
    return sql<boolean>`"account_users"."account_id" = coalesce(
        (select choice."account_id" from "user_app_accounts" choice
            where choice."user_id" = "account_users"."user_id" and choice."app" = ${app}),
        (select base."account_id" from "account_users" base
            where base."user_id" = "account_users"."user_id" and base."is_default"))`;
}

/** ¿Esta membresía sirve en la app? Sin apps anotadas, sirve en todas (dueños). */
export function membershipWorksInApp(membership: { apps?: string[] | null }, app: AccountApp | null = currentAccountApp()): boolean {
    return !app || !membership.apps || membership.apps.includes(app);
}

/** Elige la cuenta en la app actual. Fuera de una app cambia la cuenta de base. */
export async function setActiveAccount(tx: any, userId: string, accountId: string, app: AccountApp | null = currentAccountApp()): Promise<void> {
    const now = new Date();
    if (app) {
        await tx.insert(userAppAccounts).values({ userId, app, accountId, updatedAt: now })
            .onConflictDoUpdate({ target: [userAppAccounts.userId, userAppAccounts.app], set: { accountId, updatedAt: now } });
        return;
    }
    await tx.update(accountUsers).set({ isDefault: false, updatedAt: now }).where(eq(accountUsers.userId, userId));
    await tx.update(accountUsers).set({ isDefault: true, updatedAt: now })
        .where(and(eq(accountUsers.userId, userId), eq(accountUsers.accountId, accountId)));
}

/** De estas cuentas, cuáles tienen algo en la app. Un perfil o tienda vacíos no cuentan: se crean solos al entrar. */
export async function accountsUsedInApp(db: any, app: AccountApp, accountIds: string[]): Promise<Set<string>> {
    if (!accountIds.length) return new Set();
    const used = async (table: any, extra?: SQL) => (await db.selectDistinct({ id: table.accountId }).from(table)
        .where(and(inArray(table.accountId, accountIds), extra))).map((row: { id: string }) => row.id);
    if (app === 'resto') return new Set(await used(restoLocations));
    if (app === 'tickets') return new Set(await used(ticketEvents));
    if (app === 'tiendas') {
        return new Set(await used(tiendaStores, exists(db.select({ id: tiendaProducts.id }).from(tiendaProducts).where(eq(tiendaProducts.storeId, tiendaStores.id)))));
    }
    return new Set([
        ...await used(accountVerticalSettings, eq(accountVerticalSettings.vertical, app)),
        ...(app === 'agenda' ? await used(agendaProfessionalProfiles) : []),
    ]);
}

/** Apps donde lo elegido en «Mi negocio» (particular, profesional o empresa) ya dice con qué cuenta propia se trabaja. */
const APPS_WITH_ACTIVITY: readonly AccountApp[] = ['agenda', 'autos', 'propiedades'];

type ChoosableMembership = { accountId: string; role: string; apps?: string[] | null; isPersonal: boolean };

/**
 * Cuentas entre las que la persona puede elegir en la app, contando la activa.
 * Donde la actividad decide, las cuentas propias no compiten: solo se ofrecen los equipos de otras
 * personas y, estando en uno, el camino de vuelta.
 */
export function accountsToChooseFrom<T extends ChoosableMembership>(app: AccountApp | null, memberships: T[], activeAccountId: string, usedInApp: Set<string>): T[] {
    if (!app) return memberships;
    const inOthersTeam = memberships.some((item) => item.accountId === activeAccountId && item.role !== 'owner');
    return memberships.filter((item) => {
        if (item.accountId === activeAccountId) return true;
        if (item.role !== 'owner') return membershipWorksInApp(item, app) && (Boolean(item.apps) || usedInApp.has(item.accountId));
        if (APPS_WITH_ACTIVITY.includes(app) && !inOthersTeam) return false;
        return item.isPersonal || usedInApp.has(item.accountId);
    });
}

/** Cuenta activa por persona en memoria, separada por app. */
export class ActiveAccountMap extends Map<string, string> {
    private key(userId: string): string {
        const app = currentAccountApp();
        return app ? `${app}:${userId}` : userId;
    }
    override get(userId: string): string | undefined {
        return super.get(this.key(userId)) ?? super.get(userId);
    }
    override has(userId: string): boolean {
        return this.get(userId) !== undefined;
    }
    override set(userId: string, accountId: string): this {
        return super.set(this.key(userId), accountId);
    }
    /** Cuenta de base: la que vale mientras no se elija otra en una app. */
    setBase(userId: string, accountId: string): void {
        super.set(userId, accountId);
    }
    /** Olvida lo recordado en todas las apps. */
    override delete(userId: string): boolean {
        for (const app of ACCOUNT_APPS) super.delete(`${app}:${userId}`);
        return super.delete(userId);
    }
}
