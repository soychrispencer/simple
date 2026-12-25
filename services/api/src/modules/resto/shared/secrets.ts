import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';

/** Credenciales de terceros (Mercado Pago, Uber, OpenFactura) cifradas en la base con AES-256-GCM. */
const PREFIX = 'enc1.';

function encryptionKey(): Buffer {
    const secret = (process.env.RESTO_CREDENTIALS_KEY || process.env.SESSION_SECRET || '').trim();
    if (!secret && process.env.NODE_ENV === 'production') throw new Error('Falta RESTO_CREDENTIALS_KEY o SESSION_SECRET.');
    return createHash('sha256').update(`simpleresto:credentials:${secret || 'solo-desarrollo'}`).digest();
}

export function sealSecret(value: string): string {
    const iv = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', encryptionKey(), iv);
    const data = Buffer.concat([cipher.update(value, 'utf8'), cipher.final()]);
    return PREFIX + [iv, cipher.getAuthTag(), data].map((part) => part.toString('base64url')).join('.');
}

/** Lo guardado antes del cifrado no lleva prefijo y se lee tal cual; se cifra la próxima vez que se guarde. */
export function openSecret(value: string): string {
    if (!value.startsWith(PREFIX)) return value;
    const [iv, tag, data] = value.slice(PREFIX.length).split('.').map((part) => Buffer.from(part, 'base64url'));
    const decipher = createDecipheriv('aes-256-gcm', encryptionKey(), iv);
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(data), decipher.final()]).toString('utf8');
}

export const sealOptional = (value: string | null | undefined): string | null => (value ? sealSecret(value) : null);
export const openOptional = (value: string | null): string | null => (value ? openSecret(value) : null);
