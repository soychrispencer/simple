import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import type { Context } from 'hono';
import { db } from '../../db/index.js';
import { ticketAuditLogs } from '../../db/schema/tickets.js';

export class TicketDomainError extends Error {
    statusCode: number;
    code: string;

    constructor(message: string, code = 'TICKETS_ERROR', statusCode = 400) {
        super(message);
        this.name = 'TicketDomainError';
        this.code = code;
        this.statusCode = statusCode;
    }
}

function getTicketsSecret(): string {
    const raw = (process.env.TICKETS_QR_SECRET || process.env.SESSION_SECRET || '').trim();
    if (!raw) {
        if (process.env.NODE_ENV === 'production') {
            throw new Error('TICKETS_QR_SECRET or SESSION_SECRET is required in production');
        }
        return 'simple_dev_tickets_qr_secret_local_only';
    }
    return raw;
}

function getEncryptionKey(): Buffer {
    return createHash('sha256').update(`simpletickets:aes:${getTicketsSecret()}`).digest();
}

export function hashOpaqueToken(rawToken: string): string {
    return createHash('sha256').update(rawToken).digest('hex');
}

export function generateOpaqueToken(byteLength = 32): string {
    return randomBytes(byteLength).toString('base64url');
}

export function generatePublicCode(prefix: string): string {
    const suffix = randomBytes(5).toString('hex').toUpperCase();
    return `${prefix}-${suffix}`;
}

export function computeOrderAccessToken(orderId: string, secretNonce: string): string {
    return createHmac('sha256', getTicketsSecret())
        .update(`order-access:${orderId}:${secretNonce}`)
        .digest('base64url');
}

export function verifyOrderAccessToken(orderId: string, secretNonce: string, supplied: string): boolean {
    if (!supplied || !secretNonce) return false;
    const expected = computeOrderAccessToken(orderId, secretNonce);
    const a = Buffer.from(expected, 'utf8');
    const b = Buffer.from(supplied.trim(), 'utf8');
    if (a.length !== b.length) return false;
    return timingSafeEqual(a, b);
}

/**
 * Cifra un token opaco para poder reconstruir el QR en reenvíos o descarga PDF
 * sin almacenar el token en texto plano ni incluir PII en el QR.
 */
export function encryptTicketQrSecret(plainToken: string): string {
    const iv = randomBytes(12);
    const key = getEncryptionKey();
    const cipher = createCipheriv('aes-256-gcm', key, iv);
    const encrypted = Buffer.concat([cipher.update(plainToken, 'utf8'), cipher.final()]);
    const tag = cipher.getAuthTag();
    return `${iv.toString('base64url')}.${tag.toString('base64url')}.${encrypted.toString('base64url')}`;
}

export function decryptTicketQrSecret(ciphertext: string): string | null {
    const parts = ciphertext.split('.');
    if (parts.length !== 3) return null;
    try {
        const iv = Buffer.from(parts[0]!, 'base64url');
        const tag = Buffer.from(parts[1]!, 'base64url');
        const data = Buffer.from(parts[2]!, 'base64url');
        const decipher = createDecipheriv('aes-256-gcm', getEncryptionKey(), iv);
        decipher.setAuthTag(tag);
        return Buffer.concat([decipher.update(data), decipher.final()]).toString('utf8');
    } catch {
        return null;
    }
}

export function buildQrPayload(rawToken: string): string {
    return `ST1.${rawToken}`;
}

export function parseQrPayload(input: string): { kind: 'token'; rawToken: string } | { kind: 'code'; publicCode: string } | null {
    const trimmed = input.trim();
    if (!trimmed) return null;
    if (trimmed.startsWith('ST1.')) {
        const rawToken = trimmed.slice(4).trim();
        return rawToken ? { kind: 'token', rawToken } : null;
    }
    if (/^ST-[A-Z0-9]{6,20}$/i.test(trimmed)) {
        return { kind: 'code', publicCode: trimmed.toUpperCase() };
    }
    return { kind: 'token', rawToken: trimmed };
}

export function slugifyTicketText(value: string, fallback = 'evento'): string {
    const normalized = value
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, 72);
    return normalized || fallback;
}

export function resolveTicketsAppOrigin(): string {
    const configured = (process.env.TICKETS_APP_URL || process.env.MERCADO_PAGO_PUBLIC_ORIGIN_TICKETS || '').trim();
    return (configured || 'http://localhost:3006').replace(/\/+$/, '');
}

export function formatClp(amount: number): string {
    return new Intl.NumberFormat('es-CL', {
        style: 'currency',
        currency: 'CLP',
        maximumFractionDigits: 0,
    }).format(amount);
}

export function formatEventDateCl(isoOrDate: Date | string, timezone = 'America/Santiago'): string {
    const date = isoOrDate instanceof Date ? isoOrDate : new Date(isoOrDate);
    if (Number.isNaN(date.getTime())) return '';
    return new Intl.DateTimeFormat('es-CL', {
        dateStyle: 'full',
        timeStyle: 'short',
        timeZone: timezone || 'America/Santiago',
    }).format(date);
}

export function extractRequestMeta(c?: Context): { ipAddress: string | null; userAgent: string | null } {
    if (!c) return { ipAddress: null, userAgent: null };
    const xff = c.req.header('x-forwarded-for');
    const real = c.req.header('x-real-ip');
    const ipAddress = (xff ? xff.split(',')[0] : real)?.trim().slice(0, 64) || null;
    const userAgent = c.req.header('user-agent')?.slice(0, 500) || null;
    return { ipAddress, userAgent };
}

export async function logTicketAudit(input: {
    accountId?: string | null;
    eventId?: string | null;
    actorUserId?: string | null;
    entityType: string;
    entityId: string;
    action: string;
    metadata?: Record<string, unknown>;
    ctx?: Context;
}): Promise<void> {
    try {
        const { ipAddress, userAgent } = extractRequestMeta(input.ctx);
        await db.insert(ticketAuditLogs).values({
            accountId: input.accountId ?? null,
            eventId: input.eventId ?? null,
            actorUserId: input.actorUserId ?? null,
            entityType: input.entityType,
            entityId: input.entityId,
            action: input.action,
            metadata: input.metadata ?? {},
            ipAddress,
            userAgent,
        });
    } catch (error) {
        console.error('[tickets-audit] failed to record audit event', error);
    }
}
