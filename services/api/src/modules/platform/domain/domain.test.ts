import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { DomainError, resolveErrorResponse } from './errors.js';
import { buildEvent, defineEvent, resolveCausationId, resolveCorrelationId } from './events.js';
import { hashRequest, normalizeIdempotencyKey, stableStringify } from './idempotency.js';
import { nextBackoffMs, rowToEnvelope } from './outbox.js';

const sampleEvent = defineEvent('sample.created', 1, 'sample', z.object({ name: z.string().min(1) }));
const context = {
    actor: { type: 'user' as const, id: '11111111-1111-4111-8111-111111111111' },
    vertical: 'resto',
    businessId: '22222222-2222-4222-8222-222222222222',
    locationId: null,
    correlationId: '33333333-3333-4333-8333-333333333333',
    causationId: null,
};

describe('domain events', () => {
    it('exige tipos `dominio.accion` y versiones enteras positivas', () => {
        expect(() => defineEvent('Created', 1, 'x', z.object({}))).toThrow();
        expect(() => defineEvent('x.created', 0, 'x', z.object({}))).toThrow();
    });

    it('arma el envelope con correlación, versión y payload validado', () => {
        const event = buildEvent(sampleEvent, context, { aggregateId: '44444444-4444-4444-8444-444444444444', payload: { name: 'Café' } });
        expect(event.type).toBe('sample.created');
        expect(event.version).toBe(1);
        expect(event.correlationId).toBe(context.correlationId);
        expect(event.aggregateType).toBe('sample');
        expect(event.id).toMatch(/^[0-9a-f-]{36}$/);
    });

    it('rechaza payloads que no cumplen el contrato', () => {
        expect(() => buildEvent(sampleEvent, context, { aggregateId: 'a', payload: { name: '' } })).toThrow(DomainError);
    });

    it('acepta correlation/causation ids válidos y genera uno nuevo si no lo son', () => {
        expect(resolveCorrelationId(context.correlationId)).toBe(context.correlationId);
        expect(resolveCorrelationId('no-es-uuid')).not.toBe('no-es-uuid');
        expect(resolveCausationId('basura')).toBeNull();
    });

    it('reconstruye el envelope desde una fila del outbox', () => {
        const envelope = rowToEnvelope({
            seq: 1, eventId: 'e', type: 'sample.created', version: 1, occurredAt: new Date(0), vertical: 'resto',
            businessId: 'b', locationId: null, aggregateType: 'sample', aggregateId: 'a', actorType: 'user', actorId: 'u',
            correlationId: 'c', causationId: null, payload: { name: 'x' }, publishedAt: null, attempts: 0, lastError: null, nextAttemptAt: null,
        });
        expect(envelope.actor).toEqual({ type: 'user', id: 'u' });
    });
});

describe('idempotencia', () => {
    it('serializa de forma estable sin importar el orden de las claves', () => {
        expect(stableStringify({ b: 1, a: { d: 2, c: [3, { f: 1, e: 0 }] } }))
            .toBe(stableStringify({ a: { c: [3, { e: 0, f: 1 }], d: 2 }, b: 1 }));
        expect(hashRequest({ a: 1, b: undefined })).toBe(hashRequest({ a: 1 }));
        expect(hashRequest({ a: 1 })).not.toBe(hashRequest({ a: 2 }));
    });

    it('valida el formato de la Idempotency-Key', () => {
        expect(normalizeIdempotencyKey(undefined)).toBeNull();
        expect(normalizeIdempotencyKey('  pos-2026-12-05-0001 ')).toBe('pos-2026-12-05-0001');
        expect(() => normalizeIdempotencyKey('corta')).toThrow(DomainError);
        expect(() => normalizeIdempotencyKey('con espacios inválidos')).toThrow(DomainError);
    });
});

describe('errores', () => {
    it('mapea códigos de dominio a HTTP', () => {
        expect(resolveErrorResponse(new DomainError('version_conflict', 'x')).status).toBe(409);
        expect(resolveErrorResponse(new DomainError('idempotency_conflict', 'x')).status).toBe(422);
        expect(resolveErrorResponse(new DomainError('forbidden', 'x')).status).toBe(403);
    });

    it('no filtra detalles de errores inesperados', () => {
        const response = resolveErrorResponse(new Error('password=secreto'));
        expect(response.status).toBe(500);
        expect(JSON.stringify(response.body)).not.toContain('secreto');
    });
});

describe('outbox', () => {
    it('aplica backoff exponencial con tope', () => {
        expect(nextBackoffMs(1)).toBe(1000);
        expect(nextBackoffMs(3)).toBe(4000);
        expect(nextBackoffMs(30)).toBe(5 * 60_000);
    });
});
