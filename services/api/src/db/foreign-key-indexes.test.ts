import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { is } from 'drizzle-orm';
import { getTableConfig, PgTable } from 'drizzle-orm/pg-core';
import { describe, expect, it } from 'vitest';
import { POST_JOURNAL_TAGS } from './apply-post-journal-migrations.js';
import * as schema from './schema.js';

const migrationsFolder = path.resolve(__dirname, '../../drizzle');
const migrations = POST_JOURNAL_TAGS
    .map((tag) => path.join(migrationsFolder, `${tag}.sql`))
    .filter((file) => existsSync(file))
    .map((file) => readFileSync(file, 'utf8'))
    .join('\n');

const tables = (Object.values(schema) as unknown[]).filter((value): value is PgTable => is(value, PgTable)).map(getTableConfig);
const columnName = (column: unknown) => (column as { name?: string }).name;

// No declarar aquí relaciones nuevas: agrégales su índice en el esquema y en una migración.
const KNOWN = new Set([
    // Su índice existe en la base (migraciones antiguas), pero no está declarado en el esquema.
    'listings.account_id', 'listings.owner_id', 'boost_orders.account_id', 'social_publications.user_id',
    'instagram_publications.account_id', 'address_book.account_id', 'message_threads.account_id',
    'ad_campaigns.account_id', 'meta_ad_credits.campaign_id', 'push_subscriptions.account_id',
    'fans_agency_memberships.agency_team_id',
    // Declaradas en el esquema, pero la base nunca creó la relación.
    'agenda_audit_events.user_id', 'agenda_notification_events.client_id',
]);

describe('índices de las relaciones', () => {
    it('cada relación tiene un índice que empieza por su columna', () => {
        const missing = tables.flatMap((table) => {
            const leading = new Set([
                ...table.indexes.map((index) => columnName(index.config.columns[0])),
                ...table.primaryKeys.map((key) => key.columns[0]?.name),
                ...table.uniqueConstraints.map((unique) => unique.columns[0]?.name),
                ...table.columns.filter((column) => column.primary || column.isUnique).map((column) => column.name),
            ]);
            return table.foreignKeys
                .map((key) => key.reference().columns[0]!.name)
                .filter((name) => !leading.has(name))
                .map((name) => `${table.name}.${name}`)
                .filter((name) => !KNOWN.has(name));
        });
        expect(missing).toEqual([]);
    });

    it('los índices de relaciones declarados también están en una migración', () => {
        const names = tables.flatMap((table) => table.indexes.map((index) => index.config.name ?? '')).filter((name) => name.endsWith('_fk_idx'));
        expect(names.length).toBeGreaterThan(200);
        expect(names.filter((name) => !migrations.includes(`"${name}"`))).toEqual([]);
    });
});
