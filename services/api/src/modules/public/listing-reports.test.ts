import { describe, expect, it, vi } from 'vitest';
import { createListingReportRouter } from './listing-reports.js';

let ip = 0;
const listing = { id: '8b0f4c39-4c0e-4c4e-9d52-0c5b7a0c1a11', title: 'Auto de prueba', vertical: 'autos', href: '/vehiculo/auto' };
const input = { requestId: '0f3f76f8-a8d7-40ad-88dc-cae663819871', listingId: listing.id, reason: 'estafa', detail: 'Pide un abono', email: 'Ana@Correo.cl', website: '' };
function setup() {
    const deps = {
        findListing: vi.fn().mockResolvedValue(listing),
        save: vi.fn().mockResolvedValue('created'),
        notify: vi.fn().mockResolvedValue(undefined),
    };
    const app = createListingReportRouter(deps);
    const send = (changes: Record<string, unknown> = {}, headers: Record<string, string> = {}) => app.request('http://test/', {
        method: 'POST', headers: { 'content-type': 'application/json', origin: 'https://simpleautos.app', 'x-real-ip': `reporte-${++ip}`, ...headers },
        body: JSON.stringify({ ...input, ...changes }),
    });
    return { ...deps, send };
}

describe('reportar una publicación', () => {
    it('guarda el reporte y avisa', async () => {
        const { send, save, notify } = setup();
        expect((await send()).status).toBe(201);
        expect(save).toHaveBeenCalledWith({ ...input, email: 'ana@correo.cl' }, listing);
        expect(notify).toHaveBeenCalledOnce();
    });

    it('acepta un reporte sin correo ni detalle', async () => {
        expect((await setup().send({ email: '', detail: '' })).status).toBe(201);
    });

    it.each([{ reason: 'inventado' }, { email: 'malo' }, { listingId: '1' }, { detail: 'a'.repeat(1001) }, { reason: 'otro', detail: '' }, { extra: 1 }])('rechaza %j', async (changes) => {
        const { send, save } = setup();
        expect((await send(changes)).status).toBe(400);
        expect(save).not.toHaveBeenCalled();
    });

    it('no repite el aviso si se reintenta el mismo reporte', async () => {
        const { send, save, notify } = setup();
        save.mockResolvedValue('duplicate');
        expect((await send()).status).toBe(200);
        expect(notify).not.toHaveBeenCalled();
    });

    it('responde claro si la publicación no existe, si falla la base o si viene de otro sitio', async () => {
        vi.spyOn(console, 'error').mockImplementation(() => undefined);
        const { send, save, findListing } = setup();
        findListing.mockResolvedValueOnce(null);
        expect((await send()).status).toBe(404);
        save.mockRejectedValueOnce(new Error('caída'));
        expect((await send()).status).toBe(503);
        expect((await send({}, { origin: 'https://otro.example' })).status).toBe(403);
    });

    it('ignora a los robots y no pierde el reporte si falla el correo', async () => {
        const { send, save, notify } = setup();
        expect((await send({ website: 'spam' })).status).toBe(202);
        expect(save).not.toHaveBeenCalled();
        vi.spyOn(console, 'warn').mockImplementation(() => undefined);
        notify.mockRejectedValue(new Error('correo caído'));
        expect((await send()).status).toBe(201);
    });
});
