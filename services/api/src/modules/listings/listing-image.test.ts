import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import sharp from 'sharp';
import { createInstagramPublicImageRouter } from '../instagram/router.js';
import { loadListingImage, resolveListingImageUrl } from './listing-image.js';

const png = () => sharp({ create: { width: 4, height: 4, channels: 3, background: '#f00' } }).png().toBuffer();
const fetchMock = vi.fn();

beforeEach(() => {
    vi.stubGlobal('fetch', fetchMock);
    vi.stubEnv('NODE_ENV', 'production');
    vi.stubEnv('CLOUDFLARE_R2_PUBLIC_URL', 'https://media.simple.test');
});
afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
    fetchMock.mockReset();
});

const routerFor = (photo: string) => createInstagramPublicImageRouter({
    listingsById: new Map([['a', { status: 'active' }]]),
    getListingById: async () => null,
    extractListingMediaUrls: () => [photo],
    getInstagramBasePublicOrigin: () => 'https://api.simpleplataforma.app',
});

describe('fotos de avisos', () => {
    it.each([
        'http://169.254.169.254/latest/meta-data',
        'http://localhost:4000/uploads/a.png',
        'http://127.0.0.1/uploads/a.png',
        'https://sitio-ajeno.test/a.png',
        '//sitio-ajeno.test/uploads/a.png',
        'https://media.simple.test.sitio-ajeno.test/a.png',
        'file:///etc/passwd',
    ])('no descarga %s', async (url) => {
        expect(resolveListingImageUrl(url, 'https://api.simpleplataforma.app')).toBeNull();
        await expect(loadListingImage(url, 'https://api.simpleplataforma.app')).rejects.toThrow();
        expect(fetchMock).not.toHaveBeenCalled();
    });

    it('acepta el almacenamiento de Simple', async () => {
        const image = await png();
        fetchMock.mockImplementation(async () => new Response(new Uint8Array(image)));
        for (const url of ['https://media.simple.test/uploads/a.png', '/uploads/a.png']) {
            expect((await loadListingImage(url, 'https://api.simpleplataforma.app')).length).toBeGreaterThan(0);
        }
    });

    it.each(['data:text/html;base64,', 'data:image/png;base64,', 'data:image/svg+xml;base64,'])('nunca entrega código con %s', async (prefix) => {
        const code = '<svg xmlns="http://www.w3.org/2000/svg" width="1" height="1"><script>alert(1)</script></svg>';
        const response = await routerFor(prefix + Buffer.from(code).toString('base64')).request('/instagram-image/a');
        expect(response.status).toBe(502);
        expect(response.headers.get('content-type')).toContain('application/json');
    });

    it('entrega siempre un JPEG', async () => {
        const response = await routerFor(`data:image/png;base64,${(await png()).toString('base64')}`).request('/instagram-image/a');
        expect(response.status).toBe(200);
        expect(response.headers.get('content-type')).toBe('image/jpeg');
        expect((await sharp(Buffer.from(await response.arrayBuffer())).metadata()).format).toBe('jpeg');
    });
});
