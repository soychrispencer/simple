import { and, asc, desc, eq, ne } from 'drizzle-orm';
import { db } from '../../db/index.js';
import { accounts, users } from '../../db/schema.js';
import { ticketOrganizers } from '../../db/schema/tickets.js';
import { refreshMercadoPagoOperatorOAuthToken } from '../mercadopago/operator-oauth.js';
import { generatePublicCode, logTicketAudit, slugifyTicketText, TicketDomainError } from './utils.js';
import type { CreateOrganizerBrandInput, TicketOrganizerView, UpdateTicketOrganizerInput } from '@simple/types';

export function mapOrganizerToView(row: typeof ticketOrganizers.$inferSelect): TicketOrganizerView {
    return {
        id: row.id,
        displayName: row.displayName,
        slug: row.slug,
        bio: row.bio,
        logoUrl: row.logoUrl,
        contactEmail: row.contactEmail,
        supportEmail: row.supportEmail,
        contactPhone: row.contactPhone,
        whatsapp: row.whatsapp,
        legalName: row.legalName,
        taxId: row.taxId,
        timezone: row.timezone,
        isDefault: row.isDefault,
        mpConnected: Boolean(row.mpAccessToken),
        mpUserId: row.mpUserId ?? null,
        acceptsBankTransfer: Boolean(row.acceptsBankTransfer),
        bankTransferInstructions: row.bankTransferInstructions ?? null,
        metaPixelId: row.metaPixelId ?? null,
        gaMeasurementId: row.gaMeasurementId ?? null,
    };
}

async function resolveUniqueOrganizerSlug(baseName: string, excludeId?: string): Promise<string> {
    const base = slugifyTicketText(baseName, 'organizador');
    for (let attempt = 0; attempt < 10; attempt += 1) {
        const candidate = attempt === 0 ? base : `${base}-${generatePublicCode('ORG').slice(-4).toLowerCase()}`;
        const existing = await db.query.ticketOrganizers.findFirst({
            where: excludeId
                ? and(eq(ticketOrganizers.slug, candidate), ne(ticketOrganizers.id, excludeId))
                : eq(ticketOrganizers.slug, candidate),
            columns: { id: true },
        });
        if (!existing) return candidate;
    }
    return `${base}-${Date.now().toString(36)}`;
}

export async function getDefaultTicketOrganizer(accountId: string) {
    return db.query.ticketOrganizers.findFirst({
        where: and(
            eq(ticketOrganizers.accountId, accountId),
            eq(ticketOrganizers.isDefault, true),
        ),
        orderBy: [desc(ticketOrganizers.createdAt)],
    });
}

export async function ensureDefaultTicketOrganizer(accountId: string, userId: string) {
    const existing = await getDefaultTicketOrganizer(accountId);
    if (existing) return existing;

    const [account] = await db.select({
        id: accounts.id,
        name: accounts.name,
        businessLegalName: accounts.businessLegalName,
        businessTaxId: accounts.businessTaxId,
    }).from(accounts).where(eq(accounts.id, accountId)).limit(1);

    const [user] = await db.select({
        id: users.id,
        name: users.name,
        email: users.email,
        phone: users.phone,
        timezone: users.timezone,
    }).from(users).where(eq(users.id, userId)).limit(1);

    const displayName = account?.name?.trim() || user?.name?.trim() || 'Organizador Simple';
    const slug = await resolveUniqueOrganizerSlug(displayName);

    const [created] = await db.insert(ticketOrganizers).values({
        accountId,
        slug,
        displayName,
        contactEmail: user?.email ?? null,
        supportEmail: user?.email ?? null,
        contactPhone: user?.phone ?? null,
        legalName: account?.businessLegalName ?? null,
        taxId: account?.businessTaxId ?? null,
        timezone: user?.timezone || 'America/Santiago',
        isDefault: true,
        isPublished: true,
    }).onConflictDoNothing().returning();

    if (created) return created;
    const fallback = await getDefaultTicketOrganizer(accountId);
    if (!fallback) throw new Error('No se pudo crear el perfil de organizador.');
    return fallback;
}

export async function listAccountOrganizers(accountId: string, userId?: string) {
    if (userId) {
        await ensureDefaultTicketOrganizer(accountId, userId);
    }
    return db.select()
        .from(ticketOrganizers)
        .where(eq(ticketOrganizers.accountId, accountId))
        .orderBy(desc(ticketOrganizers.isDefault), asc(ticketOrganizers.createdAt));
}

export async function createAccountOrganizerBrand(
    accountId: string,
    userId: string,
    input: CreateOrganizerBrandInput,
) {
    await ensureDefaultTicketOrganizer(accountId, userId);
    const displayName = input.displayName.trim();
    if (displayName.length < 2) {
        throw new TicketDomainError('El nombre de la marca debe tener al menos 2 caracteres.', 'INVALID_ORGANIZER_NAME', 400);
    }
    const slug = await resolveUniqueOrganizerSlug(input.slug?.trim() || displayName);

    const [created] = await db.insert(ticketOrganizers).values({
        accountId,
        slug,
        displayName,
        bio: input.bio?.trim() || null,
        contactEmail: input.contactEmail?.trim() || null,
        supportEmail: input.supportEmail?.trim() || null,
        contactPhone: input.contactPhone?.trim() || null,
        whatsapp: input.whatsapp?.trim() || null,
        legalName: input.legalName?.trim() || null,
        taxId: input.taxId?.trim() || null,
        timezone: 'America/Santiago',
        isDefault: false,
        isPublished: true,
    }).returning();

    await logTicketAudit({
        accountId,
        actorUserId: userId,
        entityType: 'organizer',
        entityId: created!.id,
        action: 'create_brand',
        metadata: { displayName, slug },
    });

    return created!;
}

export async function updateAccountOrganizerBrand(
    accountId: string,
    userId: string,
    organizerId: string,
    input: UpdateTicketOrganizerInput & { legalName?: string | null; taxId?: string | null },
) {
    const [current] = await db.select()
        .from(ticketOrganizers)
        .where(and(eq(ticketOrganizers.id, organizerId), eq(ticketOrganizers.accountId, accountId)))
        .limit(1);
    if (!current) {
        throw new TicketDomainError('Marca organizadora no encontrada.', 'ORGANIZER_NOT_FOUND', 404);
    }

    let nextSlug = current.slug;
    if (input.slug !== undefined && input.slug.trim()) {
        const sanitized = slugifyTicketText(input.slug, current.slug);
        if (sanitized !== current.slug) {
            const taken = await db.query.ticketOrganizers.findFirst({
                where: and(eq(ticketOrganizers.slug, sanitized), ne(ticketOrganizers.id, current.id)),
                columns: { id: true },
            });
            if (taken) {
                throw new TicketDomainError('Ese identificador público ya está en uso por otro organizador.', 'ORGANIZER_SLUG_TAKEN', 409);
            }
            nextSlug = sanitized;
        }
    }

    const [updated] = await db.update(ticketOrganizers).set({
        ...(input.displayName !== undefined ? { displayName: input.displayName.trim() } : {}),
        slug: nextSlug,
        ...(input.bio !== undefined ? { bio: input.bio?.trim() || null } : {}),
        ...(input.logoUrl !== undefined ? { logoUrl: input.logoUrl?.trim() || null } : {}),
        ...(input.contactEmail !== undefined ? { contactEmail: input.contactEmail?.trim() || null } : {}),
        ...(input.supportEmail !== undefined ? { supportEmail: input.supportEmail?.trim() || null } : {}),
        ...(input.contactPhone !== undefined ? { contactPhone: input.contactPhone?.trim() || null } : {}),
        ...(input.whatsapp !== undefined ? { whatsapp: input.whatsapp?.trim() || null } : {}),
        ...(input.legalName !== undefined ? { legalName: input.legalName?.trim() || null } : {}),
        ...(input.taxId !== undefined ? { taxId: input.taxId?.trim() || null } : {}),
        ...(input.timezone !== undefined && input.timezone ? { timezone: input.timezone.trim() } : {}),
        ...(input.metaPixelId !== undefined ? { metaPixelId: input.metaPixelId?.trim() || null } : {}),
        ...(input.gaMeasurementId !== undefined ? { gaMeasurementId: input.gaMeasurementId?.trim().toUpperCase() || null } : {}),
        ...(input.acceptsBankTransfer !== undefined ? { acceptsBankTransfer: Boolean(input.acceptsBankTransfer) } : {}),
        ...(input.bankTransferInstructions !== undefined
            ? { bankTransferInstructions: input.bankTransferInstructions?.trim() || null }
            : {}),
        updatedAt: new Date(),
    }).where(eq(ticketOrganizers.id, current.id)).returning();

    await logTicketAudit({
        accountId,
        actorUserId: userId,
        entityType: 'organizer',
        entityId: current.id,
        action: 'update',
        metadata: { slug: nextSlug },
    });

    return updated ?? current;
}

export async function updateDefaultTicketOrganizer(
    accountId: string,
    userId: string,
    input: UpdateTicketOrganizerInput & { legalName?: string | null; taxId?: string | null },
) {
    const current = await ensureDefaultTicketOrganizer(accountId, userId);
    return updateAccountOrganizerBrand(accountId, userId, current.id, input);
}

export async function getTicketOrganizerBySlug(slug: string) {
    return db.query.ticketOrganizers.findFirst({
        where: and(
            eq(ticketOrganizers.slug, slug.trim().toLowerCase()),
            eq(ticketOrganizers.isPublished, true),
        ),
    });
}

/**
 * Obtiene un `access_token` vigente de Mercado Pago para el organizador,
 * refrescando automáticamente vía `refresh_token` si está expirado o por vencer.
 */
export async function getValidOrganizerMpAccessToken(organizerId: string): Promise<string | null> {
    const organizer = await db.query.ticketOrganizers.findFirst({
        where: eq(ticketOrganizers.id, organizerId),
    });
    if (!organizer?.mpAccessToken) return null;

    const refreshBufferMs = 5 * 60 * 1000;
    const isExpiringSoon = Boolean(
        organizer.mpTokenExpiresAt
        && organizer.mpTokenExpiresAt.getTime() <= Date.now() + refreshBufferMs,
    );

    if (!isExpiringSoon || !organizer.mpRefreshToken) {
        return organizer.mpAccessToken;
    }

    const refreshed = await refreshMercadoPagoOperatorOAuthToken(organizer.mpRefreshToken);
    if (!refreshed) {
        return organizer.mpAccessToken;
    }

    const nextExpiresAt = refreshed.expiresInSeconds
        ? new Date(Date.now() + refreshed.expiresInSeconds * 1000)
        : new Date(Date.now() + 5 * 60 * 60 * 1000);

    await db.update(ticketOrganizers).set({
        mpAccessToken: refreshed.accessToken,
        mpPublicKey: refreshed.publicKey ?? organizer.mpPublicKey,
        mpUserId: refreshed.userId ?? organizer.mpUserId,
        mpRefreshToken: refreshed.refreshToken ?? organizer.mpRefreshToken,
        mpTokenExpiresAt: nextExpiresAt,
        updatedAt: new Date(),
    }).where(eq(ticketOrganizers.id, organizer.id));

    return refreshed.accessToken;
}
