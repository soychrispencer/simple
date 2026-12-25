import { createHmac } from 'node:crypto';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
    createUberDirectQuote,
    formatUberAddress,
    fromUberAmount,
    parseUberDirectDelivery,
    requestUberDirectToken,
    toUberAmount,
    UberDirectError,
} from './service.js';
import { parseUberDirectNotification, verifyUberDirectSignature } from './webhook-handler.js';

const address = { street: 'Av. Italia 1234', unit: 'Depto 5', city: 'Ñuñoa', state: 'RM', zip: null, country: 'CL' };
const respond = (status: number, body: unknown) => vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify(body), { status })));

describe('Uber Direct', () => {
    afterEach(() => vi.unstubAllGlobals());

    it('convierte montos en 1/100 de la moneda, con o sin decimales', () => {
        expect(fromUberAmount(350000, 'CLP')).toBe(3500);
        expect(fromUberAmount(350001, 'CLP')).toBe(3501);
        expect(fromUberAmount(599, 'USD')).toBe(599);
        expect(toUberAmount(3500, 'CLP')).toBe(350000);
        expect(toUberAmount(599, 'USD')).toBe(599);
    });

    it('rechaza un monto inverosímil en vez de cobrar cien veces menos', () => {
        expect(() => fromUberAmount(3500, 'CLP')).toThrow(UberDirectError);
        expect(() => fromUberAmount('nada', 'CLP')).toThrow(UberDirectError);
    });

    it('cotiza con la dirección como texto JSON', async () => {
        respond(200, { id: 'dqt_1', fee: 350000, currency: 'clp', currency_type: 'CLP', expires: '2030-01-01T00:15:00Z', duration: 33 });
        const quote = await createUberDirectQuote({ customerId: 'cus_1', accessToken: 't' }, { pickup: address, dropoff: address, pickupPhone: '+56911111111', dropoffPhone: '+56922222222' });
        expect(quote).toMatchObject({ id: 'dqt_1', feeMinor: 3500, currency: 'CLP', etaMinutes: 33 });
        const [url, init] = vi.mocked(fetch).mock.calls[0];
        expect(url).toBe('https://api.uber.com/v1/customers/cus_1/delivery_quotes');
        expect(JSON.parse(JSON.parse(String(init?.body)).dropoff_address)).toEqual({ street_address: ['Av. Italia 1234', 'Depto 5'], city: 'Ñuñoa', state: 'RM', zip_code: '', country: 'CL' });
        expect(formatUberAddress({ ...address, unit: null })).toContain('"street_address":["Av. Italia 1234"]');
    });

    it('distingue un rechazo claro de una respuesta que no llegó', async () => {
        respond(400, { code: 'address_undeliverable', message: 'fuera de zona' });
        await expect(requestUberDirectToken('id', 'secret')).rejects.toMatchObject({ status: 400, code: 'address_undeliverable', ambiguous: false });
        vi.stubGlobal('fetch', vi.fn(async () => { throw new Error('timeout'); }));
        await expect(requestUberDirectToken('id', 'secret')).rejects.toMatchObject({ status: 0, ambiguous: true });
    });

    it('lee una entrega y no inventa estados', () => {
        expect(parseUberDirectDelivery({ id: 'del_1', status: 'pickup', currency: 'clp', fee: 350000, tracking_url: 'https://delivery.uber.com/orders/1', courier: { name: 'Alex' }, live_mode: false }))
            .toMatchObject({ status: 'pickup', feeMinor: 3500, courier: { name: 'Alex', phone: null }, liveMode: false });
        expect(parseUberDirectDelivery({ id: 'del_1', status: 'algo_nuevo', tracking_url: 'javascript:alert(1)' })).toMatchObject({ status: null, trackingUrl: null });
    });

    it('verifica la firma sobre el cuerpo tal como llegó', () => {
        const body = '{"kind":"event.delivery_status","delivery_id":"del_1","data":{"external_id":"x:1"}}';
        const signature = createHmac('sha256', 'clave').update(body).digest('hex');
        expect(verifyUberDirectSignature(body, signature, 'clave')).toBe(true);
        expect(verifyUberDirectSignature(`${body} `, signature, 'clave')).toBe(false);
        expect(verifyUberDirectSignature(body, 'corta', 'clave')).toBe(false);
        expect(verifyUberDirectSignature(body, undefined, 'clave')).toBe(false);
        expect(parseUberDirectNotification(body)).toEqual({ deliveryId: 'del_1', externalId: 'x:1' });
        expect(parseUberDirectNotification('{"kind":"event.courier_update","delivery_id":"del_1"}')).toBeNull();
    });
});
