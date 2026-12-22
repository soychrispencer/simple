import type { Context } from 'hono';
import { z } from 'zod';
import { DomainError } from '../../platform/domain/errors.js';
import { resolveCausationId, type CommandContext, type DomainEventEnvelope } from '../../platform/domain/events.js';
import { normalizeIdempotencyKey } from '../../platform/domain/idempotency.js';
import { RESTO_VERTICAL, type RestoActor } from '../tenant/service.js';

/** Piezas HTTP comunes del router y de los módulos que registran sus propias rutas. */
export const uuidSchema = z.string().uuid();

export function parseUuid(value: string | undefined, label: string): string {
    const parsed = uuidSchema.safeParse(value);
    if (!parsed.success) throw new DomainError('not_found', `${label} no encontrado.`);
    return parsed.data;
}

export async function readJson(c: Context): Promise<unknown> {
    try {
        return await c.req.json();
    } catch {
        throw new DomainError('validation', 'El cuerpo de la solicitud no es JSON válido.');
    }
}

export function parseBody<T extends z.ZodTypeAny>(schema: T, raw: unknown): z.output<T> {
    const parsed = schema.safeParse(raw);
    if (!parsed.success) {
        const fieldErrors: Record<string, string> = {};
        for (const issue of parsed.error.issues) {
            const path = issue.path.join('.') || '_';
            if (!fieldErrors[path]) fieldErrors[path] = issue.message;
        }
        throw new DomainError('validation', parsed.error.issues[0]?.message ?? 'Datos inválidos.', { fieldErrors });
    }
    return parsed.data;
}

export const correlationOf = (c: Context) => c.get('correlationId' as never) as string;

export function commandContext(c: Context, actor: RestoActor, locationId: string | null): CommandContext {
    return {
        actor: { type: 'user', id: actor.userId },
        vertical: RESTO_VERTICAL,
        businessId: actor.businessId,
        locationId,
        correlationId: correlationOf(c),
        causationId: resolveCausationId(c.req.header('x-causation-id')),
    };
}

/** Repetir sin clave algo que mueve dinero o existencias lo haría dos veces. */
export function requireIdempotencyKey(c: Context): void {
    if (!normalizeIdempotencyKey(c.req.header('idempotency-key'))) throw new DomainError('validation', 'Falta Idempotency-Key.');
}

/** Lo que el router presta a los módulos con rutas propias. */
export type RestoRouteKit = {
    db: any;
    /** Actor con sesión, sin bloquear: para lecturas. */
    readActor: (c: Context) => Promise<RestoActor>;
    runCommand: <T>(
        c: Context,
        input: { scope: string; request: unknown; status?: number },
        execute: (tx: any, actor: RestoActor) => Promise<{ value: T; events: DomainEventEnvelope[] }>,
    ) => Promise<Response>;
    afterCommit: (events: DomainEventEnvelope[]) => void;
};
