import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { and, eq } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import * as schema from '../../db/schema.js';
import {
    accountAppFromOrigin, accountsToChooseFrom, ActiveAccountMap, currentAccountApp, isActiveAccount, membershipWorksInApp, runWithAccountApp, setActiveAccount,
    type AccountApp,
} from './active-account.js';

describe('cuenta activa por app', () => {
    it('reconoce la app por su dirección, sin confiar en imitaciones', () => {
        expect(accountAppFromOrigin('https://simpleautos.app')).toBe('autos');
        expect(accountAppFromOrigin('https://www.simpletiendas.app/panel')).toBe('tiendas');
        expect(accountAppFromOrigin('http://localhost:3004')).toBe('agenda');
        expect(accountAppFromOrigin('https://simpleautos.app.otro.com')).toBeNull();
        expect(accountAppFromOrigin('https://admin.simpleplataforma.app')).toBeNull();
        expect(accountAppFromOrigin(undefined)).toBeNull();
    });

    it('la memoria separa las apps y vuelve a la cuenta de base', () => {
        const map = new ActiveAccountMap();
        map.setBase('u', 'personal');
        runWithAccountApp('autos', () => map.set('u', 'negocio'));
        expect(runWithAccountApp('autos', () => map.get('u'))).toBe('negocio');
        expect(runWithAccountApp('tiendas', () => map.get('u'))).toBe('personal');
        map.delete('u');
        expect(runWithAccountApp('autos', () => map.get('u'))).toBeUndefined();
    });

    it('la app se mantiene durante toda la petición', async () => {
        await runWithAccountApp('agenda', async () => {
            await new Promise((resolve) => setTimeout(resolve, 1));
            expect(currentAccountApp()).toBe('agenda');
        });
        expect(currentAccountApp()).toBeNull();
    });

    it('una membresía solo sirve en sus apps', () => {
        expect(membershipWorksInApp({ apps: null }, 'tiendas')).toBe(true);
        expect(membershipWorksInApp({ apps: ['tickets'] }, 'tickets')).toBe(true);
        expect(membershipWorksInApp({ apps: ['tickets'] }, 'tiendas')).toBe(false);
    });
});

describe('entre qué cuentas se puede elegir', () => {
    const mine = { accountId: 'personal', role: 'owner', isPersonal: true };
    const business = { accountId: 'negocio', role: 'owner', isPersonal: false };
    const team = { accountId: 'equipo', role: 'agent', apps: ['autos'], isPersonal: false };
    const pick = (app: AccountApp, all: Array<typeof mine & { apps?: string[] }>, active: string, used: string[] = ['negocio', 'equipo']) =>
        accountsToChooseFrom(app, all, active, new Set(used)).map((item) => item.accountId);

    it('un particular con un negocio propio no tiene nada que elegir en Autos', () => {
        expect(pick('autos', [mine, business], 'personal')).toEqual(['personal']);
        expect(pick('propiedades', [mine, business], 'negocio')).toEqual(['negocio']);
        expect(pick('agenda', [mine, business], 'personal')).toEqual(['personal']);
    });

    it('quien trabaja en el equipo de otra persona puede entrar y volver', () => {
        expect(pick('autos', [mine, team], 'personal', [])).toEqual(['personal', 'equipo']);
        expect(pick('autos', [mine, team], 'equipo')).toEqual(['personal', 'equipo']);
        expect(pick('propiedades', [mine, team], 'personal')).toEqual(['personal']);
    });

    it('en Tiendas solo aparece un negocio propio que tiene productos', () => {
        expect(pick('tiendas', [mine, business], 'personal', [])).toEqual(['personal']);
        expect(pick('tiendas', [mine, business], 'personal')).toEqual(['personal', 'negocio']);
    });
});

const databaseUrl = process.env.SIMPLE_TEST_DATABASE_URL;

describe.skipIf(!databaseUrl)('cuentas por app (Postgres)', () => {
    const schemaName = `accounts_test_${randomUUID().slice(0, 8)}`;
    const [person, scanner, center] = [randomUUID(), randomUUID(), randomUUID()];
    const [personal, business, scannerOwn, centerOwn, centerBusiness] = Array.from({ length: 5 }, () => randomUUID());
    let admin: postgres.Sql;
    let client: postgres.Sql;
    let db: any;
    const migrate = async (name = '0278_accounts_per_app') => {
        const text = readFileSync(path.resolve(__dirname, `../../../drizzle/${name}.sql`), 'utf8');
        for (const statement of text.split(/-->\s*statement-breakpoint/)) await client.unsafe(statement);
    };
    const active = async (userId: string, app: AccountApp | null) => (await db.select({ id: schema.accountUsers.accountId })
        .from(schema.accountUsers).where(and(eq(schema.accountUsers.userId, userId), isActiveAccount(app))))
        .map((row: { id: string }) => row.id);

    beforeAll(async () => {
        admin = postgres(databaseUrl as string, { max: 1, onnotice: () => {} });
        await admin.unsafe(`CREATE SCHEMA "${schemaName}"`);
        client = postgres(databaseUrl as string, { max: 2, onnotice: () => {}, connection: { search_path: `"${schemaName}"` } });
        db = drizzle(client, { schema });
        await client.unsafe(`
            CREATE TABLE users (id uuid PRIMARY KEY, email text);
            CREATE TABLE accounts (id uuid PRIMARY KEY, name text, is_personal boolean, owner_user_id uuid);
            CREATE TABLE account_users (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), account_id uuid, user_id uuid, role text, is_default boolean DEFAULT false, updated_at timestamp);
            CREATE UNIQUE INDEX ON account_users (account_id, user_id);
            CREATE UNIQUE INDEX ON account_users (user_id) WHERE is_default;
            CREATE TABLE account_invitations (account_id uuid, email text, vertical varchar(20), accepted_at timestamp);
            CREATE TABLE ticket_staff_assignments (account_id uuid, user_id uuid);
            CREATE TABLE account_vertical_settings (account_id uuid, vertical varchar(20), account_kind text, onboarding_completed_at timestamp);
            CREATE TABLE listings (account_id uuid, vertical varchar(20));
            CREATE TABLE resto_locations (account_id uuid);
            CREATE TABLE ticket_organizers (account_id uuid);
            CREATE TABLE tienda_stores (id uuid, account_id uuid);
            CREATE TABLE tienda_products (store_id uuid);
            CREATE TABLE subscriptions (account_id uuid, vertical varchar(20), status text);
        `);
        await client`INSERT INTO users VALUES (${person}, 'a@test.local'), (${scanner}, 'b@test.local'), (${center}, 'c@test.local')`;
        await client`INSERT INTO accounts VALUES (${personal}, 'P', true, ${person}), (${business}, 'N', false, ${person}), (${scannerOwn}, 'S', true, ${scanner}), (${centerOwn}, 'C', true, ${center}), (${centerBusiness}, 'Centro', false, ${center})`;
        await client`INSERT INTO account_users (account_id, user_id, role, is_default) VALUES
            (${personal}, ${person}, 'owner', false), (${business}, ${person}, 'owner', true),
            (${scannerOwn}, ${scanner}, 'owner', true), (${business}, ${scanner}, 'agent', false),
            (${centerOwn}, ${center}, 'owner', false), (${centerBusiness}, ${center}, 'owner', true)`;
        await client`INSERT INTO account_vertical_settings VALUES (${business}, 'propiedades', 'company', now()), (${personal}, 'autos', 'individual', now()), (${business}, 'agenda', 'company', now()), (${centerBusiness}, 'agenda', 'company', now())`;
        await client`INSERT INTO subscriptions VALUES (${centerBusiness}, 'agenda', 'active')`;
        await client`INSERT INTO ticket_staff_assignments VALUES (${business}, ${scanner})`;
        await migrate();
    }, 60_000);

    afterAll(async () => {
        await client?.end({ timeout: 5 });
        await admin?.unsafe(`DROP SCHEMA IF EXISTS "${schemaName}" CASCADE`);
        await admin?.end({ timeout: 5 });
    });

    it('al pasar, el negocio queda solo en la app donde se usa', async () => {
        expect(await active(person, 'propiedades')).toEqual([business]);
        for (const app of ['autos', 'agenda', 'tiendas', 'resto', null] as const) expect(await active(person, app)).toEqual([personal]);
    });

    it('quien quedó parado en un negocio que no usa en la app vuelve a su cuenta', async () => {
        await setActiveAccount(db, person, business, 'autos');
        await setActiveAccount(db, person, business, 'agenda');
        await migrate('0279_personal_account_when_business_unused');
        expect(await active(person, 'autos')).toEqual([personal]);
        expect(await active(person, 'agenda')).toEqual([personal]);
        expect(await active(person, 'propiedades')).toEqual([business]);
        expect(await active(center, 'agenda')).toEqual([centerBusiness]);
    });

    it('un centro con plan sigue en su centro dentro de Agenda', async () => {
        expect(await active(center, 'agenda')).toEqual([centerBusiness]);
        expect(await active(center, 'autos')).toEqual([centerOwn]);
    });

    it('quien ayuda en la puerta queda solo en Tickets', async () => {
        const [row] = await client`SELECT apps FROM account_users WHERE account_id = ${business} AND user_id = ${scanner}`;
        expect(row.apps).toEqual(['tickets']);
    });

    it('repetir la migración no cambia lo elegido', async () => {
        await setActiveAccount(db, person, personal, 'propiedades');
        await migrate();
        expect(await active(person, 'propiedades')).toEqual([personal]);
    });

    it('elegir en una app no mueve las demás, y salir del negocio vuelve a la personal', async () => {
        await setActiveAccount(db, scanner, business, 'tickets');
        expect(await active(scanner, 'tickets')).toEqual([business]);
        expect(await active(scanner, 'autos')).toEqual([scannerOwn]);
        await client`DELETE FROM account_users WHERE account_id = ${business} AND user_id = ${scanner}`;
        expect(await active(scanner, 'tickets')).toEqual([scannerOwn]);
    });
});
