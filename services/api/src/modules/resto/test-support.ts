/**
 * Entorno de pruebas de integración de SimpleResto contra PostgreSQL real:
 * crea un esquema temporal con las tablas Core mínimas (users, accounts,
 * account_users), aplica las migraciones pedidas y lo elimina al cerrar.
 */
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { drizzle } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import * as schema from '../../db/schema.js';
import type { LoadRestoSubscription } from './billing/service.js';
import { createRestoRouter } from './router.js';
import type { RestoAi } from './ai/runs.js';
import type { UberDirectGateway } from '../uber-direct/service.js';
import type { OpenFacturaGateway } from '../openfactura/client.js';
import type { SendReceiptMail } from './fiscal/public.js';
import type { ChannelGateways } from './channels/accounts.js';
import type { WhatsappGateway } from './messaging/whatsapp.js';
import type { MercadoPagoGateway } from './settlement/mercadopago.js';

/** Todas las migraciones de SimpleResto, en orden. Las nuevas se agregan solo aquí. */
export const RESTO_MIGRATIONS = [
    '0240_simpleresto_foundation', '0241_simpleresto_catalog', '0242_simpleresto_public_menu', '0243_simpleresto_tables_orders',
    '0244_simpleresto_kitchen', '0245_simpleresto_settlement', '0246_simpleresto_delivery', '0247_simpleresto_sell',
    '0248_simpleresto_guest', '0249_simpleresto_fiscal', '0253_simpleresto_inventory', '0254_simpleresto_customers',
    '0255_simpleresto_messaging', '0256_simpleresto_growth', '0257_simpleresto_point', '0258_simpleresto_channels', '0259_simpleresto_api_keys', '0260_simpleresto_service', '0261_simpleresto_finance', '0262_simpleresto_control', '0263_simpleresto_production', '0264_simpleresto_campaigns',
];

export type RestoTestUser = { userId: string; accountId: string };

export type RestoHarness = {
    client: postgres.Sql;
    db: any;
    app: ReturnType<typeof createRestoRouter>;
    createUser: (accountRole: 'owner' | 'agent', accountId?: string) => Promise<RestoTestUser>;
    request: (method: string, url: string, user: RestoTestUser | null, body?: unknown, headers?: Record<string, string>) => Promise<Response>;
    close: () => Promise<void>;
};

const CORE_TABLES = `
    CREATE TABLE users (id uuid PRIMARY KEY, email varchar(255) NOT NULL, name varchar(255) NOT NULL);
    CREATE TABLE accounts (
        id uuid PRIMARY KEY, name varchar(160) NOT NULL, type varchar(30) NOT NULL DEFAULT 'general',
        owner_user_id uuid NOT NULL REFERENCES users(id), is_personal boolean NOT NULL DEFAULT true,
        business_legal_name varchar(200), business_tax_id varchar(20), billing_address_id uuid,
        created_at timestamp NOT NULL DEFAULT now(), updated_at timestamp NOT NULL DEFAULT now()
    );
    CREATE TABLE account_users (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(), account_id uuid NOT NULL REFERENCES accounts(id),
        user_id uuid NOT NULL REFERENCES users(id), role varchar(20) NOT NULL DEFAULT 'owner',
        is_default boolean NOT NULL DEFAULT false, apps text[], created_at timestamp NOT NULL DEFAULT now(),
        updated_at timestamp NOT NULL DEFAULT now()
    );
    CREATE TABLE user_app_accounts (user_id uuid NOT NULL, app varchar(20) NOT NULL, account_id uuid NOT NULL, updated_at timestamp NOT NULL DEFAULT now(), PRIMARY KEY (user_id, app));
`;

export async function createRestoHarness(databaseUrl: string, migrations: string[], options: { mercadoPago?: MercadoPagoGateway; uberDirect?: UberDirectGateway; openFactura?: OpenFacturaGateway; sendMail?: SendReceiptMail; ai?: RestoAi | null; whatsapp?: WhatsappGateway; channels?: ChannelGateways; loadSubscription?: LoadRestoSubscription } = {}): Promise<RestoHarness> {
    const schemaName = `resto_test_${randomUUID().replace(/-/g, '').slice(0, 12)}`;
    const admin = postgres(databaseUrl, { max: 1, onnotice: () => {} });
    await admin.unsafe(`CREATE SCHEMA "${schemaName}"`);
    const client = postgres(databaseUrl, {
        max: 8,
        onnotice: () => {},
        connection: { search_path: `"${schemaName}"` },
    });

    const close = async () => {
        await client.end({ timeout: 5 });
        // Tabla por tabla: borrar el esquema de una vez, en varias pruebas a la par, agota los bloqueos de Postgres.
        const tables = await admin`SELECT tablename FROM pg_tables WHERE schemaname = ${schemaName}`;
        for (const { tablename } of tables) await admin.unsafe(`DROP TABLE IF EXISTS "${schemaName}"."${tablename}" CASCADE`);
        await admin.unsafe(`DROP SCHEMA IF EXISTS "${schemaName}" CASCADE`);
        await admin.end({ timeout: 5 });
    };

    try {
        await client.unsafe(CORE_TABLES);
        for (const tag of migrations) {
            const sql = readFileSync(path.resolve(__dirname, `../../../drizzle/${tag}.sql`), 'utf8');
            for (const statement of sql.split(/-->\s*statement-breakpoint\s*/i).map((part) => part.trim()).filter(Boolean)) {
                await client.unsafe(statement);
            }
        }
    } catch (error) {
        await close();
        throw error;
    }

    const db = drizzle(client, { schema });
    const app = createRestoRouter({
        db,
        mercadoPago: options.mercadoPago,
        uberDirect: options.uberDirect,
        openFactura: options.openFactura,
        sendMail: options.sendMail,
        ai: options.ai ?? null,
        whatsapp: options.whatsapp,
        channels: options.channels,
        loadSubscription: options.loadSubscription ?? (async () => null),
        authUser: async (c: any) => {
            const id = c.req.header('x-test-user');
            return id ? ({ id, email: `${id}@test.local`, name: 'Prueba' } as any) : null;
        },
    });

    async function createUser(accountRole: 'owner' | 'agent', accountId?: string): Promise<RestoTestUser> {
        const userId = randomUUID();
        await client`INSERT INTO users (id, email, name) VALUES (${userId}, ${`${userId}@test.local`}, 'Prueba')`;
        const resolvedAccountId = accountId ?? randomUUID();
        if (!accountId) {
            await client`INSERT INTO accounts (id, name, owner_user_id, is_personal) VALUES (${resolvedAccountId}, 'Café Prueba', ${userId}, false)`;
        }
        await client`INSERT INTO account_users (account_id, user_id, role, is_default) VALUES (${resolvedAccountId}, ${userId}, ${accountRole}, true)`;
        return { userId, accountId: resolvedAccountId };
    }

    async function request(method: string, url: string, user: RestoTestUser | null, body?: unknown, headers: Record<string, string> = {}) {
        return app.request(url, {
            method,
            headers: {
                'content-type': 'application/json',
                ...(user ? { 'x-test-user': user.userId } : {}),
                ...headers,
            },
            body: body === undefined ? undefined : JSON.stringify(body),
        });
    }

    return { client, db, app, createUser, request, close };
}
