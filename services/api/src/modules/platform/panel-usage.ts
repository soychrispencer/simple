import { and, desc, eq, gte, sql } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../../db/index.js';
import { panelUsageDaily, users } from '../../db/schema.js';

export const PANEL_USAGE_VERTICALS = ['agenda', 'autos', 'propiedades', 'serenatas', 'tickets', 'tiendas'] as const;

export const panelUsageVisitSchema = z.object({
    vertical: z.enum(PANEL_USAGE_VERTICALS),
    // Ruta ya normalizada por el panel (sin ids): /panel/clientes/:id
    section: z.string().trim().max(120).regex(/^\/panel(\/(?::id|[a-z0-9-]{1,40})){0,5}$/),
}).strict();

/** Día calendario en Chile, para que «hoy» cuadre con el uso real. */
export function panelUsageDay(now = new Date()): string {
    return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Santiago', year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
}

export async function recordPanelVisit(userId: string, visit: z.infer<typeof panelUsageVisitSchema>, now = new Date()) {
    await db.insert(panelUsageDaily)
        .values({ day: panelUsageDay(now), vertical: visit.vertical, section: visit.section, userId, views: 1, lastSeenAt: now })
        .onConflictDoUpdate({
            target: [panelUsageDaily.day, panelUsageDaily.vertical, panelUsageDaily.section, panelUsageDaily.userId],
            set: { views: sql`${panelUsageDaily.views} + 1`, lastSeenAt: now },
        });
}

export async function isPlatformAdmin(userId: string): Promise<boolean> {
    const [row] = await db.select({ role: users.role }).from(users).where(eq(users.id, userId)).limit(1);
    return row?.role === 'admin' || row?.role === 'superadmin';
}

/** Resumen para el equipo Simple: qué secciones se usan y por cuántas personas. */
export async function summarizePanelUsage(vertical: (typeof PANEL_USAGE_VERTICALS)[number], days: number) {
    const since = panelUsageDay(new Date(Date.now() - (days - 1) * 86_400_000));
    const where = and(eq(panelUsageDaily.vertical, vertical), gte(panelUsageDaily.day, since));
    const sections = await db
        .select({
            section: panelUsageDaily.section,
            views: sql<number>`sum(${panelUsageDaily.views})::int`,
            users: sql<number>`count(distinct ${panelUsageDaily.userId})::int`,
        })
        .from(panelUsageDaily)
        .where(where)
        .groupBy(panelUsageDaily.section)
        .orderBy(desc(sql`count(distinct ${panelUsageDaily.userId})`), desc(sql`sum(${panelUsageDaily.views})`));
    const [totals] = await db
        .select({
            users: sql<number>`count(distinct ${panelUsageDaily.userId})::int`,
            views: sql<number>`coalesce(sum(${panelUsageDaily.views}), 0)::int`,
        })
        .from(panelUsageDaily)
        .where(where);
    const daily = await db
        .select({
            day: panelUsageDaily.day,
            users: sql<number>`count(distinct ${panelUsageDaily.userId})::int`,
        })
        .from(panelUsageDaily)
        .where(where)
        .groupBy(panelUsageDaily.day)
        .orderBy(panelUsageDaily.day);
    return { vertical, since, days, totals: totals ?? { users: 0, views: 0 }, sections, daily };
}
