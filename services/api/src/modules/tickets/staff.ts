import { and, asc, desc, eq, inArray, isNull, or, sql } from 'drizzle-orm';
import { membershipWorksInApp } from '../accounts/active-account.js';
import { db } from '../../db/index.js';
import { accountUsers, users } from '../../db/schema.js';
import { ticketEvents, ticketStaffAssignments } from '../../db/schema/tickets.js';
import { assertTicketPlanAllows } from './billing.js';
import { TicketDomainError } from './events.js';
import { logTicketAudit } from './utils.js';
import type {
    AssignTicketStaffInput,
    TicketStaffMemberView,
    TicketStaffRole,
} from '@simple/types';

export type TicketCapability =
    | 'view_panel'
    | 'manage_organizer'
    | 'manage_events'
    | 'manage_finance'
    | 'manage_access'
    | 'manage_marketing'
    | 'manage_staff';

export const TICKET_ROLE_CAPABILITIES: Record<TicketStaffRole, readonly TicketCapability[]> = {
    organizer_admin: [
        'view_panel',
        'manage_organizer',
        'manage_events',
        'manage_finance',
        'manage_access',
        'manage_marketing',
        'manage_staff',
    ],
    producer: ['view_panel', 'manage_events', 'manage_access', 'manage_marketing'],
    finance: ['view_panel', 'manage_finance'],
    access: ['view_panel', 'manage_access'],
    marketing: ['view_panel', 'manage_marketing'],
};

export function roleHasTicketCapability(role: TicketStaffRole, capability: TicketCapability): boolean {
    return (TICKET_ROLE_CAPABILITIES[role] ?? []).includes(capability);
}

export async function resolveUserTicketCapabilities(input: {
    accountId: string;
    userId: string;
    workspaceRole: string;
    eventId?: string | null;
}): Promise<{
    roles: TicketStaffRole[];
    capabilities: Set<TicketCapability>;
}> {
    if (input.workspaceRole === 'owner' || input.workspaceRole === 'admin') {
        return {
            roles: ['organizer_admin'],
            capabilities: new Set(TICKET_ROLE_CAPABILITIES.organizer_admin),
        };
    }

    const conditions = [
        eq(ticketStaffAssignments.accountId, input.accountId),
        eq(ticketStaffAssignments.userId, input.userId),
    ];

    if (input.eventId) {
        conditions.push(
            or(
                isNull(ticketStaffAssignments.eventId),
                eq(ticketStaffAssignments.eventId, input.eventId),
            )!,
        );
    }

    const assignments = await db.select()
        .from(ticketStaffAssignments)
        .where(and(...conditions));

    const roles: TicketStaffRole[] = [];
    const capabilities = new Set<TicketCapability>();

    for (const row of assignments) {
        const role = row.role as TicketStaffRole;
        if (!TICKET_ROLE_CAPABILITIES[role]) continue;
        roles.push(role);
        for (const cap of TICKET_ROLE_CAPABILITIES[role]) {
            capabilities.add(cap);
        }
    }

    return { roles, capabilities };
}

export async function requireTicketCapability(input: {
    accountId: string;
    userId: string;
    workspaceRole: string;
    eventId?: string | null;
    capability: TicketCapability;
}): Promise<TicketStaffRole[]> {
    const resolved = await resolveUserTicketCapabilities(input);
    if (!resolved.capabilities.has(input.capability)) {
        throw new TicketDomainError(
            'Tu rol actual en SimpleTickets no tiene permisos para realizar esta acción.',
            'TICKET_PERMISSION_DENIED',
            403,
        );
    }
    return resolved.roles;
}

export async function listTicketStaffMembers(accountId: string): Promise<TicketStaffMemberView[]> {
    const [workspaceOwners, assignments] = await Promise.all([
        db.select({
            id: accountUsers.id,
            userId: users.id,
            name: users.name,
            email: users.email,
            workspaceRole: accountUsers.role,
            createdAt: accountUsers.createdAt,
        })
            .from(accountUsers)
            .innerJoin(users, eq(accountUsers.userId, users.id))
            .where(and(
                eq(accountUsers.accountId, accountId),
                inArray(accountUsers.role, ['owner', 'admin']),
            ))
            .orderBy(asc(accountUsers.createdAt)),
        db.select({
            id: ticketStaffAssignments.id,
            userId: users.id,
            name: users.name,
            email: users.email,
            role: ticketStaffAssignments.role,
            eventId: ticketStaffAssignments.eventId,
            eventTitle: ticketEvents.title,
            createdAt: ticketStaffAssignments.createdAt,
        })
            .from(ticketStaffAssignments)
            .innerJoin(users, eq(ticketStaffAssignments.userId, users.id))
            .leftJoin(ticketEvents, eq(ticketStaffAssignments.eventId, ticketEvents.id))
            .where(eq(ticketStaffAssignments.accountId, accountId))
            .orderBy(desc(ticketStaffAssignments.createdAt)),
    ]);

    const workspaceRoleByUserId = new Map<string, string>();
    const results: TicketStaffMemberView[] = [];

    for (const owner of workspaceOwners) {
        workspaceRoleByUserId.set(owner.userId, owner.workspaceRole);
        results.push({
            id: owner.id,
            userId: owner.userId,
            name: owner.name || owner.email,
            email: owner.email,
            workspaceRole: owner.workspaceRole,
            ticketRole: 'organizer_admin',
            eventId: null,
            eventTitle: null,
            source: 'workspace_owner',
            createdAt: owner.createdAt.toISOString(),
        });
    }

    for (const row of assignments) {
        results.push({
            id: row.id,
            userId: row.userId,
            name: row.name || row.email,
            email: row.email,
            workspaceRole: workspaceRoleByUserId.get(row.userId) ?? 'agent',
            ticketRole: row.role as TicketStaffRole,
            eventId: row.eventId ?? null,
            eventTitle: row.eventTitle ?? null,
            source: 'ticket_assignment',
            createdAt: row.createdAt.toISOString(),
        });
    }

    return results;
}

export async function assignTicketStaffMember(input: {
    accountId: string;
    actorUserId: string;
    workspaceRole: string;
    payload: AssignTicketStaffInput;
}): Promise<TicketStaffMemberView> {
    await requireTicketCapability({
        accountId: input.accountId,
        userId: input.actorUserId,
        workspaceRole: input.workspaceRole,
        capability: 'manage_staff',
    });
    await assertTicketPlanAllows(input.accountId, { kind: 'assign_staff' });

    const normalizedEmail = input.payload.email.trim().toLowerCase();
    const [targetUser] = await db.select()
        .from(users)
        .where(sql`lower(${users.email}) = ${normalizedEmail}`)
        .limit(1);

    if (!targetUser) {
        throw new TicketDomainError(
            'No encontramos un usuario Simple con ese correo. Pídele que registre su cuenta gratuita primero.',
            'STAFF_USER_NOT_FOUND',
            404,
        );
    }

    let eventTitle: string | null = null;
    const scopedEventId = input.payload.eventId?.trim() || null;
    if (scopedEventId) {
        const [eventRow] = await db.select({ id: ticketEvents.id, title: ticketEvents.title })
            .from(ticketEvents)
            .where(and(eq(ticketEvents.id, scopedEventId), eq(ticketEvents.accountId, input.accountId)))
            .limit(1);
        if (!eventRow) {
            throw new TicketDomainError('El evento seleccionado no pertenece a este espacio.', 'EVENT_NOT_FOUND', 404);
        }
        eventTitle = eventRow.title;
    }

    const saved = await db.transaction(async (tx) => {
        const [existingMembership] = await tx.select()
            .from(accountUsers)
            .where(and(eq(accountUsers.accountId, input.accountId), eq(accountUsers.userId, targetUser.id)))
            .limit(1);

        let effectiveWorkspaceRole = existingMembership?.role ?? 'agent';
        if (!existingMembership) {
            const [hasDefault] = await tx.select({ id: accountUsers.id })
                .from(accountUsers)
                .where(and(eq(accountUsers.userId, targetUser.id), eq(accountUsers.isDefault, true)))
                .limit(1);

            await tx.insert(accountUsers).values({
                accountId: input.accountId,
                userId: targetUser.id,
                role: 'agent',
                isDefault: !hasDefault,
                apps: ['tickets'],
            });
            effectiveWorkspaceRole = 'agent';
        } else if (!membershipWorksInApp(existingMembership, 'tickets')) {
            await tx.update(accountUsers)
                .set({ apps: [...(existingMembership.apps ?? []), 'tickets'], updatedAt: new Date() })
                .where(eq(accountUsers.id, existingMembership.id));
        }

        const existingAssignments = await tx.select()
            .from(ticketStaffAssignments)
            .where(and(
                eq(ticketStaffAssignments.accountId, input.accountId),
                eq(ticketStaffAssignments.userId, targetUser.id),
                scopedEventId
                    ? eq(ticketStaffAssignments.eventId, scopedEventId)
                    : isNull(ticketStaffAssignments.eventId),
            ))
            .limit(1);

        let assignmentRow: typeof ticketStaffAssignments.$inferSelect;
        if (existingAssignments.length > 0) {
            const [updated] = await tx.update(ticketStaffAssignments)
                .set({
                    role: input.payload.role,
                    grantedByUserId: input.actorUserId,
                })
                .where(eq(ticketStaffAssignments.id, existingAssignments[0]!.id))
                .returning();
            assignmentRow = updated!;
        } else {
            const [inserted] = await tx.insert(ticketStaffAssignments)
                .values({
                    accountId: input.accountId,
                    userId: targetUser.id,
                    eventId: scopedEventId,
                    role: input.payload.role,
                    grantedByUserId: input.actorUserId,
                })
                .returning();
            assignmentRow = inserted!;
        }

        return { assignmentRow, effectiveWorkspaceRole };
    });

    await logTicketAudit({
        accountId: input.accountId,
        eventId: scopedEventId,
        actorUserId: input.actorUserId,
        entityType: 'staff',
        entityId: saved.assignmentRow.id,
        action: 'assign',
        metadata: {
            targetUserId: targetUser.id,
            targetEmail: targetUser.email,
            role: input.payload.role,
            eventId: scopedEventId,
        },
    });

    return {
        id: saved.assignmentRow.id,
        userId: targetUser.id,
        name: targetUser.name || targetUser.email,
        email: targetUser.email,
        workspaceRole: saved.effectiveWorkspaceRole,
        ticketRole: saved.assignmentRow.role as TicketStaffRole,
        eventId: scopedEventId,
        eventTitle,
        source: 'ticket_assignment',
        createdAt: saved.assignmentRow.createdAt.toISOString(),
    };
}

export async function removeTicketStaffMember(input: {
    accountId: string;
    actorUserId: string;
    workspaceRole: string;
    assignmentId: string;
}): Promise<{ ok: true }> {
    await requireTicketCapability({
        accountId: input.accountId,
        userId: input.actorUserId,
        workspaceRole: input.workspaceRole,
        capability: 'manage_staff',
    });
    await assertTicketPlanAllows(input.accountId, { kind: 'assign_staff' });

    const [deleted] = await db.delete(ticketStaffAssignments)
        .where(and(
            eq(ticketStaffAssignments.id, input.assignmentId),
            eq(ticketStaffAssignments.accountId, input.accountId),
        ))
        .returning();

    if (!deleted) {
        throw new TicketDomainError('Asignación de equipo no encontrada.', 'STAFF_ASSIGNMENT_NOT_FOUND', 404);
    }

    await logTicketAudit({
        accountId: input.accountId,
        eventId: deleted.eventId,
        actorUserId: input.actorUserId,
        entityType: 'staff',
        entityId: deleted.id,
        action: 'remove',
        metadata: {
            targetUserId: deleted.userId,
            role: deleted.role,
        },
    });

    return { ok: true };
}
