import { describe, expect, it } from 'vitest';
import { isPrivateAddress, isPublicHttpsUrl } from './public-url.js';

const resolvesTo = (...addresses: string[]) => async () => addresses.map((address) => ({ address }));

describe('isPublicHttpsUrl', () => {
    it('acepta un dominio público con HTTPS', async () => {
        expect(await isPublicHttpsUrl('https://hooks.example.com/a', resolvesTo('93.184.216.34'))).toBe(true);
    });

    it.each(['http://hooks.example.com', 'https://127.0.0.1', 'https://172.18.0.2', 'https://[::1]/', 'https://[::ffff:127.0.0.1]/', 'https://2130706433/', 'https://a:b@hooks.example.com', 'nada'])('rechaza %s', async (url) => {
        expect(await isPublicHttpsUrl(url, resolvesTo('93.184.216.34'))).toBe(false);
    });

    it('rechaza un dominio que apunta a la red interna, aunque sea en una de sus direcciones', async () => {
        expect(await isPublicHttpsUrl('https://hooks.example.com', resolvesTo('10.0.1.5'))).toBe(false);
        expect(await isPublicHttpsUrl('https://hooks.example.com', resolvesTo('93.184.216.34', 'fd00::1'))).toBe(false);
        expect(await isPublicHttpsUrl('https://hooks.example.com', resolvesTo())).toBe(false);
    });

    it('reconoce direcciones internas', () => {
        expect(isPrivateAddress('169.254.169.254')).toBe(true);
        expect(isPrivateAddress('8.8.8.8')).toBe(false);
        expect(isPrivateAddress('2606:4700::1111')).toBe(false);
    });
});
