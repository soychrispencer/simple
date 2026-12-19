import type { Context } from 'hono';
import { z } from 'zod';
import { TicketDomainError } from './events.js';
import { TicketInventoryError } from './inventory.js';
import { resolveUserTicketCapabilities, type TicketCapability } from './staff.js';

export type TicketsRouterDeps = {
    authUser: (c: Context) => Promise<{ id: string; email?: string; name?: string; role?: string } | null>;
    requireVerifiedSession: (c: Context, next: () => Promise<void>) => Promise<Response | void>;
    getAccountMembershipFromDb: (
        userId: string,
        accountId?: string,
    ) => Promise<{ accountId: string; role: string } | null>;
};

export type TicketsWorkspaceContext = {
    user: { id: string; email?: string; name?: string; role?: string };
    accountId: string;
    role: string;
};

export const ticketTypeInputSchema = z.object({
    id: z.string().uuid().optional(),
    name: z.string().trim().min(1).max(120),
    description: z.string().trim().max(500).optional(),
    kind: z.enum(['paid', 'free', 'invitation', 'courtesy', 'access', 'consumption', 'combo']).optional(),
    price: z.number().int().min(0).max(50_000_000),
    quantity: z.number().int().min(1).max(200_000),
    minPerOrder: z.number().int().min(1).max(50).optional(),
    maxPerOrder: z.number().int().min(1).max(50).optional(),
    salesStartAt: z.string().nullable().optional(),
    salesEndAt: z.string().nullable().optional(),
    visibility: z.enum(['public', 'hidden', 'code_only']).optional(),
    sortOrder: z.number().int().min(0).max(1000).optional(),
    isActive: z.boolean().optional(),
});

export const createEventSchema = z.object({
    organizerId: z.string().uuid().nullable().optional(),
    title: z.string().trim().min(2).max(200),
    description: z.string().trim().max(10_000).nullable().optional(),
    attendeeInfo: z.string().trim().max(4_000).nullable().optional(),
    refundPolicyText: z.string().trim().max(4_000).nullable().optional(),
    coverImageUrl: z.string().trim().max(500).nullable().optional(),
    secondaryImageUrl: z.string().trim().max(500).nullable().optional(),
    galleryImageUrls: z.array(z.string().trim().max(500)).max(10).nullable().optional(),
    modality: z.enum(['in_person', 'online', 'hybrid']).default('in_person'),
    visibility: z.enum(['public', 'private', 'invite_only']).optional(),
    onlineAccessMode: z.enum(['after_purchase', 'url']).nullable().optional(),
    onlineAccessUrl: z.string().trim().max(500).nullable().optional(),
    startsAt: z.string().min(1),
    endsAt: z.string().min(1),
    timezone: z.string().trim().min(2).max(50).default('America/Santiago'),
    salesStartAt: z.string().nullable().optional(),
    salesEndAt: z.string().nullable().optional(),
    venueName: z.string().trim().min(1).max(180),
    venueAddress: z.string().trim().min(1).max(255),
    venueCommune: z.string().trim().max(120).nullable().optional(),
    venueRegion: z.string().trim().max(120).nullable().optional(),
    capacity: z.number().int().min(1).max(500_000).nullable().optional(),
    maxTicketsPerOrder: z.number().int().min(1).max(50).optional(),
    minAge: z.number().int().min(0).max(99).nullable().optional(),
    categories: z.array(z.string().trim().min(1).max(40)).max(5).optional(),
    status: z.enum(['draft', 'scheduled', 'published']).optional(),
    ticketTypes: z.array(ticketTypeInputSchema).min(1).max(30),
});

export const updateEventSchema = createEventSchema.partial().extend({
    salesPaused: z.boolean().optional(),
    status: z
        .enum(['draft', 'scheduled', 'published', 'sales_paused', 'sold_out', 'completed', 'cancelled'])
        .optional(),
});

export const updateOrganizerSchema = z.object({
    displayName: z.string().trim().min(2).max(160).optional(),
    slug: z.string().trim().min(2).max(100).optional(),
    bio: z.string().trim().max(2000).nullable().optional(),
    logoUrl: z.string().trim().max(500).nullable().optional(),
    contactEmail: z.string().trim().email().max(255).nullable().optional(),
    supportEmail: z.string().trim().email().max(255).nullable().optional(),
    contactPhone: z.string().trim().max(40).nullable().optional(),
    whatsapp: z.string().trim().max(40).nullable().optional(),
    legalName: z.string().trim().max(200).nullable().optional(),
    taxId: z.string().trim().max(20).nullable().optional(),
    timezone: z.string().trim().min(2).max(50).optional(),
    acceptsBankTransfer: z.boolean().optional(),
    bankTransferInstructions: z.string().trim().max(2000).nullable().optional(),
});

export const createCheckoutSchema = z.object({
    buyerFirstName: z.string().trim().max(120).optional(),
    buyerLastName: z.string().trim().max(120).optional(),
    buyerName: z.string().trim().min(2).max(180),
    buyerEmail: z.string().trim().email().max(255),
    buyerPhone: z.string().trim().max(40).nullable().optional(),
    couponCode: z.string().trim().max(64).nullable().optional(),
    promoterCode: z.string().trim().max(64).nullable().optional(),
    marketingOptIn: z.boolean().optional(),
    acceptTerms: z.boolean().optional(),
    idempotencyKey: z.string().trim().min(8).max(120),
    items: z
        .array(
            z.object({
                ticketTypeId: z.string().uuid(),
                quantity: z.number().int().min(1).max(50),
            }),
        )
        .min(1)
        .max(20),
    seatIds: z.array(z.string().uuid()).max(50).optional(),
    paymentMethod: z.enum(['mercadopago', 'bank_transfer']).optional(),
    transferReference: z.string().trim().max(160).nullable().optional(),
});

export const checkinSchema = z.object({
    qrPayload: z.string().trim().min(2).max(512),
    deviceId: z.string().trim().min(2).max(120),
    accessPointId: z.string().uuid().nullable().optional().default(null),
    idempotencyKey: z.string().trim().min(6).max(120),
    scannedAt: z.string().min(1),
    source: z.enum(['camera', 'manual', 'offline_queue', 'attendee_list']).default('camera'),
});

export function handleTicketsError(c: Context, error: unknown) {
    if (error instanceof TicketDomainError || error instanceof TicketInventoryError) {
        return c.json({ ok: false, error: error.message, code: error.code }, error.statusCode as 400);
    }
    console.error('[tickets-api] unexpected error', error);
    return c.json({ ok: false, error: 'Error interno procesando la operación.' }, 500);
}

export function createTicketsWorkspaceHelpers(deps: TicketsRouterDeps) {
    async function resolveWorkspaceContext(c: Context): Promise<TicketsWorkspaceContext> {
        const user = await deps.authUser(c);
        if (!user) {
            throw new TicketDomainError('No autenticado.', 'UNAUTHORIZED', 401);
        }
        const membership = await deps.getAccountMembershipFromDb(user.id);
        if (!membership?.accountId) {
            throw new TicketDomainError('No se encontró un espacio de trabajo activo.', 'WORKSPACE_NOT_FOUND', 403);
        }
        return { user, accountId: membership.accountId, role: membership.role };
    }

    async function assertAnyCapability(
        ctx: TicketsWorkspaceContext,
        allowed: TicketCapability[],
        eventId?: string | null,
    ) {
        const resolved = await resolveUserTicketCapabilities({
            accountId: ctx.accountId,
            userId: ctx.user.id,
            workspaceRole: ctx.role,
            eventId,
        });
        if (!allowed.some((cap) => resolved.capabilities.has(cap))) {
            throw new TicketDomainError(
                'Tu rol actual en SimpleTickets no tiene permisos para realizar esta acción.',
                'TICKET_PERMISSION_DENIED',
                403,
            );
        }
        return resolved;
    }

    return { resolveWorkspaceContext, assertAnyCapability };
}

export type TicketsWorkspaceHelpers = ReturnType<typeof createTicketsWorkspaceHelpers>;
