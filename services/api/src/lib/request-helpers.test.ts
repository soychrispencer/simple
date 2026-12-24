import { afterEach, describe, expect, it, vi } from 'vitest';
import { fetchExternal } from './fetch-external.js';
import { parseLimit } from './query-params.js';
import { reuseRecent } from './reuse-recent.js';

afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); });

describe('parseLimit', () => {
    it.each([['10', 10], ['2.7', 2], ['0', 1], ['-5', 1], ['9999', 100], ['abc', 30], ['', 30], [undefined, 30]])('%s → %s', (raw, expected) => {
        expect(parseLimit(raw as string | undefined, 30, 100)).toBe(expected);
    });
});

describe('fetchExternal', () => {
    it('siempre pone un límite de tiempo, pero respeta el que ya venga', async () => {
        const fetchMock = vi.fn(async (_url: string, _init: RequestInit) => new Response('{}'));
        vi.stubGlobal('fetch', fetchMock);
        await fetchExternal('https://ejemplo.cl', { method: 'POST' });
        expect(fetchMock.mock.calls[0]![1].signal).toBeInstanceOf(AbortSignal);
        expect(fetchMock.mock.calls[0]![1].method).toBe('POST');
        const { signal } = new AbortController();
        await fetchExternal('https://ejemplo.cl', { signal });
        expect(fetchMock.mock.calls[1]![1].signal).toBe(signal);
    });
});

describe('reuseRecent', () => {
    it('comparte llamadas simultáneas y vuelve a consultar al vencer', async () => {
        vi.useFakeTimers();
        const run = vi.fn(async () => 1);
        const get = reuseRecent(run, 1_000);
        await Promise.all([get(), get()]);
        expect(run).toHaveBeenCalledTimes(1);
        vi.advanceTimersByTime(1_001);
        await get();
        expect(run).toHaveBeenCalledTimes(2);
    });

    it('no guarda los fallos', async () => {
        const run = vi.fn().mockRejectedValueOnce(new Error('caído')).mockResolvedValue(2);
        const get = reuseRecent(run, 1_000);
        await expect(get()).rejects.toThrow('caído');
        await expect(get()).resolves.toBe(2);
    });
});
