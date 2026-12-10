import { describe, expect, it } from 'vitest';
import type { S3Client } from '@aws-sdk/client-s3';
import { normalizeFansBlobKey, R2FansBlobStore, resolveFansR2Bucket } from './fans-blob-store.js';

/** Cliente S3 mínimo en memoria: entiende Put, Get (con Range), Head y Delete. */
function fakeS3() {
    const objects = new Map<string, { body: Buffer; type?: string }>();
    const calls: Array<{ name: string; input: Record<string, unknown> }> = [];
    const client = {
        async send(command: { constructor: { name: string }; input: Record<string, unknown> }) {
            const name = command.constructor.name;
            const input = command.input;
            calls.push({ name, input });
            const key = String(input.Key);
            const obj = objects.get(key);
            if (name === 'PutObjectCommand') {
                objects.set(key, { body: input.Body as Buffer, type: input.ContentType as string });
                return {};
            }
            if (name === 'DeleteObjectCommand') {
                objects.delete(key);
                return {};
            }
            if (!obj) throw Object.assign(new Error('NoSuchKey'), { name: 'NoSuchKey', $metadata: { httpStatusCode: 404 } });
            if (name === 'HeadObjectCommand') return { ContentLength: obj.body.byteLength };
            if (name === 'GetObjectCommand') {
                const match = /^bytes=(\d+)-(\d+)$/.exec(String(input.Range ?? ''));
                const body = match ? obj.body.subarray(Number(match[1]), Number(match[2]) + 1) : obj.body;
                return {
                    Body: {
                        transformToByteArray: async () => new Uint8Array(body),
                        transformToWebStream: () => new Response(new Uint8Array(body)).body,
                    },
                };
            }
            throw new Error(`Comando no simulado: ${name}`);
        },
    };
    return { client: client as unknown as S3Client, objects, calls };
}

describe('almacenamiento de SimpleFans en R2', () => {
    it('guarda bajo fans-vault/ y lee lo mismo', async () => {
        const { client, objects } = fakeS3();
        const store = new R2FansBlobStore(client, 'privado');
        await store.put('perfil/abc.webp', Buffer.from('hola'), 'image/webp');
        expect(objects.has('fans-vault/perfil/abc.webp')).toBe(true);
        expect(objects.get('fans-vault/perfil/abc.webp')?.type).toBe('image/webp');
        expect((await store.get('perfil/abc.webp'))?.toString()).toBe('hola');
    });

    it('devuelve null si el archivo no existe', async () => {
        const { client } = fakeS3();
        const store = new R2FansBlobStore(client, 'privado');
        expect(await store.get('nada.mp4')).toBeNull();
        expect(await store.getRange('nada.mp4')).toBeNull();
    });

    it('sirve rangos para reproducir video', async () => {
        const { client } = fakeS3();
        const store = new R2FansBlobStore(client, 'privado');
        await store.put('p/video.mp4', Buffer.from('0123456789'), 'video/mp4');
        const part = await store.getRange('p/video.mp4', { start: 2, end: 5 });
        expect(part).toMatchObject({ sizeBytes: 10, start: 2, end: 5, chunkLength: 4 });
        expect(await new Response(part!.stream).text()).toBe('2345');

        const tail = await store.getRange('p/video.mp4', { start: 7 });
        expect(tail).toMatchObject({ start: 7, end: 9, chunkLength: 3 });
        const clamped = await store.getRange('p/video.mp4', { start: 3, end: 999 });
        expect(clamped).toMatchObject({ end: 9, chunkLength: 7 });
    });

    it('no permite salir de la carpeta con claves manipuladas', async () => {
        expect(normalizeFansBlobKey('../../secreto')).toBeNull();
        expect(normalizeFansBlobKey('a/../../b')).toBeNull();
        expect(normalizeFansBlobKey('/perfil/x.webp')).toBe('perfil/x.webp');
        expect(normalizeFansBlobKey('perfil\\x.webp')).toBe('perfil/x.webp');
        const { client, calls } = fakeS3();
        const store = new R2FansBlobStore(client, 'privado');
        await expect(store.put('../fuera', Buffer.from('x'), 'text/plain')).rejects.toThrow();
        expect(calls).toHaveLength(0);
    });

    it('usa el bucket propio o, si no hay, el privado general', () => {
        expect(resolveFansR2Bucket({ FANS_R2_BUCKET_NAME: 'fans', CLOUDFLARE_R2_PRIVATE_BUCKET_NAME: 'priv' } as NodeJS.ProcessEnv)).toBe('fans');
        expect(resolveFansR2Bucket({ CLOUDFLARE_R2_PRIVATE_BUCKET_NAME: 'priv' } as NodeJS.ProcessEnv)).toBe('priv');
        expect(resolveFansR2Bucket({} as NodeJS.ProcessEnv)).toBe('');
    });
});
