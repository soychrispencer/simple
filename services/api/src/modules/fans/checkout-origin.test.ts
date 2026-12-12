import { afterEach, describe, expect, it } from 'vitest';
import { resolveSafeReturnOrigin } from './checkout-service.js';

describe('origen de retorno tras pagar', () => {
    const previous = process.env.FANS_APP_URL;
    afterEach(() => {
        process.env.FANS_APP_URL = previous;
    });

    it('acepta los orígenes propios', () => {
        process.env.FANS_APP_URL = 'https://simplefans.app';
        expect(resolveSafeReturnOrigin('https://simplefans.app')).toBe('https://simplefans.app');
        expect(resolveSafeReturnOrigin('https://www.simplefans.app/creador/x')).toBe('https://www.simplefans.app');
    });

    it('no redirige a sitios ajenos', () => {
        process.env.FANS_APP_URL = 'https://simplefans.app';
        expect(resolveSafeReturnOrigin('https://sitio-falso.com')).toBe('https://simplefans.app');
        expect(resolveSafeReturnOrigin('javascript:alert(1)')).toBe('https://simplefans.app');
        expect(resolveSafeReturnOrigin('no es una url')).toBe('https://simplefans.app');
        expect(resolveSafeReturnOrigin(null)).toBe('https://simplefans.app');
    });

    it('acepta el dominio propio verificado del creador, solo por https', () => {
        process.env.FANS_APP_URL = 'https://simplefans.app';
        expect(resolveSafeReturnOrigin('https://valentina.com', ['valentina.com'])).toBe('https://valentina.com');
        expect(resolveSafeReturnOrigin('http://valentina.com', ['valentina.com'])).toBe('https://simplefans.app');
        expect(resolveSafeReturnOrigin('https://otro.com', ['valentina.com'])).toBe('https://simplefans.app');
    });
});
