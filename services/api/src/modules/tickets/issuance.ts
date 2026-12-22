import QRCode from 'qrcode';
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import { asc, eq, inArray } from 'drizzle-orm';
import {
    ticketAttendees,
    ticketOrderItems,
    ticketOrders,
    ticketSeats,
    tickets,
    ticketTokens,
    ticketTypes,
} from '../../db/schema/tickets.js';
import type { OrderExtraData } from './fulfillment.js';
import {
    buildQrPayload,
    decryptTicketQrSecret,
    encryptTicketQrSecret,
    formatClp,
    formatEventDateCl,
    generateOpaqueToken,
    generatePublicCode,
    hashOpaqueToken,
} from './utils.js';

/** Un solo nombre se guarda con apellido "-": no se muestra. */
export function formatPersonName(firstName: string, lastName: string): string {
    return `${firstName} ${lastName === '-' ? '' : lastName}`.trim();
}

export type IssuedTicketSummary = {
    id: string;
    publicCode: string;
    ticketTypeName: string;
    attendeeName: string;
    attendeeEmail: string | null;
    status: string;
    qrPayload: string | null;
};

/**
 * Emite 1 ticket individual + 1 token criptográfico opaco por cada unidad
 * comprada de una orden pagada/confirmada. Totalmente idempotente.
 */
export async function issueTicketsForOrderTx(
    tx: any,
    orderId: string,
): Promise<IssuedTicketSummary[]> {
    const existingTickets: Array<typeof tickets.$inferSelect> = await tx.select()
        .from(tickets)
        .where(eq(tickets.orderId, orderId))
        .orderBy(asc(tickets.createdAt));

    const items: Array<typeof ticketOrderItems.$inferSelect> = await tx.select()
        .from(ticketOrderItems)
        .where(eq(ticketOrderItems.orderId, orderId));

    const itemById = new Map(items.map((item) => [item.id, item]));

    if (existingTickets.length > 0) {
        const attendees: Array<typeof ticketAttendees.$inferSelect> = await tx.select()
            .from(ticketAttendees)
            .where(eq(ticketAttendees.orderId, orderId));
        const attendeeById = new Map(attendees.map((att) => [att.id, att]));

        const result: IssuedTicketSummary[] = [];
        for (const t of existingTickets) {
            const [tok] = await tx.select()
                .from(ticketTokens)
                .where(eq(ticketTokens.ticketId, t.id))
                .limit(1);
            const decrypted = tok?.tokenEncrypted ? decryptTicketQrSecret(tok.tokenEncrypted) : null;
            const attendee = attendeeById.get(t.attendeeId);
            result.push({
                id: t.id,
                publicCode: t.publicCode,
                ticketTypeName: itemById.get(t.orderItemId)?.ticketTypeNameSnapshot ?? 'Entrada',
                attendeeName: attendee ? formatPersonName(attendee.firstName, attendee.lastName) : 'Asistente',
                attendeeEmail: attendee?.email ?? null,
                status: t.status,
                qrPayload: decrypted ? buildQrPayload(decrypted) : null,
            });
        }
        return result;
    }

    const [order] = await tx.select()
        .from(ticketOrders)
        .where(eq(ticketOrders.id, orderId))
        .limit(1);
    if (!order) {
        throw new Error('Orden no encontrada para emisión de tickets.');
    }

    const extra = (order.buyerExtraData ?? {}) as OrderExtraData;
    const namedAttendees = [...(extra.attendees ?? [])];
    const insertAttendee = async (person?: (typeof namedAttendees)[number]): Promise<typeof ticketAttendees.$inferSelect> => {
        const [row] = await tx.insert(ticketAttendees).values({
            accountId: order.accountId,
            eventId: order.eventId,
            orderId: order.id,
            firstName: person?.firstName ?? order.buyerFirstName,
            lastName: person?.lastName ?? order.buyerLastName,
            email: person?.email?.trim().toLowerCase() || order.buyerEmail,
            phone: person ? null : order.buyerPhone,
            extraFields: person ? (person.answers ?? {}) : (extra.answers ?? {}),
            marketingOptIn: person ? false : order.marketingOptIn,
            privacyAcceptedAt: order.privacyAcceptedAt,
        }).returning();
        return row;
    };
    // Las entradas sin nombre propio comparten la ficha de quien compró.
    let buyerAttendee: typeof ticketAttendees.$inferSelect | null = null;
    const types: Array<{ id: string; admits: number }> = await tx.select({ id: ticketTypes.id, admits: ticketTypes.admitsPerUnit })
        .from(ticketTypes).where(inArray(ticketTypes.id, items.map((i) => i.ticketTypeId)));
    const admitsByType = new Map(types.map((t) => [t.id, Math.max(1, t.admits)]));
    const orderSeats: Array<typeof ticketSeats.$inferSelect> = await tx.select()
        .from(ticketSeats)
        .where(eq(ticketSeats.orderId, order.id))
        .orderBy(asc(ticketSeats.posY), asc(ticketSeats.posX));
    const remainingSeats = [...orderSeats];
    const issued: IssuedTicketSummary[] = [];

    for (const item of items) {
        // En la reventa se vende una sola entrada aunque provenga de un pack.
        const admits = order.channel === 'resale' ? 1 : (admitsByType.get(item.ticketTypeId) ?? 1);
        for (let i = 0; i < item.quantity * admits; i += 1) {
            const personIdx = namedAttendees.findIndex((a) => a.ticketTypeId === item.ticketTypeId);
            const attendee = personIdx >= 0
                ? await insertAttendee(namedAttendees.splice(personIdx, 1)[0])
                : (buyerAttendee ??= await insertAttendee());
            const publicCode = generatePublicCode('ST');
            const rawToken = generateOpaqueToken(32);
            const tokenHash = hashOpaqueToken(rawToken);
            const tokenEncrypted = encryptTicketQrSecret(rawToken);

            let matchedSeatIdx = remainingSeats.findIndex((s) => s.ticketTypeId === item.ticketTypeId);
            if (matchedSeatIdx === -1 && remainingSeats.length > 0) matchedSeatIdx = 0;
            const seat = matchedSeatIdx >= 0 ? remainingSeats.splice(matchedSeatIdx, 1)[0] : undefined;

            const [ticket] = await tx.insert(tickets).values({
                publicCode,
                accountId: order.accountId,
                eventId: order.eventId,
                orderId: order.id,
                orderItemId: item.id,
                ticketTypeId: item.ticketTypeId,
                attendeeId: attendee.id,
                seatId: seat?.id ?? null,
                seatLabel: seat?.label ?? null,
                status: 'valid',
            }).returning();

            await tx.insert(ticketTokens).values({
                ticketId: ticket.id,
                tokenHash,
                tokenEncrypted,
                status: 'active',
            });

            issued.push({
                id: ticket.id,
                publicCode: ticket.publicCode,
                ticketTypeName: item.ticketTypeNameSnapshot,
                attendeeName: formatPersonName(attendee.firstName, attendee.lastName),
                attendeeEmail: attendee.email,
                status: ticket.status,
                qrPayload: buildQrPayload(rawToken),
            });
        }
    }

    return issued;
}

export async function generateQrDataUrl(qrPayload: string): Promise<string> {
    return QRCode.toDataURL(qrPayload, {
        errorCorrectionLevel: 'M',
        margin: 2,
        width: 320,
        color: {
            dark: '#111111',
            light: '#FFFFFF',
        },
    });
}

export async function generateQrPngBuffer(qrPayload: string): Promise<Buffer> {
    return QRCode.toBuffer(qrPayload, {
        errorCorrectionLevel: 'M',
        margin: 2,
        width: 320,
        color: {
            dark: '#111111',
            light: '#FFFFFF',
        },
    });
}

function toAsciiSafe(text: string): string {
    return text
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/[^\x20-\x7E]/g, ' ');
}

export async function generateTicketPdfBuffer(input: {
    eventTitle: string;
    startsAt: Date | string;
    timezone: string;
    venueName: string;
    venueAddress: string;
    organizerName: string;
    orderPublicId: string;
    ticketCode: string;
    ticketTypeName: string;
    attendeeName: string;
    unitPriceClp: number;
    qrPayload: string;
}): Promise<Uint8Array> {
    const pdfDoc = await PDFDocument.create();
    const page = pdfDoc.addPage([595, 420]);
    const fontRegular = await pdfDoc.embedFont(StandardFonts.Helvetica);
    const fontBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);

    const ink = rgb(0.067, 0.067, 0.067);
    const muted = rgb(0.45, 0.45, 0.45);
    const accent = rgb(0.055, 0.455, 0.565);
    const border = rgb(0.89, 0.89, 0.89);

    // Header bar
    page.drawRectangle({ x: 0, y: 360, width: 595, height: 60, color: ink });
    page.drawText('SimpleTickets', {
        x: 32,
        y: 384,
        size: 16,
        font: fontBold,
        color: rgb(1, 1, 1),
    });
    page.drawText(toAsciiSafe(`ORDEN ${input.orderPublicId}`), {
        x: 420,
        y: 386,
        size: 10,
        font: fontBold,
        color: rgb(0.85, 0.85, 0.85),
    });

    // Main ticket card border
    page.drawRectangle({
        x: 28,
        y: 28,
        width: 539,
        height: 312,
        borderColor: border,
        borderWidth: 1.2,
        color: rgb(1, 1, 1),
    });

    // Event title & metadata (left column)
    page.drawText(toAsciiSafe(input.ticketTypeName.toUpperCase()), {
        x: 48,
        y: 306,
        size: 10,
        font: fontBold,
        color: accent,
    });
    page.drawText(toAsciiSafe(input.eventTitle).slice(0, 44), {
        x: 48,
        y: 282,
        size: 18,
        font: fontBold,
        color: ink,
    });
    page.drawText(toAsciiSafe(formatEventDateCl(input.startsAt, input.timezone)), {
        x: 48,
        y: 256,
        size: 10.5,
        font: fontRegular,
        color: muted,
    });
    page.drawText(toAsciiSafe(`${input.venueName} - ${input.venueAddress}`).slice(0, 56), {
        x: 48,
        y: 238,
        size: 10,
        font: fontRegular,
        color: muted,
    });

    page.drawLine({
        start: { x: 48, y: 214 },
        end: { x: 345, y: 214 },
        thickness: 0.8,
        color: border,
    });

    page.drawText('ASISTENTE', { x: 48, y: 190, size: 8.5, font: fontBold, color: muted });
    page.drawText(toAsciiSafe(input.attendeeName).slice(0, 36), { x: 48, y: 174, size: 12, font: fontBold, color: ink });

    page.drawText('ORGANIZADOR', { x: 48, y: 144, size: 8.5, font: fontBold, color: muted });
    page.drawText(toAsciiSafe(input.organizerName).slice(0, 36), { x: 48, y: 128, size: 11, font: fontRegular, color: ink });

    page.drawText('CODIGO', { x: 48, y: 98, size: 8.5, font: fontBold, color: muted });
    page.drawText(toAsciiSafe(input.ticketCode), { x: 48, y: 82, size: 12, font: fontBold, color: ink });

    page.drawText('VALOR', { x: 210, y: 98, size: 8.5, font: fontBold, color: muted });
    page.drawText(
        input.unitPriceClp <= 0 ? 'Gratis' : toAsciiSafe(formatClp(input.unitPriceClp)),
        { x: 210, y: 82, size: 12, font: fontBold, color: ink },
    );

    // QR Code (right column)
    const qrPng = await generateQrPngBuffer(input.qrPayload);
    const qrImage = await pdfDoc.embedPng(qrPng);
    page.drawImage(qrImage, {
        x: 375,
        y: 128,
        width: 168,
        height: 168,
    });
    page.drawText('Presenta este QR en el acceso', {
        x: 392,
        y: 110,
        size: 9,
        font: fontRegular,
        color: muted,
    });
    page.drawText('Sin comision de plataforma SimpleTickets', {
        x: 48,
        y: 46,
        size: 8.5,
        font: fontRegular,
        color: muted,
    });

    return pdfDoc.save();
}
