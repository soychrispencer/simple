import { and, eq, ne } from 'drizzle-orm';
import { PLATFORM_OPS_BUSINESS_ID } from '@simple/utils';
import { db } from '../../db/index.js';
import { listings, timelineEvents } from '../../db/schema.js';
import { getAuthMailerTransporter } from '../../lib/auth-email.js';
import { formatEmailFromAddress } from '../../lib/smtp-from.js';
import { LISTING_REPORT_REASONS, type ListingReport, type ListingReportDeps, type ReportedListing } from './listing-reports.js';

const recipient = 'hola@simpleplataforma.app';
const APPS: Record<string, { name: string; url: string }> = {
    autos: { name: 'SimpleAutos', url: 'https://simpleautos.app' },
    propiedades: { name: 'SimplePropiedades', url: 'https://simplepropiedades.app' },
};

function listingUrl(listing: ReportedListing): string {
    const app = APPS[listing.vertical];
    return app && listing.href ? `${app.url}${listing.href.startsWith('/') ? '' : '/'}${listing.href}` : `Publicación ${listing.id}`;
}

function describe(report: ListingReport, listing: ReportedListing): string {
    return [
        `Reporte de publicación: ${LISTING_REPORT_REASONS[report.reason]}.`,
        `«${listing.title}» · ${listingUrl(listing)}`,
        ...(report.detail ? [report.detail] : []),
    ].join('\n');
}

/** Guarda el reporte en Conversaciones de SimpleAdmin y avisa por correo al equipo. */
export function createListingReportDelivery(): ListingReportDeps {
    return {
        async findListing(listingId) {
            const [row] = await db.select({ id: listings.id, title: listings.title, vertical: listings.vertical, href: listings.hrefSlug })
                .from(listings).where(and(eq(listings.id, listingId), ne(listings.status, 'draft'))).limit(1);
            return row ?? null;
        },
        async save(report, listing) {
            const threadId = `web_form:${report.requestId}`;
            const inserted = await db.insert(timelineEvents).values({
                id: report.requestId,
                type: 'channel.inbound', vertical: 'platform', businessId: PLATFORM_OPS_BUSINESS_ID,
                personKind: 'opaque', personId: threadId, subjectKind: 'channel_thread', subjectId: threadId,
                actor: 'system',
                payload: {
                    status: 'pending', channel: 'web_form', sourceVertical: listing.vertical,
                    name: 'Reporte de publicación', email: report.email || null,
                    listingId: listing.id, reason: report.reason, message: describe(report, listing),
                },
            }).onConflictDoNothing({ target: timelineEvents.id }).returning({ id: timelineEvents.id });
            return inserted.length ? 'created' : 'duplicate';
        },
        async notify(report, listing) {
            const mailer = getAuthMailerTransporter();
            if (!mailer) throw new Error('Correo no disponible');
            const appName = APPS[listing.vertical]?.name ?? 'Simple';
            await mailer.sendMail({
                from: formatEmailFromAddress(`${appName} · Reportes`),
                to: recipient,
                ...(report.email ? { replyTo: report.email } : {}),
                messageId: `<listing-report-${report.requestId}@simpleplataforma.app>`,
                subject: `Reporte en ${appName}: ${LISTING_REPORT_REASONS[report.reason]}`,
                text: [
                    describe(report, listing), '',
                    `Correo de quien reporta: ${report.email || 'no lo dejó'}`,
                    'Quedó pendiente en Conversaciones de SimpleAdmin.',
                ].join('\n'),
            });
        },
    };
}
