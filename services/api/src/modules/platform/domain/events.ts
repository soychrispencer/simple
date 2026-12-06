import { randomUUID } from 'node:crypto';
import type { z } from 'zod';
import { DomainError } from './errors.js';

/**
 * Domain events versionados (ADR-012/013): `type` estable en inglés
 * (`order.completed`), `version` entera, payload validado con Zod por versión.
 */
export type EventActor =
    | { type: 'user'; id: string }
    | { type: 'system'; id?: null }
    | { type: 'public'; id?: null };

export type DomainEventEnvelope<TPayload = unknown> = {
    id: string;
    type: string;
    version: number;
    occurredAt: Date;
    vertical: string;
    businessId: string;
    locationId: string | null;
    aggregateType: string;
    aggregateId: string;
    actor: EventActor;
    correlationId: string;
    causationId: string | null;
    payload: TPayload;
};

export type EventDefinition<TType extends string, TSchema extends z.ZodTypeAny> = {
    type: TType;
    version: number;
    aggregateType: string;
    schema: TSchema;
};

export function defineEvent<TType extends string, TSchema extends z.ZodTypeAny>(
    type: TType,
    version: number,
    aggregateType: string,
    schema: TSchema,
): EventDefinition<TType, TSchema> {
    if (!/^[a-z_]+(\.[a-z_]+)+$/.test(type)) throw new Error(`Tipo de evento inválido: ${type}`);
    if (!Number.isInteger(version) || version < 1) throw new Error(`Versión inválida para ${type}`);
    return { type, version, aggregateType, schema };
}

/** Contexto de un command: quién actúa y a qué cadena causal pertenece. */
export type CommandContext = {
    actor: EventActor;
    vertical: string;
    businessId: string;
    locationId: string | null;
    correlationId: string;
    causationId: string | null;
    now?: Date;
};

export function buildEvent<TType extends string, TSchema extends z.ZodTypeAny>(
    definition: EventDefinition<TType, TSchema>,
    context: CommandContext,
    input: { aggregateId: string; payload: z.input<TSchema>; locationId?: string | null },
): DomainEventEnvelope<z.output<TSchema>> {
    const parsed = definition.schema.safeParse(input.payload);
    if (!parsed.success) {
        // Un payload inválido es un bug del emisor, no un error del usuario.
        throw new DomainError('internal', `Payload inválido para ${definition.type}@${definition.version}`, {
            issues: parsed.error.issues.map((issue) => issue.message),
        });
    }
    return {
        id: randomUUID(),
        type: definition.type,
        version: definition.version,
        occurredAt: context.now ?? new Date(),
        vertical: context.vertical,
        businessId: context.businessId,
        locationId: input.locationId === undefined ? context.locationId : input.locationId,
        aggregateType: definition.aggregateType,
        aggregateId: input.aggregateId,
        actor: context.actor,
        correlationId: context.correlationId,
        causationId: context.causationId,
        payload: parsed.data,
    };
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/** Usa el `X-Correlation-Id` recibido si es un UUID válido; si no, genera uno nuevo. */
export function resolveCorrelationId(raw: string | null | undefined): string {
    const value = raw?.trim();
    return value && UUID_RE.test(value) ? value.toLowerCase() : randomUUID();
}

export function resolveCausationId(raw: string | null | undefined): string | null {
    const value = raw?.trim();
    return value && UUID_RE.test(value) ? value.toLowerCase() : null;
}
