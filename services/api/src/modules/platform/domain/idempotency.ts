import { createHash } from 'node:crypto';
import { and, eq } from 'drizzle-orm';
import { platformIdempotencyKeys } from '../../../db/schema/platform-domain.js';
import { DomainError } from './errors.js';

/**
 * Idempotencia de commands (ADR-010). La clave se reserva en la MISMA transacción
 * que el command: si el command falla, se revierte también la reserva y el
 * cliente puede reintentar. Un duplicado concurrente espera el commit del
 * primero (índice único) y recibe la respuesta guardada.
 */
export const IDEMPOTENCY_KEY_RE = /^[A-Za-z0-9_.:-]{8,200}$/;

export function normalizeIdempotencyKey(raw: string | null | undefined): string | null {
    const value = raw?.trim();
    if (!value) return null;
    if (!IDEMPOTENCY_KEY_RE.test(value)) {
        throw new DomainError('validation', 'Idempotency-Key inválida: usa entre 8 y 200 caracteres alfanuméricos.');
    }
    return value;
}

/** Serialización estable (claves ordenadas) para comparar cuerpos equivalentes. */
export function stableStringify(value: unknown): string {
    if (value === null || typeof value !== 'object') return JSON.stringify(value ?? null);
    if (Array.isArray(value)) return `[${value.map(stableStringify).join(',')}]`;
    const entries = Object.entries(value as Record<string, unknown>)
        .filter(([, v]) => v !== undefined)
        .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
    return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${stableStringify(v)}`).join(',')}}`;
}

export function hashRequest(input: unknown): string {
    return createHash('sha256').update(stableStringify(input)).digest('hex');
}

export type CommandResult<T> = { status: number; body: T };

export type IdempotentOutcome<T> = CommandResult<T> & { replayed: boolean };

/**
 * Ejecuta `execute` dentro de una transacción. Con `key`, la respuesta queda
 * asociada a (scope, key) y un reintento con el mismo cuerpo la recibe sin
 * volver a ejecutar; con otro cuerpo responde `idempotency_conflict`.
 */
export async function runIdempotentCommand<T>(
    db: any,
    input: { scope: string; key: string | null; request: unknown },
    execute: (tx: any) => Promise<CommandResult<T>>,
): Promise<IdempotentOutcome<T>> {
    if (!input.key) {
        const result = await db.transaction((tx: any) => execute(tx));
        return { ...result, replayed: false };
    }
    const requestHash = hashRequest(input.request);
    const key = input.key;

    return db.transaction(async (tx: any) => {
        // Reserva: si otra transacción tiene la misma clave sin confirmar, este
        // INSERT espera; tras su commit, ON CONFLICT no inserta y leemos su respuesta.
        const reserved = await tx.insert(platformIdempotencyKeys)
            .values({ scope: input.scope, key, requestHash, responseStatus: 0, responseBody: {} })
            .onConflictDoNothing()
            .returning({ id: platformIdempotencyKeys.id });

        if (reserved.length === 0) {
            const [existing] = await tx.select().from(platformIdempotencyKeys)
                .where(and(eq(platformIdempotencyKeys.scope, input.scope), eq(platformIdempotencyKeys.key, key)))
                .limit(1);
            if (!existing) throw new DomainError('idempotency_in_progress', 'La operación sigue en curso. Reintenta en un momento.');
            if (existing.requestHash !== requestHash) {
                throw new DomainError('idempotency_conflict', 'Esta Idempotency-Key ya se usó con otros datos.');
            }
            if (existing.responseStatus === 0) {
                throw new DomainError('idempotency_in_progress', 'La operación sigue en curso. Reintenta en un momento.');
            }
            return { status: existing.responseStatus, body: existing.responseBody as T, replayed: true };
        }

        const result = await execute(tx);
        await tx.update(platformIdempotencyKeys)
            .set({ responseStatus: result.status, responseBody: result.body as Record<string, unknown> })
            .where(eq(platformIdempotencyKeys.id, reserved[0].id));
        return { ...result, replayed: false };
    });
}
