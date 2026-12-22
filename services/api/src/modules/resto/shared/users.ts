import { inArray } from 'drizzle-orm';
import { users } from '../../../db/schema/users.js';

/** Nombres del equipo para mostrar quién hizo cada cosa. */
export async function userNames(dbOrTx: any, ids: Array<string | null>): Promise<Map<string, string>> {
    const unique = [...new Set(ids.filter((id): id is string => Boolean(id)))];
    if (unique.length === 0) return new Map();
    const rows: Array<{ id: string; name: string | null }> = await dbOrTx.select({ id: users.id, name: users.name }).from(users).where(inArray(users.id, unique));
    return new Map(rows.map((row) => [row.id, row.name ?? '']));
}

export const nameOf = (names: Map<string, string>, id: string | null): string | null => (id ? names.get(id) || null : null);
