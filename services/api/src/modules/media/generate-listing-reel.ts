import { randomUUID } from 'node:crypto';
import { execFile } from 'node:child_process';
import { readFile, mkdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import sharp from 'sharp';
import { isFfmpegAvailable, resolveFfmpegPath } from '../../lib/ffmpeg-path.js';
import { loadListingImage } from '../listings/listing-image.js';
import { asObject } from '../shared/helpers.js';

const execFileAsync = promisify(execFile);

const REEL_WIDTH = 1080;
const REEL_HEIGHT = 1920;
const SECONDS_PER_SLIDE = 2.5;
const FPS = 30;
const TITLE_LINE_HEIGHT = 72;

export function isReelGeneratorAvailable(): boolean {
    return isFfmpegAvailable();
}

function escapeXml(value: string): string {
    return value
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&apos;');
}

/** Reparte el título en hasta tres líneas para que no se salga de la portada. */
export function wrapReelTitle(title: string, maxChars = 28, maxLines = 3): string[] {
    const lines: string[] = [];
    for (const word of title.trim().split(/\s+/).filter(Boolean)) {
        const chunk = word.length > maxChars ? `${word.slice(0, maxChars - 1)}…` : word;
        const last = lines[lines.length - 1];
        if (last !== undefined && last.length + chunk.length + 1 <= maxChars) {
            lines[lines.length - 1] = `${last} ${chunk}`;
        } else if (lines.length < maxLines) {
            lines.push(chunk);
        } else {
            lines[maxLines - 1] = `${last!.slice(0, maxChars - 1)}…`;
            break;
        }
    }
    return lines;
}

export async function createListingReelTitleCard(title: string, price: string, vertical: string): Promise<Buffer> {
    const isProperty = vertical === 'propiedades';
    const titleLines = wrapReelTitle(title || (isProperty ? 'Tu propiedad' : 'Tu vehículo'));
    const titleTop = REEL_HEIGHT * 0.46 - (titleLines.length - 1) * TITLE_LINE_HEIGHT;
    const titleSvg = titleLines
        .map((line, index) => `<text x="50%" y="${titleTop + index * TITLE_LINE_HEIGHT}" text-anchor="middle" fill="#ffffff" font-size="58" font-family="Arial, Helvetica, sans-serif" font-weight="700">${escapeXml(line)}</text>`)
        .join('\n  ');
    const safePrice = escapeXml(price.trim().slice(0, 40) || '');
    const svg = `
<svg width="${REEL_WIDTH}" height="${REEL_HEIGHT}" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#0f172a"/>
      <stop offset="100%" stop-color="#020617"/>
    </linearGradient>
  </defs>
  <rect width="100%" height="100%" fill="url(#bg)"/>
  ${titleSvg}
  ${safePrice ? `<text x="50%" y="54%" text-anchor="middle" fill="#fbbf24" font-size="52" font-family="Arial, Helvetica, sans-serif" font-weight="700">${safePrice}</text>` : ''}
  <text x="50%" y="62%" text-anchor="middle" fill="#94a3b8" font-size="34" font-family="Arial, Helvetica, sans-serif">Disponible en ${isProperty ? 'SimplePropiedades' : 'SimpleAutos'}</text>
</svg>`;

    return sharp(Buffer.from(svg)).png().toBuffer();
}

export async function renderSlideshowMp4(slidePaths: string[], outputPath: string, ffmpeg = resolveFfmpegPath() ?? undefined): Promise<void> {
    if (!ffmpeg) throw new Error('FFmpeg no está disponible.');

    const slideCount = slidePaths.length;
    const inputArgs: string[] = [];
    for (const slidePath of slidePaths) {
        inputArgs.push('-loop', '1', '-t', String(SECONDS_PER_SLIDE), '-i', slidePath);
    }

    const filters: string[] = [];
    for (let index = 0; index < slideCount; index += 1) {
        filters.push(
            `[${index}:v]scale=${REEL_WIDTH}:${REEL_HEIGHT}:force_original_aspect_ratio=increase,crop=${REEL_WIDTH}:${REEL_HEIGHT},setsar=1,fps=${FPS}[v${index}]`,
        );
    }
    filters.push(`${Array.from({ length: slideCount }, (_, index) => `[v${index}]`).join('')}concat=n=${slideCount}:v=1:a=0[vout]`);

    await execFileAsync(ffmpeg, [
        '-y',
        ...inputArgs,
        '-filter_complex',
        filters.join(';'),
        '-map',
        '[vout]',
        '-c:v',
        'libx264',
        '-pix_fmt',
        'yuv420p',
        '-movflags',
        '+faststart',
        outputPath,
    ], { maxBuffer: 64 * 1024 * 1024 }).catch((error: unknown) => {
        // El detalle trae rutas del servidor: queda en el registro, no en la pantalla.
        console.error('[reel] FFmpeg falló', error);
        throw new Error('No pudimos crear el video. Inténtalo de nuevo en unos minutos.');
    });
}

export function attachGeneratedVideoToListing<T extends { rawData?: unknown; videoUrl?: string | null; updatedAt?: number }>(
    listing: T,
    videoUrl: string,
    sizeBytes: number,
): T {
    const rawData = asObject(listing.rawData);
    const media = asObject(rawData.media);
    const videoMeta = {
        id: randomUUID(),
        name: 'reel-generado.mp4',
        dataUrl: videoUrl,
        previewUrl: videoUrl,
        mimeType: 'video/mp4',
        sizeBytes,
        generated: true,
    };

    return {
        ...listing,
        rawData: {
            ...rawData,
            media: {
                ...media,
                videoUrl,
                discoverVideo: videoMeta,
            },
        },
        videoUrl,
        updatedAt: Date.now(),
    };
}

export async function generateListingReelVideo(input: {
    title: string;
    price: string;
    vertical: string;
    imageUrls: string[];
    upload: (file: Buffer, fileName: string) => Promise<{ publicUrl: string }>;
}): Promise<{ publicUrl: string; sizeBytes: number; durationSeconds: number; slideCount: number }> {
    if (!isReelGeneratorAvailable()) {
        throw new Error('El generador de video no está disponible en este servidor.');
    }

    const images = input.imageUrls
        .map((url) => url.trim())
        .filter((url) => url.startsWith('http'))
        .slice(0, 8);

    if (images.length < 2) {
        throw new Error('Se necesitan al menos 2 fotos públicas en el aviso para generar el video.');
    }

    const workDir = join(tmpdir(), `simple-reel-${randomUUID()}`);
    await mkdir(workDir, { recursive: true });

    try {
        const slidePaths: string[] = [];
        const titlePath = join(workDir, '00-title.png');
        await writeFile(titlePath, await createListingReelTitleCard(input.title, input.price, input.vertical));
        slidePaths.push(titlePath);

        let index = 1;
        for (const url of images) {
            const buffer = await loadListingImage(url);
            const normalized = await sharp(buffer)
                .resize(REEL_WIDTH, REEL_HEIGHT, { fit: 'cover' })
                .jpeg({ quality: 85 })
                .toBuffer();
            const slidePath = join(workDir, `${String(index).padStart(2, '0')}-slide.jpg`);
            await writeFile(slidePath, normalized);
            slidePaths.push(slidePath);
            index += 1;
        }

        const outputPath = join(workDir, 'reel.mp4');
        await renderSlideshowMp4(slidePaths, outputPath);
        const videoBuffer = await readFile(outputPath);
        const upload = await input.upload(videoBuffer, `reel-${randomUUID()}.mp4`);

        return {
            publicUrl: upload.publicUrl,
            sizeBytes: videoBuffer.length,
            durationSeconds: slidePaths.length * SECONDS_PER_SLIDE,
            slideCount: slidePaths.length,
        };
    } finally {
        await rm(workDir, { recursive: true, force: true });
    }
}
