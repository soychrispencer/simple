import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import { eq } from 'drizzle-orm';
import { db } from '../../db/index.js';
import { ticketEvents } from '../../db/schema/tickets.js';
import { loadTicketDocument } from './order-view.js';
import { formatEventDateCl, resolveTicketsAppOrigin, TicketDomainError } from './utils.js';

export async function generateCertificatePdf(input: Parameters<typeof loadTicketDocument>[0]): Promise<{ filename: string; bytes: Uint8Array }> {
    const doc = await loadTicketDocument(input);
    if (!doc.settings.certificateEnabled) throw new TicketDomainError('Este evento no entrega certificados.', 'CERTIFICATE_DISABLED', 409);
    if (doc.event.endsAt > new Date()) throw new TicketDomainError('El certificado estará disponible al terminar el evento.', 'EVENT_NOT_ENDED', 409);
    // Solo certifica asistencia real registrada en la puerta.
    if (doc.ticket.status !== 'used') throw new TicketDomainError('No hay un ingreso registrado con esta entrada.', 'NOT_ATTENDED', 409);

    const pdf = await PDFDocument.create();
    const page = pdf.addPage([842, 595]);
    const regular = await pdf.embedFont(StandardFonts.Helvetica);
    const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
    const ink = rgb(0.067, 0.067, 0.067);
    const muted = rgb(0.4, 0.4, 0.4);
    const accent = rgb(0.055, 0.455, 0.565);
    // Las fuentes estándar cubren tildes y eñes, no emojis.
    const clean = (text: string) => text.normalize('NFC').replace(/[^\x20-\x7E\u00A1-\u00FF]/g, '').trim();
    const center = (text: string, y: number, size: number, font = regular, color = ink) => {
        const value = clean(text);
        const fit = Math.min(size, (size * 700) / Math.max(1, font.widthOfTextAtSize(value, size)));
        page.drawText(value, { x: (842 - font.widthOfTextAtSize(value, fit)) / 2, y, size: fit, font, color });
    };
    page.drawRectangle({ x: 28, y: 28, width: 786, height: 539, borderColor: rgb(0.86, 0.86, 0.86), borderWidth: 1.2 });
    page.drawRectangle({ x: 28, y: 561, width: 786, height: 6, color: accent });
    center('CERTIFICADO DE ASISTENCIA', 470, 14, bold, accent);
    center('Se certifica que', 420, 14, regular, muted);
    center(doc.attendeeName, 370, 36, bold);
    center('asistió a', 325, 14, regular, muted);
    center(doc.event.title, 282, 24, bold);
    center(formatEventDateCl(doc.event.startsAt, doc.event.timezone), 246, 13, regular, muted);
    center(doc.event.venueName, 226, 13, regular, muted);
    center(doc.organizer?.displayName ?? 'Organizador', 130, 14, bold);
    center('Organizador', 112, 11, regular, muted);
    center(`Código de verificación ${doc.ticket.publicCode}`, 56, 9, regular, muted);
    return { filename: `certificado-${doc.ticket.publicCode}.pdf`, bytes: await pdf.save() };
}

function icsEscape(text: string): string {
    return text.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
}

/** Las líneas de iCalendar no pueden pasar de 75 bytes. */
function icsFold(line: string): string {
    const parts: string[] = [];
    let current = '';
    for (const char of line) {
        if (Buffer.byteLength(current + char) > (parts.length ? 74 : 75)) {
            parts.push(current);
            current = '';
        }
        current += char;
    }
    return [...parts, current].join('\r\n ');
}

export function buildEventIcs(event: Pick<typeof ticketEvents.$inferSelect, 'id' | 'title' | 'slug' | 'startsAt' | 'endsAt' | 'venueName' | 'venueAddress' | 'status' | 'updatedAt'>): string {
    const stamp = (date: Date) => date.toISOString().replace(/[-:]|\.\d{3}/g, '');
    const url = `${resolveTicketsAppOrigin()}/evento/${event.slug}`;
    return [
        'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//SimpleTickets//ES', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH', 'BEGIN:VEVENT',
        `UID:${event.id}@simpletickets`, `DTSTAMP:${stamp(event.updatedAt)}`, `DTSTART:${stamp(event.startsAt)}`, `DTEND:${stamp(event.endsAt)}`,
        `SUMMARY:${icsEscape(event.title)}`, `LOCATION:${icsEscape(`${event.venueName}, ${event.venueAddress}`)}`, `URL:${url}`, `DESCRIPTION:${icsEscape(url)}`,
        `STATUS:${event.status === 'cancelled' ? 'CANCELLED' : 'CONFIRMED'}`,
        'BEGIN:VALARM', 'ACTION:DISPLAY', 'TRIGGER:-PT3H', `DESCRIPTION:${icsEscape(event.title)}`, 'END:VALARM', 'END:VEVENT', 'END:VCALENDAR',
    ].map(icsFold).join('\r\n') + '\r\n';
}

export async function getEventIcs(slug: string): Promise<string> {
    const [event] = await db.select().from(ticketEvents).where(eq(ticketEvents.slug, slug.trim().toLowerCase()));
    if (!event || event.status === 'draft') throw new TicketDomainError('Evento no encontrado.', 'EVENT_NOT_FOUND', 404);
    return buildEventIcs(event);
}
