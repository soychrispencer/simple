import { afterEach, describe, expect, it, vi } from 'vitest';
import { createPartnerFeeds } from './partner-feeds.js';

const FEED = { id: 'socio', envUrlKey: 'PRUEBA_FEED_URL' };
const parse = (_id: string, raw: unknown) => (typeof raw === 'number' ? raw : null);

describe('createPartnerFeeds', () => {
    afterEach(() => {
        vi.unstubAllEnvs();
        vi.unstubAllGlobals();
    });

    it('sin un feed configurado no entrega nada', async () => {
        const feeds = createPartnerFeeds([FEED], parse);
        await feeds.refresh();
        expect(feeds.getRecords()).toEqual([]);
    });

    it('entrega solo los registros válidos que respondió el feed', async () => {
        vi.stubEnv('PRUEBA_FEED_URL', 'https://socio.test/feed.json');
        vi.stubGlobal('fetch', vi.fn(async () => Response.json({ items: [1, 'x', 2] })));
        const feeds = createPartnerFeeds([FEED], parse);
        await feeds.refresh();
        expect(feeds.getRecords()).toEqual([1, 2]);
    });

    it('si el feed falla no rellena con otra cosa', async () => {
        vi.stubEnv('PRUEBA_FEED_URL', 'https://socio.test/feed.json');
        vi.stubGlobal('fetch', vi.fn(async () => new Response('', { status: 500 })));
        vi.spyOn(console, 'warn').mockImplementation(() => undefined);
        const feeds = createPartnerFeeds([FEED], parse);
        await feeds.refresh();
        expect(feeds.getRecords()).toEqual([]);
    });
});
