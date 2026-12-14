import { Hono, type Context } from 'hono';
import { and, desc, eq, isNotNull, sql } from 'drizzle-orm';
import { db } from '../../db/index.js';
import { platformNews } from '../../db/schema.js';
import type { AppUser } from '../../lib/domain-types.js';
import { parseNewsApp, parseNewsInput, type NewsInput } from './input.js';

/** Lo que ven los usuarios: solo lo publicado, lo más nuevo primero. */
export function createPublicNewsRouter() {
    const app = new Hono();
    app.get('/', async (c) => {
        const items = await db.select({
            id: platformNews.id,
            title: platformNews.title,
            body: platformNews.body,
            linkHref: platformNews.linkHref,
            linkLabel: platformNews.linkLabel,
            publishedAt: platformNews.publishedAt,
        }).from(platformNews)
            .where(and(eq(platformNews.app, parseNewsApp(c.req.query('app'))), isNotNull(platformNews.publishedAt)))
            .orderBy(desc(platformNews.publishedAt), desc(platformNews.createdAt))
            .limit(50);
        return c.json({ ok: true, items });
    });
    return app;
}

const values = ({ published, ...rest }: NewsInput) => ({
    ...rest,
    // Editar algo ya publicado conserva su fecha; así no vuelve a aparecer como nuevo.
    publishedAt: published ? sql`coalesce(${platformNews.publishedAt}, now())` : null,
    updatedAt: new Date(),
});

export function createAdminNewsRouter(deps: { authUser: (c: Context) => Promise<AppUser | null> }) {
    const app = new Hono();

    app.use('*', async (c, next) => {
        const admin = await deps.authUser(c);
        if (!admin) return c.json({ ok: false, error: 'No autenticado' }, 401);
        if (admin.role !== 'superadmin') return c.json({ ok: false, error: 'Solo superadmin puede acceder' }, 403);
        await next();
    });

    app.get('/', async (c) => {
        const items = await db.select().from(platformNews)
            .orderBy(sql`${platformNews.publishedAt} desc nulls first`, desc(platformNews.createdAt));
        return c.json({ ok: true, items });
    });

    app.post('/', async (c) => {
        const input = parseNewsInput(await c.req.json().catch(() => null));
        if (!input.ok) return c.json(input, 400);
        const { published, ...rest } = input.value;
        const [item] = await db.insert(platformNews).values({ ...rest, publishedAt: published ? new Date() : null }).returning();
        return c.json({ ok: true, item });
    });

    app.put('/:id', async (c) => {
        const input = parseNewsInput(await c.req.json().catch(() => null));
        if (!input.ok) return c.json(input, 400);
        const [item] = await db.update(platformNews).set(values(input.value)).where(eq(platformNews.id, c.req.param('id'))).returning();
        return item ? c.json({ ok: true, item }) : c.json({ ok: false, error: 'No encontramos esa novedad.' }, 404);
    });

    app.delete('/:id', async (c) => {
        await db.delete(platformNews).where(eq(platformNews.id, c.req.param('id')));
        return c.json({ ok: true });
    });

    return app;
}
