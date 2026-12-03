import { execFile } from 'node:child_process';
import { createHmac, randomUUID, timingSafeEqual } from 'node:crypto';
import { createReadStream } from 'node:fs';
import fs from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { Readable } from 'node:stream';
import { promisify } from 'node:util';
import sharp from 'sharp';
import { resolveFfmpegPath } from '../../../lib/ffmpeg-path.js';
import type { FansMediaStoragePort } from '../ports.js';

const execFileAsync = promisify(execFile);
const VAULT_ROOT = path.resolve(process.cwd(), 'uploads', 'fans-vault');

export function parseFfmpegDurationSeconds(stderr: string): number | null {
    const match = stderr.match(/Duration:\s*(\d+):(\d+):(\d+(?:\.\d+)?)/);
    if (!match) return null;
    const hours = Number(match[1]) || 0;
    const mins = Number(match[2]) || 0;
    const secs = Number(match[3]) || 0;
    const total = Math.round(hours * 3600 + mins * 60 + secs);
    return total > 0 ? total : null;
}

async function optimizeImageAsset(
    buffer: Buffer,
    mimeType: string,
    purpose: 'avatar' | 'cover' | 'default' = 'default',
): Promise<{ buffer: Buffer; mimeType: string; ext: string } | null> {
    if (mimeType.includes('gif')) return null;
    try {
        let pipeline = sharp(buffer, { failOn: 'none' }).rotate();
        if (purpose === 'avatar') {
            pipeline = pipeline.resize(512, 512, { fit: 'cover', withoutEnlargement: true });
        } else if (purpose === 'cover') {
            pipeline = pipeline.resize(1920, 1080, { fit: 'inside', withoutEnlargement: true });
        } else {
            pipeline = pipeline.resize(2200, 2200, { fit: 'inside', withoutEnlargement: true });
        }
        const optimized = await pipeline.webp({ quality: 85, effort: 4 }).toBuffer();
        if (optimized.byteLength <= 0) return null;
        if (mimeType.includes('webp') && purpose === 'default' && optimized.byteLength >= buffer.byteLength) {
            return { buffer, mimeType: 'image/webp', ext: '.webp' };
        }
        return { buffer: optimized, mimeType: 'image/webp', ext: '.webp' };
    } catch {
        return null;
    }
}

async function optimizeVideoAsset(
    buffer: Buffer,
    originalExt: string,
    needPosterFrame: boolean,
): Promise<{
    buffer: Buffer;
    mimeType: string;
    ext: string;
    durationSeconds: number | null;
    posterBuffer: Buffer | null;
} | null> {
    const ffmpegPath = resolveFfmpegPath();
    if (!ffmpegPath) return null;

    const workDir = path.join(tmpdir(), `simplefans-vid-${randomUUID()}`);
    await fs.mkdir(workDir, { recursive: true });
    const safeExt = /^\.[a-z0-9]{1,8}$/i.test(originalExt) ? originalExt : '.bin';
    const inputPath = path.join(workDir, `input${safeExt}`);
    const outputPath = path.join(workDir, 'output.mp4');
    const posterPath = path.join(workDir, 'poster.png');

    try {
        await fs.writeFile(inputPath, buffer);
        const { stderr } = await execFileAsync(ffmpegPath, [
            '-y',
            '-i',
            inputPath,
            '-vf',
            "scale='min(1280,iw)':'min(1280,ih)':force_original_aspect_ratio=decrease,scale=trunc(iw/2)*2:trunc(ih/2)*2",
            '-c:v',
            'libx264',
            '-preset',
            'fast',
            '-crf',
            '26',
            '-pix_fmt',
            'yuv420p',
            '-c:a',
            'aac',
            '-b:a',
            '96k',
            '-ar',
            '44100',
            '-movflags',
            '+faststart',
            outputPath,
        ], { maxBuffer: 64 * 1024 * 1024 });

        const compressed = await fs.readFile(outputPath);
        if (compressed.byteLength <= 0) return null;

        const isInputMp4 = safeExt.toLowerCase() === '.mp4';
        const shouldAdoptCompressed =
            compressed.byteLength < buffer.byteLength
            || (!isInputMp4 && compressed.byteLength <= Math.round(buffer.byteLength * 1.15));

        let extractedPoster: Buffer | null = null;
        if (needPosterFrame) {
            try {
                await execFileAsync(ffmpegPath, [
                    '-y',
                    '-ss',
                    '0.3',
                    '-i',
                    shouldAdoptCompressed ? outputPath : inputPath,
                    '-vframes',
                    '1',
                    posterPath,
                ], { maxBuffer: 16 * 1024 * 1024 });
                extractedPoster = await fs.readFile(posterPath).catch(() => null);
            } catch {
                extractedPoster = null;
            }
        }

        const durationSeconds = parseFfmpegDurationSeconds(stderr);
        if (!shouldAdoptCompressed) {
            return {
                buffer,
                mimeType: isInputMp4 ? 'video/mp4' : '',
                ext: safeExt,
                durationSeconds,
                posterBuffer: extractedPoster,
            };
        }

        return {
            buffer: compressed,
            mimeType: 'video/mp4',
            ext: '.mp4',
            durationSeconds,
            posterBuffer: extractedPoster,
        };
    } catch {
        return null;
    } finally {
        await fs.rm(workDir, { recursive: true, force: true });
    }
}

function getMediaSigningSecret(): string {
    return (
        process.env.FANS_MEDIA_SECRET
        || process.env.SESSION_SECRET
        || 'simplefans-local-dev-media-signing-key-only'
    );
}

function safeSegment(raw: string): string {
    return raw.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 80) || 'file';
}

export class LocalFansMediaAdapter implements FansMediaStoragePort {
    async savePrivateAsset(input: {
        creatorProfileId: string;
        fileName: string;
        mimeType: string;
        mediaType: 'image' | 'video' | 'audio';
        purpose?: 'avatar' | 'cover' | 'default';
        buffer: Buffer;
        posterBuffer?: Buffer | null;
    }) {
        const safeCreator = safeSegment(input.creatorProfileId);
        const dir = path.join(VAULT_ROOT, safeCreator);
        await fs.mkdir(dir, { recursive: true });

        let ext = path.extname(input.fileName).toLowerCase() || (
            input.mediaType === 'image' ? '.jpg' : input.mediaType === 'video' ? '.mp4' : '.mp3'
        );
        const id = randomUUID();

        let finalBuffer = input.buffer;
        let finalMimeType = input.mimeType;
        let width: number | null = null;
        let height: number | null = null;
        let durationSeconds: number | null = input.mediaType === 'video' ? 18 : input.mediaType === 'audio' ? 24 : null;
        let previewKey: string | null = null;
        let posterForPreview = input.posterBuffer ?? null;

        if (input.mediaType === 'image') {
            const optimizedImg = await optimizeImageAsset(input.buffer, input.mimeType, input.purpose ?? 'default');
            if (optimizedImg) {
                finalBuffer = optimizedImg.buffer;
                finalMimeType = optimizedImg.mimeType;
                ext = optimizedImg.ext;
            }
        } else if (input.mediaType === 'video') {
            const optimizedVideo = await optimizeVideoAsset(input.buffer, ext, !posterForPreview);
            if (optimizedVideo) {
                finalBuffer = optimizedVideo.buffer;
                if (optimizedVideo.mimeType) finalMimeType = optimizedVideo.mimeType;
                ext = optimizedVideo.ext;
                if (optimizedVideo.durationSeconds) durationSeconds = optimizedVideo.durationSeconds;
                if (!posterForPreview && optimizedVideo.posterBuffer) {
                    posterForPreview = optimizedVideo.posterBuffer;
                }
            }
        }

        const storageKey = `${safeCreator}/${id}${ext}`;
        const destPath = path.join(VAULT_ROOT, storageKey);

        const sourceForPreview = input.mediaType === 'image' ? finalBuffer : posterForPreview;
        if (sourceForPreview) {
            try {
                const metadata = await sharp(sourceForPreview).metadata();
                width = metadata.width ?? null;
                height = metadata.height ?? null;

                const blurredBuffer = await sharp(sourceForPreview)
                    .resize(640, 640, { fit: 'inside', withoutEnlargement: true })
                    .blur(26)
                    .modulate({ brightness: 0.72 })
                    .webp({ quality: 65 })
                    .toBuffer();

                previewKey = `${safeCreator}/${id}.preview.webp`;
                await fs.writeFile(path.join(VAULT_ROOT, previewKey), blurredBuffer);
            } catch {
                previewKey = null;
            }
        } else {
            // Synthesize blurred poster preview for video/audio without client frame so locked UI renders cleanly.
            try {
                const gradientSvg = `
                <svg width="540" height="720" xmlns="http://www.w3.org/2000/svg">
                  <defs>
                    <linearGradient id="vg" x1="0" y1="0" x2="1" y2="1">
                      <stop offset="0%" stop-color="${input.mediaType === 'video' ? '#0284C7' : '#7C3AED'}" />
                      <stop offset="100%" stop-color="#0F172A" />
                    </linearGradient>
                  </defs>
                  <rect width="100%" height="100%" fill="url(#vg)" />
                  <circle cx="270" cy="340" r="140" fill="rgba(255,255,255,0.18)" />
                </svg>`;
                const blurredFallback = await sharp(Buffer.from(gradientSvg))
                    .blur(18)
                    .webp({ quality: 65 })
                    .toBuffer();
                previewKey = `${safeCreator}/${id}.preview.webp`;
                await fs.writeFile(path.join(VAULT_ROOT, previewKey), blurredFallback);
            } catch {
                previewKey = null;
            }
        }

        await fs.writeFile(destPath, finalBuffer);

        return {
            storageKey,
            previewKey,
            sizeBytes: finalBuffer.byteLength,
            mimeType: finalMimeType,
            durationSeconds,
            width,
            height,
        };
    }

    async deleteStoredFiles(keys: Array<string | null | undefined>): Promise<void> {
        for (const key of keys) {
            if (!key) continue;
            const normalized = path.normalize(key).replace(/^(\.\.(\/|\\|$))+/, '');
            const fullPath = path.join(VAULT_ROOT, normalized);
            if (!fullPath.startsWith(VAULT_ROOT)) continue;
            await fs.unlink(fullPath).catch(() => {});
        }
    }

    async readAssetStream(key: string): Promise<{ buffer: Buffer; sizeBytes: number } | null> {
        const normalized = path.normalize(key).replace(/^(\.\.(\/|\\|$))+/, '');
        const fullPath = path.join(VAULT_ROOT, normalized);
        if (!fullPath.startsWith(VAULT_ROOT)) return null;
        try {
            const buffer = await fs.readFile(fullPath);
            return { buffer, sizeBytes: buffer.byteLength };
        } catch {
            return null;
        }
    }

    async readAssetRange(
        key: string,
        range?: { start: number; end?: number },
    ): Promise<{
        stream: ReadableStream<Uint8Array>;
        sizeBytes: number;
        start: number;
        end: number;
        chunkLength: number;
    } | null> {
        const normalized = path.normalize(key).replace(/^(\.\.(\/|\\|$))+/, '');
        const fullPath = path.join(VAULT_ROOT, normalized);
        if (!fullPath.startsWith(VAULT_ROOT)) return null;
        try {
            const stat = await fs.stat(fullPath);
            const sizeBytes = stat.size;
            if (sizeBytes <= 0) {
                return {
                    stream: new ReadableStream({
                        start(controller) {
                            controller.close();
                        },
                    }),
                    sizeBytes: 0,
                    start: 0,
                    end: 0,
                    chunkLength: 0,
                };
            }
            const start = Math.max(0, Math.min(sizeBytes - 1, range?.start ?? 0));
            const end = range?.end !== undefined
                ? Math.max(start, Math.min(sizeBytes - 1, range.end))
                : sizeBytes - 1;
            const nodeStream = createReadStream(fullPath, { start, end });
            const webStream = Readable.toWeb(nodeStream) as unknown as ReadableStream<Uint8Array>;
            return {
                stream: webStream,
                sizeBytes,
                start,
                end,
                chunkLength: end - start + 1,
            };
        } catch {
            return null;
        }
    }

    async applyDynamicWatermark(buffer: Buffer, label: string): Promise<Buffer> {
        try {
            const meta = await sharp(buffer).metadata();
            const width = meta.width ?? 800;
            const height = meta.height ?? 1000;
            const safeLabel = label.replace(/[<>&"]/g, '').slice(0, 40) || 'SimpleFans';
            const badgeW = Math.min(width - 24, Math.max(180, safeLabel.length * 9 + 36));
            const svg = `
            <svg width="${width}" height="${height}" xmlns="http://www.w3.org/2000/svg">
              <rect x="${Math.max(12, width - badgeW - 14)}" y="${Math.max(12, height - 42)}" rx="10" ry="10" width="${badgeW}" height="28" fill="rgba(15,23,42,0.55)" />
              <text x="${Math.max(22, width - badgeW)}" y="${Math.max(30, height - 23)}" font-family="Arial, sans-serif" font-size="13" font-weight="700" fill="rgba(255,255,255,0.88)">${safeLabel}</text>
            </svg>`;
            return await sharp(buffer)
                .composite([{ input: Buffer.from(svg), top: 0, left: 0 }])
                .webp({ quality: 84 })
                .toBuffer();
        } catch {
            return buffer;
        }
    }

    signMediaToken(input: {
        vaultItemId: string;
        viewerUserId: string | null;
        mode: 'full' | 'preview';
        ttlSeconds?: number;
    }): string {
        const exp = Math.floor(Date.now() / 1000) + (input.ttlSeconds ?? 3600);
        const payload = Buffer.from(
            JSON.stringify({
                v: input.vaultItemId,
                u: input.viewerUserId,
                m: input.mode,
                e: exp,
            }),
            'utf8',
        ).toString('base64url');
        const sig = createHmac('sha256', getMediaSigningSecret()).update(payload).digest('base64url');
        return `${payload}.${sig}`;
    }

    verifyMediaToken(token: string) {
        const parts = token.split('.');
        if (parts.length !== 2) return null;
        const [payload, sig] = parts;
        const expected = createHmac('sha256', getMediaSigningSecret()).update(payload).digest('base64url');
        const sigBuf = Buffer.from(sig);
        const expBuf = Buffer.from(expected);
        if (sigBuf.length !== expBuf.length || !timingSafeEqual(sigBuf, expBuf)) {
            return null;
        }
        try {
            const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as {
                v?: string;
                u?: string | null;
                m?: 'full' | 'preview';
                e?: number;
            };
            if (!parsed.v || !parsed.e || parsed.e < Math.floor(Date.now() / 1000)) return null;
            const mode: 'full' | 'preview' = parsed.m === 'full' ? 'full' : 'preview';
            return {
                vaultItemId: parsed.v,
                viewerUserId: parsed.u ?? null,
                mode,
                exp: parsed.e,
            };
        } catch {
            return null;
        }
    }
}
