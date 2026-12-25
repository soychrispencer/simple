import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { and, asc, eq, inArray, isNotNull } from 'drizzle-orm';
import { z } from 'zod';
import { accounts, accountUsers, users } from '../../../db/schema.js';
import { restoApprovalPins } from '../../../db/schema/resto.js';
import { DomainError } from '../../platform/domain/errors.js';
import { type RestoPermission } from '../shared/permissions.js';
import { requirePermission, type RestoActor } from '../tenant/service.js';

/** Lo único que una clave puede autorizar. Nada de ajustes, equipo ni información sensible. */
const APPROVABLE: readonly RestoPermission[] = ['orders:cancel', 'discounts:apply'];
const MAX_FAILURES = 5;
const LOCK_MINUTES = 15;

export const pinSchema = z.object({
    pin: z.string().regex(/^\d{4,6}$/, 'Usa entre 4 y 6 números.')
        .refine((pin) => !/^(\d)\1+$/.test(pin) && !'0123456789'.includes(pin) && !'9876543210'.includes(pin), 'Es muy fácil de adivinar. Elige otra.'),
});

export type ApprovalsDto = { mine: boolean; people: string[] };

const derive = (pin: string, salt: Buffer) => new Promise<Buffer>((resolve, reject) => scrypt(pin, salt, 32, (error, key) => (error ? reject(error) : resolve(key))));

async function hashPin(pin: string): Promise<string> {
    const salt = randomBytes(16);
    return `${salt.toString('base64url')}.${(await derive(pin, salt)).toString('base64url')}`;
}
async function matches(pin: string, stored: string): Promise<boolean> {
    const [salt, hash] = stored.split('.').map((part) => Buffer.from(part, 'base64url'));
    return timingSafeEqual(await derive(pin, salt), hash);
}

/** Claves vigentes: quien deja de administrar deja de autorizar, sin borrar nada. */
const activePins = (dbOrTx: any, businessId: string): Promise<Array<{ userId: string; name: string | null; pinHash: string }>> => dbOrTx
    .select({ userId: restoApprovalPins.userId, name: users.name, pinHash: restoApprovalPins.pinHash }).from(restoApprovalPins)
    .innerJoin(accountUsers, and(eq(accountUsers.accountId, restoApprovalPins.accountId), eq(accountUsers.userId, restoApprovalPins.userId), inArray(accountUsers.role, ['owner', 'admin'])))
    .innerJoin(users, eq(users.id, restoApprovalPins.userId))
    .where(and(eq(restoApprovalPins.accountId, businessId), isNotNull(restoApprovalPins.pinHash))).orderBy(asc(users.name), asc(users.id));

export async function getApprovals(db: any, actor: RestoActor): Promise<ApprovalsDto> {
    const pins = await activePins(db, actor.businessId);
    return { mine: pins.some((pin) => pin.userId === actor.userId), people: pins.map((pin) => pin.name || 'Sin nombre') };
}

export async function setPinCommand(tx: any, actor: RestoActor, pin: string): Promise<void> {
    requirePermission(actor, 'team:manage');
    // De a uno por negocio: dos personas no pueden quedar con la misma clave.
    await tx.select({ id: accounts.id }).from(accounts).where(eq(accounts.id, actor.businessId)).for('update');
    for (const other of await activePins(tx, actor.businessId)) {
        if (other.userId !== actor.userId && await matches(pin, other.pinHash)) throw new DomainError('validation', 'Elige otra clave.', { fieldErrors: { pin: 'Elige otra clave.' } });
    }
    const pinHash = await hashPin(pin);
    await tx.insert(restoApprovalPins).values({ accountId: actor.businessId, userId: actor.userId, pinHash })
        .onConflictDoUpdate({ target: [restoApprovalPins.accountId, restoApprovalPins.userId], set: { pinHash, updatedAt: new Date() } });
}

export async function clearPinCommand(db: any, actor: RestoActor): Promise<void> {
    requirePermission(actor, 'team:manage');
    await db.update(restoApprovalPins).set({ pinHash: null, updatedAt: new Date() }).where(and(eq(restoApprovalPins.accountId, actor.businessId), eq(restoApprovalPins.userId, actor.userId)));
}

/**
 * Comprueba la clave antes de la acción y en su propia transacción: si falla, el intento queda contado
 * aunque la acción no ocurra. Devuelve cómo actúa la persona una vez autorizada.
 */
export async function approvalActor(db: any, actor: RestoActor, pin: string, now = new Date()): Promise<(own: RestoActor) => RestoActor> {
    if (APPROVABLE.every((permission) => actor.permissions.includes(permission))) return (own) => own;
    const result = await db.transaction(async (tx: any): Promise<{ approver: string } | { error: DomainError }> => {
        const mine = and(eq(restoApprovalPins.accountId, actor.businessId), eq(restoApprovalPins.userId, actor.userId));
        await tx.insert(restoApprovalPins).values({ accountId: actor.businessId, userId: actor.userId }).onConflictDoNothing();
        const [attempts]: Array<typeof restoApprovalPins.$inferSelect> = await tx.select().from(restoApprovalPins).where(mine).limit(1).for('update');
        if (attempts.lockedUntil && attempts.lockedUntil > now) {
            const minutes = Math.ceil((attempts.lockedUntil.getTime() - now.getTime()) / 60_000);
            return { error: new DomainError('precondition_failed', `Demasiados intentos. Prueba de nuevo en ${minutes} ${minutes === 1 ? 'minuto' : 'minutos'}.`, { reason: 'pin_locked' }) };
        }
        for (const candidate of /^\d{4,6}$/.test(pin) ? await activePins(tx, actor.businessId) : []) {
            if (!await matches(pin, candidate.pinHash)) continue;
            await tx.update(restoApprovalPins).set({ failedCount: 0, lockedUntil: null }).where(mine);
            return { approver: candidate.userId };
        }
        const failed = attempts.failedCount + 1;
        const locked = failed >= MAX_FAILURES;
        await tx.update(restoApprovalPins).set({ failedCount: locked ? 0 : failed, lockedUntil: locked ? new Date(now.getTime() + LOCK_MINUTES * 60_000) : null }).where(mine);
        return { error: new DomainError('forbidden', locked ? `Demasiados intentos. Prueba de nuevo en ${LOCK_MINUTES} minutos.` : 'Esa clave no es correcta.', { reason: locked ? 'pin_locked' : 'pin_wrong' }) };
    });
    if ('error' in result) throw result.error;
    return (own) => {
        // Pudo cambiar de negocio entre la clave y la acción.
        if (own.businessId !== actor.businessId) throw new DomainError('forbidden', 'Vuelve a pedir la autorización.');
        return { ...own, permissions: [...new Set([...own.permissions, ...APPROVABLE])], approvedBy: result.approver };
    };
}
