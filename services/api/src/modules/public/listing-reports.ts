import { logger } from '@simple/logger';
import { Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { z } from 'zod';
import { isAllowedBrowserOrigin } from '../../lib/cors.js';
import { rateLimit } from '../../lib/rate-limit.js';

export const LISTING_REPORT_REASONS = {
    estafa: 'Posible estafa',
    datos_falsos: 'Datos o precio falsos',
    no_disponible: 'Ya no está disponible',
    inapropiado: 'Contenido inapropiado',
    otro: 'Otro motivo',
} as const;

export const listingReportSchema = z.object({
    requestId: z.uuid(),
    listingId: z.uuid(),
    reason: z.enum(Object.keys(LISTING_REPORT_REASONS) as [keyof typeof LISTING_REPORT_REASONS]),
    detail: z.string().trim().max(1000).default(''),
    email: z.union([z.literal(''), z.email().max(254).transform((value) => value.toLowerCase())]).default(''),
    website: z.string().max(200).default(''),
}).strict();

export type ListingReport = z.infer<typeof listingReportSchema>;
export type ReportedListing = { id: string; title: string; vertical: string; href: string | null };
export type ListingReportDeps = {
    findListing: (listingId: string) => Promise<ReportedListing | null>;
    save: (report: ListingReport, listing: ReportedListing) => Promise<'created' | 'duplicate'>;
    notify: (report: ListingReport, listing: ReportedListing) => Promise<void>;
};

export function createListingReportRouter(deps: ListingReportDeps) {
    const app = new Hono();
    app.use('*', rateLimit({ name: 'listing-report', limit: 8, windowMs: 15 * 60_000 }));
    app.use('*', bodyLimit({ maxSize: 8192, onError: (c) => c.json({ ok: false, error: 'El reporte es demasiado extenso.' }, 413) }));
    app.post('/', async (c) => {
        c.header('Cache-Control', 'no-store');
        const origin = c.req.header('origin');
        if (origin && !isAllowedBrowserOrigin(origin)) return c.json({ ok: false, error: 'Origen de la solicitud no permitido.' }, 403);
        const raw = await c.req.json().catch(() => null);
        if (typeof raw?.website === 'string' && raw.website.trim()) return c.json({ ok: true }, 202);
        const parsed = listingReportSchema.safeParse(raw);
        if (!parsed.success) return c.json({ ok: false, error: 'Elige un motivo y revisa tu correo.' }, 400);
        if (parsed.data.reason === 'otro' && !parsed.data.detail) return c.json({ ok: false, error: 'Cuéntanos qué pasa con esta publicación.' }, 400);

        let saved: 'created' | 'duplicate';
        let listing: ReportedListing | null;
        try {
            listing = await deps.findListing(parsed.data.listingId);
            if (!listing) return c.json({ ok: false, error: 'Esta publicación ya no existe.' }, 404);
            saved = await deps.save(parsed.data, listing);
        } catch (error) {
            logger.error('[listing-report] No se pudo guardar', error);
            return c.json({ ok: false, error: 'No pudimos enviar el reporte. Inténtalo nuevamente.' }, 503);
        }
        // El reporte guardado es lo que cuenta: si el correo falla, igual queda en SimpleAdmin.
        if (saved === 'created') {
            void deps.notify(parsed.data, listing).catch(() => logger.warn('[listing-report] No se pudo avisar por correo', { requestId: parsed.data.requestId }));
        }
        return c.json({ ok: true }, saved === 'created' ? 201 : 200);
    });
    return app;
}
