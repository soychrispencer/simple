import { describe, expect, it } from 'vitest';
import { matchFaq, normalizeAiDraft } from './assistant.js';
import { normalizeTrafficSource } from './analytics.js';
import { buildEventIcs } from './documents.js';
import { getQrReleaseAt } from './order-view.js';
import { computeOrderTotals, computeTicketPaidValue, findOrphanSeat, resolveEventSettings, resolveTicketTypePrice, splitRefundAmount } from './pricing.js';
import { createCheckoutSchema, eventSettingsSchema } from './router-shared.js';
import { pickWaitlistEntries } from './seatmaps-and-waitlist.js';
import { buildDynamicQrPayload, computeTicketAccessToken, deriveDynamicQrKey, parseQrPayload, verifyDynamicQr, verifyTicketAccessToken } from './utils.js';

describe('precios por etapas', () => {
    const type = {
        kind: 'paid', priceAmount: 10_000, soldCount: 0, reservedCount: 0,
        pricePhases: [
            { id: 'a', name: 'Preventa', price: 5_000, endsAt: '2027-01-01T00:00:00.000Z', maxSold: 10 },
            { id: 'b', name: 'Segunda', price: 7_000, endsAt: null, maxSold: 20 },
        ],
    };
    it('rige la primera etapa abierta y después el precio final', () => {
        const before = new Date('2026-12-01');
        expect(resolveTicketTypePrice(type, before).price).toBe(5_000);
        expect(resolveTicketTypePrice({ ...type, soldCount: 8, reservedCount: 2 }, before).price).toBe(7_000);
        expect(resolveTicketTypePrice(type, new Date('2027-02-01')).phase?.name).toBe('Segunda');
        expect(resolveTicketTypePrice({ ...type, soldCount: 20 }, before)).toEqual({ price: 10_000, phase: null });
    });
});

describe('totales y devoluciones', () => {
    it('el descuento no rebaja adicionales y la tarjeta cubre lo que queda', () => {
        expect(computeOrderTotals({ ticketsAmount: 10_000, addonsAmount: 5_000, donationAmount: 1_000, discountAmount: 99_000, giftCardBalance: 2_000 }))
            .toEqual({ subtotalAmount: 16_000, discountAmount: 10_000, giftCardAmount: 2_000, totalAmount: 4_000 });
    });
    it('reparte la devolución según cómo se pagó', () => {
        const order = { subtotalAmount: 20_000, discountAmount: 2_000, addonsAmount: 0, donationAmount: 0, totalAmount: 9_000, giftCardAmount: 9_000 };
        const value = computeTicketPaidValue(order, 10_000);
        expect(value).toBe(9_000);
        expect(splitRefundAmount(order, value)).toEqual({ money: 4_500, giftCard: 4_500 });
    });
});

describe('QR dinámico', () => {
    const dynamicKey = deriveDynamicQrKey('token');
    const at = 1_800_000_000_000;
    const parsed = parseQrPayload(buildDynamicQrPayload('ST-ABC1234567', dynamicKey, at));
    it('vale ahora y vence pronto', () => {
        if (parsed?.kind !== 'dynamic') throw new Error('no se reconoció');
        expect(verifyDynamicQr({ ...parsed, dynamicKey, at: at + 25_000 })).toBe(true);
        expect(verifyDynamicQr({ ...parsed, dynamicKey, at: at + 90_000 })).toBe(false);
        expect(verifyDynamicQr({ ...parsed, dynamicKey: deriveDynamicQrKey('otro'), at })).toBe(false);
    });
    it('el enlace individual muere al rotar el token', () => {
        const access = computeTicketAccessToken('t1', 'hash-1');
        expect(verifyTicketAccessToken('t1', 'hash-1', access)).toBe(true);
        expect(verifyTicketAccessToken('t1', 'hash-2', access)).toBe(false);
    });
    it('se libera a la hora configurada', () => {
        const event = { startsAt: new Date(at) };
        const settings = resolveEventSettings({ qrReleaseHours: 24 });
        expect(getQrReleaseAt(event, settings, new Date(at - 25 * 3_600_000))?.getTime()).toBe(at - 24 * 3_600_000);
        expect(getQrReleaseAt(event, settings, new Date(at - 3_600_000))).toBeNull();
        expect(getQrReleaseAt(event, resolveEventSettings({}))).toBeNull();
    });
});

describe('butacas y lista de espera', () => {
    it('evita dejar una butaca aislada, salvo que sea inevitable', () => {
        const row = [0, 1, 2, 3].map((i) => ({ id: `s${i}`, section: 'A', rowLabel: '1', posX: i, label: `A${i + 1}`, status: 'available' }));
        expect(findOrphanSeat(row, new Set(['s1']))).toBe('A1');
        expect(findOrphanSeat(row, new Set(['s0', 's1']))).toBeNull();
        expect(findOrphanSeat(row.slice(0, 2), new Set(['s0']))).toBeNull();
    });
    it('avisa por orden de llegada a quienes alcanza el cupo', () => {
        const entries = [{ id: '1', ticketTypeId: 'a', quantity: 3 }, { id: '2', ticketTypeId: 'a', quantity: 2 }, { id: '3', ticketTypeId: null, quantity: 1 }];
        expect(pickWaitlistEntries(entries, new Map([['a', 2], ['b', 1]]))).toEqual(['2', '3']);
        expect(pickWaitlistEntries(entries, new Map([['a', 0]]))).toEqual([]);
    });
});

describe('asistente y utilidades', () => {
    it('sanea lo que propone la IA', () => {
        const draft = normalizeAiDraft({ title: ' Tocata ', category: 'inventada', startsAt: 'mañana', endsAt: '2027-01-01', ticketTypes: [{ name: 'General', description: '', price: -5, quantity: 0 }, null as any] });
        expect(draft).toMatchObject({ title: 'Tocata', category: 'other', startsAt: null, endsAt: null, faqs: [] });
        expect(draft.ticketTypes).toEqual([{ name: 'General', description: '', price: 0, quantity: 1 }]);
    });
    it('encuentra la pregunta frecuente y no inventa', () => {
        const faqs = [{ question: '¿Hay estacionamiento disponible?', answer: 'Sí' }];
        expect(matchFaq('tienen estacionamiento', faqs)).toBe('Sí');
        expect(matchFaq('puedo llevar a mi perro', faqs)).toBeNull();
    });
    it('normaliza el origen de la visita', () => {
        expect(normalizeTrafficSource(' Insta gram! ')).toBe('insta-gram');
        expect(normalizeTrafficSource(null)).toBe('directo');
    });
    it('arma un calendario válido', () => {
        const ics = buildEventIcs({ id: 'x', slug: 'x', title: 'Ñandú; música, y más '.repeat(6), venueName: 'V', venueAddress: 'D', status: 'published', startsAt: new Date(0), endsAt: new Date(1000), updatedAt: new Date(0) });
        expect(ics).toContain('DTSTART:19700101T000000Z');
        expect(ics.split('\r\n').every((l) => Buffer.byteLength(l) <= 75)).toBe(true);
    });
    it('valida la configuración del evento y el carrito', () => {
        expect(eventSettingsSchema.safeParse({ videoUrl: 'https://malo.test/v' }).success).toBe(false);
        expect(eventSettingsSchema.safeParse({ questions: [{ id: 'q', label: 'Talla', type: 'select', options: ['S'], required: true, scope: 'order' }] }).success).toBe(false);
        expect(createCheckoutSchema.safeParse({ buyerName: 'Ana', buyerEmail: 'a@b.cl', idempotencyKey: '12345678', items: [{ ticketTypeId: 'x', quantity: 1 }] }).success).toBe(false);
    });
});
