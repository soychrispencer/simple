import { isLocalHostname } from '../mercadopago/checkout-helpers.js';
import { isOwnedStorageUrl, isPrivateMediaUrl } from './media-delivery.js';

const MAX_IMAGE_BYTES = 25 * 1024 * 1024;
const IMAGE_FORMATS = new Set(['jpeg', 'png', 'webp', 'gif', 'heif', 'avif']);

/**
 * Las fotos de un aviso las escribe quien lo publica. El servidor solo descarga las que están
 * en el almacenamiento de Simple: una dirección ajena podría apuntar a la red interna.
 */
export function resolveListingImageUrl(raw: string, publicOrigin?: string): string | null {
    const value = raw.trim();
    if (!value || isPrivateMediaUrl(value) || !isOwnedStorageUrl(value)) return null;
    try {
        const url = value.startsWith('/') ? new URL(value, publicOrigin) : new URL(value);
        if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;
        if (process.env.NODE_ENV === 'production' && (url.protocol !== 'https:' || isLocalHostname(url.hostname))) return null;
        return url.toString();
    } catch {
        return null;
    }
}

/** Descarga la foto de un aviso (o decodifica una `data:`) y confirma que de verdad sea una imagen. */
export async function loadListingImage(raw: string, publicOrigin?: string): Promise<Buffer> {
    let buffer: Buffer;
    const inline = raw.trim().match(/^data:image\/[a-z0-9.+-]+;base64,(.+)$/is);
    if (inline) {
        buffer = Buffer.from(inline[1]!, 'base64');
    } else {
        const url = resolveListingImageUrl(raw, publicOrigin);
        if (!url) throw new Error('La foto no está en el almacenamiento de Simple.');
        const response = await fetch(url, { signal: AbortSignal.timeout(30_000) });
        if (!response.ok) throw new Error(`No se pudo descargar una foto (${response.status}).`);
        if (Number(response.headers.get('content-length') ?? 0) > MAX_IMAGE_BYTES) throw new Error('La foto es demasiado grande.');
        buffer = Buffer.from(await response.arrayBuffer());
    }
    if (buffer.length > MAX_IMAGE_BYTES) throw new Error('La foto es demasiado grande.');

    const { default: sharp } = await import('sharp');
    const { format } = await sharp(buffer).metadata();
    if (!format || !IMAGE_FORMATS.has(format)) throw new Error('El archivo no es una foto.');
    return buffer;
}
