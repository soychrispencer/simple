import { createReadStream } from 'node:fs';
import fs from 'node:fs/promises';
import path from 'node:path';
import { Readable } from 'node:stream';
import {
    DeleteObjectCommand,
    GetObjectCommand,
    HeadObjectCommand,
    PutObjectCommand,
    type S3Client,
} from '@aws-sdk/client-s3';
import { logger } from '@simple/logger';
import { getPrivateR2S3Client } from '../../media/s3-clients.js';

/**
 * Dónde viven los bytes del contenido de SimpleFans. El adaptador de medios procesa
 * (comprime, genera vistas previas) y delega aquí solo guardar y leer.
 *
 * - `local`: disco del servidor (`uploads/fans-vault`). Solo para desarrollo: en un
 *   contenedor se pierde en cada despliegue si no hay volumen persistente.
 * - `r2`: bucket privado de Cloudflare R2. Nada es público; todo se sirve por la API
 *   con permisos y tokens firmados.
 */
export type FansBlobRange = {
    stream: ReadableStream<Uint8Array>;
    sizeBytes: number;
    start: number;
    end: number;
    chunkLength: number;
};

export interface FansBlobStore {
    readonly kind: 'local' | 'r2';
    put(key: string, buffer: Buffer, contentType: string): Promise<void>;
    get(key: string): Promise<Buffer | null>;
    getRange(key: string, range?: { start: number; end?: number }): Promise<FansBlobRange | null>;
    delete(key: string): Promise<void>;
}

/** Las claves vienen de la base de datos: se normalizan para no salir de la carpeta. */
export function normalizeFansBlobKey(key: string): string | null {
    const normalized = path.posix.normalize(key.replace(/\\/g, '/')).replace(/^\/+/, '');
    if (!normalized || normalized === '.' || normalized.startsWith('..')) return null;
    return normalized;
}

function resolveRange(sizeBytes: number, range?: { start: number; end?: number }) {
    const start = Math.max(0, Math.min(sizeBytes - 1, range?.start ?? 0));
    const end = range?.end !== undefined
        ? Math.max(start, Math.min(sizeBytes - 1, range.end))
        : sizeBytes - 1;
    return { start, end };
}

function emptyRange(): FansBlobRange {
    return {
        stream: new ReadableStream({ start(controller) { controller.close(); } }),
        sizeBytes: 0,
        start: 0,
        end: 0,
        chunkLength: 0,
    };
}

export class LocalFansBlobStore implements FansBlobStore {
    readonly kind = 'local' as const;

    constructor(private readonly root = path.resolve(process.cwd(), 'uploads', 'fans-vault')) {}

    private resolve(key: string): string | null {
        const normalized = normalizeFansBlobKey(key);
        if (!normalized) return null;
        const full = path.join(this.root, normalized);
        return full.startsWith(this.root) ? full : null;
    }

    async put(key: string, buffer: Buffer): Promise<void> {
        const full = this.resolve(key);
        if (!full) throw new Error('Clave de archivo no válida.');
        await fs.mkdir(path.dirname(full), { recursive: true });
        await fs.writeFile(full, buffer);
    }

    async get(key: string): Promise<Buffer | null> {
        const full = this.resolve(key);
        if (!full) return null;
        return fs.readFile(full).catch(() => null);
    }

    async getRange(key: string, range?: { start: number; end?: number }): Promise<FansBlobRange | null> {
        const full = this.resolve(key);
        if (!full) return null;
        try {
            const stat = await fs.stat(full);
            if (stat.size <= 0) return emptyRange();
            const { start, end } = resolveRange(stat.size, range);
            const stream = Readable.toWeb(createReadStream(full, { start, end })) as unknown as ReadableStream<Uint8Array>;
            return { stream, sizeBytes: stat.size, start, end, chunkLength: end - start + 1 };
        } catch {
            return null;
        }
    }

    async delete(key: string): Promise<void> {
        const full = this.resolve(key);
        if (full) await fs.unlink(full).catch(() => {});
    }
}

export class R2FansBlobStore implements FansBlobStore {
    readonly kind = 'r2' as const;

    constructor(
        private readonly client: S3Client,
        private readonly bucket: string,
        private readonly prefix = 'fans-vault/',
    ) {}

    private objectKey(key: string): string | null {
        const normalized = normalizeFansBlobKey(key);
        return normalized ? `${this.prefix}${normalized}` : null;
    }

    async put(key: string, buffer: Buffer, contentType: string): Promise<void> {
        const objectKey = this.objectKey(key);
        if (!objectKey) throw new Error('Clave de archivo no válida.');
        await this.client.send(new PutObjectCommand({
            Bucket: this.bucket,
            Key: objectKey,
            Body: buffer,
            ContentType: contentType || 'application/octet-stream',
            ContentLength: buffer.byteLength,
        }));
    }

    async get(key: string): Promise<Buffer | null> {
        const objectKey = this.objectKey(key);
        if (!objectKey) return null;
        try {
            const res = await this.client.send(new GetObjectCommand({ Bucket: this.bucket, Key: objectKey }));
            if (!res.Body) return null;
            return Buffer.from(await res.Body.transformToByteArray());
        } catch (error) {
            if (!isNotFound(error)) logger.warn('[SimpleFans] No se pudo leer de R2', { key: objectKey, error: String(error) });
            return null;
        }
    }

    async getRange(key: string, range?: { start: number; end?: number }): Promise<FansBlobRange | null> {
        const objectKey = this.objectKey(key);
        if (!objectKey) return null;
        try {
            const head = await this.client.send(new HeadObjectCommand({ Bucket: this.bucket, Key: objectKey }));
            const sizeBytes = Number(head.ContentLength ?? 0);
            if (sizeBytes <= 0) return emptyRange();
            const { start, end } = resolveRange(sizeBytes, range);
            const res = await this.client.send(new GetObjectCommand({
                Bucket: this.bucket,
                Key: objectKey,
                Range: `bytes=${start}-${end}`,
            }));
            if (!res.Body) return null;
            return {
                stream: res.Body.transformToWebStream() as ReadableStream<Uint8Array>,
                sizeBytes,
                start,
                end,
                chunkLength: end - start + 1,
            };
        } catch (error) {
            if (!isNotFound(error)) logger.warn('[SimpleFans] No se pudo leer de R2', { key: objectKey, error: String(error) });
            return null;
        }
    }

    async delete(key: string): Promise<void> {
        const objectKey = this.objectKey(key);
        if (!objectKey) return;
        await this.client.send(new DeleteObjectCommand({ Bucket: this.bucket, Key: objectKey })).catch((error) => {
            logger.warn('[SimpleFans] No se pudo borrar de R2', { key: objectKey, error: String(error) });
        });
    }
}

function isNotFound(error: unknown): boolean {
    const e = error as { name?: string; $metadata?: { httpStatusCode?: number } } | null;
    return e?.name === 'NoSuchKey' || e?.name === 'NotFound' || e?.$metadata?.httpStatusCode === 404;
}

/** Bucket privado de SimpleFans: el propio si está definido, si no el privado general. */
export function resolveFansR2Bucket(env: NodeJS.ProcessEnv = process.env): string {
    return (env.FANS_R2_BUCKET_NAME || env.CLOUDFLARE_R2_PRIVATE_BUCKET_NAME || '').trim();
}

let cachedStore: FansBlobStore | null = null;

/**
 * Elige el almacenamiento según `FANS_MEDIA_STORAGE` (`r2` | `local`).
 * Sin valor: R2 si hay bucket y credenciales; si no, disco local.
 * En producción sin R2 se registra un error: el contenido se perdería al redeplegar.
 */
export function resolveFansBlobStore(env: NodeJS.ProcessEnv = process.env): FansBlobStore {
    if (cachedStore) return cachedStore;
    const wanted = (env.FANS_MEDIA_STORAGE || '').trim().toLowerCase();
    const bucket = resolveFansR2Bucket(env);
    const client = wanted === 'local' ? null : (bucket ? getPrivateR2S3Client() : null);

    if (client && bucket) {
        cachedStore = new R2FansBlobStore(client, bucket);
        logger.info('[SimpleFans] Contenido guardado en R2', { bucket });
    } else {
        if (wanted === 'r2') {
            logger.error('[SimpleFans] FANS_MEDIA_STORAGE=r2 pero falta el bucket o las credenciales de R2; se usa el disco local.');
        } else if (env.NODE_ENV === 'production' && wanted !== 'local') {
            logger.error('[SimpleFans] Producción sin R2: el contenido se guarda en el disco del servidor y se puede perder al redeplegar.');
        }
        cachedStore = new LocalFansBlobStore();
    }
    return cachedStore;
}
