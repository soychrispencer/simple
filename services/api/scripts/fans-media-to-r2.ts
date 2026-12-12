#!/usr/bin/env tsx
/**
 * Copia a R2 el contenido de SimpleFans que hoy está en el disco del servidor
 * (`uploads/fans-vault`). Las claves no cambian, así que la base de datos no se toca:
 * una vez copiado y con R2 activo, la API lee todo desde el bucket.
 *
 * Es idempotente: salta los archivos que ya están en R2 con el mismo tamaño.
 * No borra nada del disco local.
 *
 * Requiere las variables de R2 (cuenta, credenciales y FANS_R2_BUCKET_NAME o
 * CLOUDFLARE_R2_PRIVATE_BUCKET_NAME).
 *
 * Ejecutar desde services/api:
 *   pnpm.cmd exec tsx scripts/fans-media-to-r2.ts            (solo cuenta, no sube)
 *   pnpm.cmd exec tsx scripts/fans-media-to-r2.ts --subir    (sube lo que falte)
 */
import fs from 'node:fs/promises';
import path from 'node:path';
import { HeadObjectCommand } from '@aws-sdk/client-s3';
import { getPrivateR2S3Client } from '../src/modules/media/s3-clients.js';
import { R2FansBlobStore, resolveFansR2Bucket } from '../src/modules/fans/adapters/fans-blob-store.js';

const ROOT = path.resolve(process.cwd(), 'uploads', 'fans-vault');
const upload = process.argv.includes('--subir');

const MIME: Record<string, string> = {
    '.webp': 'image/webp',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.png': 'image/png',
    '.gif': 'image/gif',
    '.mp4': 'video/mp4',
    '.mov': 'video/quicktime',
    '.webm': 'video/webm',
    '.mp3': 'audio/mpeg',
    '.m4a': 'audio/mp4',
    '.ogg': 'audio/ogg',
};

async function* walk(dir: string): AsyncGenerator<string> {
    for (const entry of await fs.readdir(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) yield* walk(full);
        else if (entry.isFile()) yield full;
    }
}

async function main() {
    const bucket = resolveFansR2Bucket();
    const client = getPrivateR2S3Client();
    if (!bucket || !client) {
        console.error('Faltan las variables de R2 (bucket o credenciales).');
        process.exit(1);
    }
    const exists = await fs.stat(ROOT).then(() => true).catch(() => false);
    if (!exists) {
        console.log(`No hay contenido local en ${ROOT}. Nada que copiar.`);
        return;
    }

    const store = new R2FansBlobStore(client, bucket);
    let pending = 0;
    let skipped = 0;
    let uploaded = 0;
    let bytes = 0;

    for await (const file of walk(ROOT)) {
        const key = path.relative(ROOT, file).split(path.sep).join('/');
        const size = (await fs.stat(file)).size;
        const remote = await client.send(new HeadObjectCommand({ Bucket: bucket, Key: `fans-vault/${key}` })).catch(() => null);
        if (remote && Number(remote.ContentLength) === size) {
            skipped += 1;
            continue;
        }
        pending += 1;
        bytes += size;
        if (upload) {
            await store.put(key, await fs.readFile(file), MIME[path.extname(file).toLowerCase()] ?? 'application/octet-stream');
            uploaded += 1;
            if (uploaded % 50 === 0) console.log(`  ${uploaded} subidos…`);
        }
    }

    const mb = (bytes / 1024 / 1024).toFixed(1);
    console.log(`Ya en R2: ${skipped}. Faltan: ${pending} (${mb} MB).`);
    if (upload) console.log(`Subidos: ${uploaded}.`);
    else if (pending > 0) console.log('Vuelve a ejecutar con --subir para copiarlos.');
}

main().catch((error) => {
    console.error(error);
    process.exit(1);
});
