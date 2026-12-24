import { and, desc, eq } from 'drizzle-orm';
import { db } from '../../db/index.js';
import { ticketGiftCards, ticketOrganizers } from '../../db/schema/tickets.js';
import { sendTicketsMail } from './mailer.js';
import { formatClp, generateReferralCode, logTicketAudit, resolveTicketsAppOrigin, TicketDomainError } from './utils.js';
import type { CreateTicketGiftCardInput, TicketGiftCardView } from '@simple/types';

function toView(row: typeof ticketGiftCards.$inferSelect): TicketGiftCardView {
    return {
        id: row.id, code: row.code, initialAmount: row.initialAmount, balance: row.balance, recipientName: row.recipientName, recipientEmail: row.recipientEmail,
        note: row.note, source: row.source as TicketGiftCardView['source'], isActive: row.isActive,
        expiresAt: row.expiresAt?.toISOString() ?? null, createdAt: row.createdAt.toISOString(),
    };
}

export async function insertGiftCardTx(tx: any, input: {
    accountId: string;
    amount: number;
    source: TicketGiftCardView['source'];
    recipientName?: string | null;
    recipientEmail?: string | null;
    note?: string | null;
    expiresAt?: Date | null;
}): Promise<typeof ticketGiftCards.$inferSelect> {
    const code = `GC-${generateReferralCode(4)}-${generateReferralCode(4)}-${generateReferralCode(4)}`;
    const [row] = await tx.insert(ticketGiftCards).values({
        accountId: input.accountId, code, initialAmount: input.amount, balance: input.amount, source: input.source,
        recipientName: input.recipientName?.trim() || null, recipientEmail: input.recipientEmail?.trim().toLowerCase() || null,
        note: input.note?.trim() || null, expiresAt: input.expiresAt ?? null,
    }).returning();
    return row;
}

export async function listGiftCards(accountId: string): Promise<TicketGiftCardView[]> {
    const rows = await db.select().from(ticketGiftCards).where(eq(ticketGiftCards.accountId, accountId)).orderBy(desc(ticketGiftCards.createdAt)).limit(500);
    return rows.map(toView);
}

export async function createGiftCard(accountId: string, actorUserId: string, data: CreateTicketGiftCardInput): Promise<{ giftCard: TicketGiftCardView; emailStatus: string | null }> {
    const expiresAt = data.expiresAt ? new Date(data.expiresAt) : null;
    if (expiresAt && !(expiresAt > new Date())) throw new TicketDomainError('La fecha de vencimiento debe ser futura.', 'INVALID_EXPIRY', 400);
    if (data.sendEmail && !data.recipientEmail) throw new TicketDomainError('Indica el correo de quien la recibe.', 'EMAIL_REQUIRED', 400);
    const row = await insertGiftCardTx(db, { ...data, accountId, source: 'manual', expiresAt });
    let emailStatus: string | null = null;
    if (data.sendEmail) {
        const [organizer] = await db.select().from(ticketOrganizers).where(eq(ticketOrganizers.accountId, accountId)).orderBy(desc(ticketOrganizers.isDefault)).limit(1);
        const sent = await sendTicketsMail({
            to: row.recipientEmail!,
            subject: `Tienes ${formatClp(row.initialAmount)} para eventos de ${organizer?.displayName ?? 'SimpleTickets'}`,
            headline: `Una tarjeta de regalo de ${formatClp(row.initialAmount)}`,
            body: `Hola${row.recipientName ? ` ${row.recipientName}` : ''}, tienes saldo para comprar entradas.\n\nTu código: ${row.code}${row.note ? `\n\n${row.note}` : ''}\n\nIngrésalo al pagar. Si sobra saldo, queda disponible para tu próxima compra.`,
            buttonLabel: 'Ver eventos',
            actionUrl: organizer?.slug ? `${resolveTicketsAppOrigin()}/organizador/${organizer.slug}` : resolveTicketsAppOrigin(),
            organizerName: organizer?.displayName,
            supportEmail: organizer?.supportEmail ?? organizer?.contactEmail,
        });
        emailStatus = sent.status;
    }
    await logTicketAudit({ accountId, actorUserId, entityType: 'gift_card', entityId: row.id, action: 'create', metadata: { amount: row.initialAmount } });
    return { giftCard: toView(row), emailStatus };
}

export async function setGiftCardActive(accountId: string, actorUserId: string, id: string, isActive: boolean): Promise<TicketGiftCardView> {
    const [row] = await db.update(ticketGiftCards).set({ isActive }).where(and(eq(ticketGiftCards.id, id), eq(ticketGiftCards.accountId, accountId))).returning();
    if (!row) throw new TicketDomainError('Tarjeta no encontrada.', 'GIFT_CARD_NOT_FOUND', 404);
    await logTicketAudit({ accountId, actorUserId, entityType: 'gift_card', entityId: id, action: isActive ? 'activate' : 'deactivate' });
    return toView(row);
}
