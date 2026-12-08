import { describe, expect, it } from 'vitest';
import { buildCreatorPaymentOptions } from './adapters/direct-payments.js';
import {
    buildManualPaymentReference,
    computeProvisionalUntil,
    computeRevertedSubscription,
    isManualPaymentProvider,
    PROVISIONAL_ACCESS_DAYS,
    readProvisionalAccess,
    normalizeBankTransferData,
    normalizePaymentLinkUrl,
    quoteManualLocalAmount,
    quotePrepaidSubscription,
    readManualLocalAmount,
} from './manual-payments.js';

const BANK = {
    bank: 'Banco Estado',
    accountType: 'Cuenta Vista',
    accountNumber: '12345678',
    holderName: 'Camila Pérez',
    holderRut: '12.345.678-9',
    holderEmail: 'camila@example.com',
};

describe('SimpleFans cobros manuales', () => {
    it('ofrece transferencia y link de pago también a perfiles +18, pero nunca Mercado Pago', () => {
        const options = buildCreatorPaymentOptions({
            contentLane: 'adult_verified',
            mpAccessToken: 'APP_USR-token',
            acceptsTransfer: true,
            bankTransferData: BANK,
            acceptsPaymentLink: true,
            paymentLinkUrl: 'https://pay.example.com/camila',
        });
        const byId = new Map(options.map((o) => [o.id, o]));
        expect(byId.get('mercadopago')?.available).toBe(false);
        expect(byId.get('bank_transfer')?.available).toBe(true);
        expect(byId.get('bank_transfer')?.confirmation).toBe('manual');
        expect(byId.get('payment_link')?.available).toBe(true);
    });

    it('no expone datos bancarios ni el link en las opciones públicas', () => {
        const options = buildCreatorPaymentOptions({
            acceptsTransfer: true,
            bankTransferData: BANK,
            acceptsPaymentLink: true,
            paymentLinkUrl: 'https://pay.example.com/camila',
        });
        const serialized = JSON.stringify(options);
        expect(serialized).not.toContain('12345678');
        expect(serialized).not.toContain('pay.example.com');
    });

    it('marca transferencia como no disponible si falta activarla o faltan los datos', () => {
        const options = buildCreatorPaymentOptions({ acceptsTransfer: true, bankTransferData: null });
        expect(options.find((o) => o.id === 'bank_transfer')?.available).toBe(false);
    });

    it('calcula prepagos con descuento y extiende el período', () => {
        expect(quotePrepaidSubscription({ monthlyPrice: 5000, billingPeriodDays: 30, months: 1, prepaidEnabled: false }))
            .toEqual({ months: 1, discountPct: 0, totalAmount: 5000, billingPeriodDays: 30 });
        expect(quotePrepaidSubscription({ monthlyPrice: 5000, billingPeriodDays: 30, months: 3, prepaidEnabled: true }))
            .toEqual({ months: 3, discountPct: 10, totalAmount: 13500, billingPeriodDays: 90 });
        expect(quotePrepaidSubscription({ monthlyPrice: 5000, billingPeriodDays: 30, months: 12, prepaidEnabled: true }))
            .toEqual({ months: 12, discountPct: 20, totalAmount: 48000, billingPeriodDays: 360 });
    });

    it('rechaza prepagos si el creador no los ofrece o el período no existe', () => {
        expect(quotePrepaidSubscription({ monthlyPrice: 5000, billingPeriodDays: 30, months: 3, prepaidEnabled: false })).toBeNull();
        expect(quotePrepaidSubscription({ monthlyPrice: 5000, billingPeriodDays: 30, months: 2, prepaidEnabled: true })).toBeNull();
    });

    it('valida datos bancarios y links de pago', () => {
        expect(normalizeBankTransferData(BANK).ok).toBe(true);
        expect(normalizeBankTransferData({ ...BANK, accountNumber: '' }).ok).toBe(false);
        expect(normalizeBankTransferData({ ...BANK, holderEmail: 'no-es-correo' }).ok).toBe(false);
        expect(normalizePaymentLinkUrl('https://link.mercadopago.cl/camila')).toEqual({ ok: true, url: 'https://link.mercadopago.cl/camila' });
        expect(normalizePaymentLinkUrl('http://inseguro.com').ok).toBe(false);
        expect(normalizePaymentLinkUrl('javascript:alert(1)').ok).toBe(false);
    });

    it('genera referencias cortas y reconoce proveedores manuales', () => {
        expect(buildManualPaymentReference('0f1e2d3c-4b5a-6978-8796-a5b4c3d2e1f0')).toBe('SF-0F1E2D3C');
        expect(isManualPaymentProvider('bank_transfer')).toBe(true);
        expect(isManualPaymentProvider('payment_link')).toBe(true);
        expect(isManualPaymentProvider('mercadopago')).toBe(false);
    });

    it('calcula el equivalente en la moneda de la cuenta del creador', () => {
        const rates = { USD: 1, CLP: 950, MXN: 19.5 };
        expect(quoteManualLocalAmount({ amount: 49, currency: 'USD', bankCurrency: 'CLP', rates, fxUpdatedAt: 't' }))
            .toEqual({ localAmount: 46550, localCurrency: 'CLP', fxRate: 950, fxUpdatedAt: 't' });
        expect(quoteManualLocalAmount({ amount: 10, currency: 'USD', bankCurrency: 'MXN', rates, fxUpdatedAt: 't' })?.localAmount)
            .toBe(195);
        // Cuenta en dólares o sin moneda: no hay conversión.
        expect(quoteManualLocalAmount({ amount: 49, currency: 'USD', bankCurrency: 'USD', rates, fxUpdatedAt: 't' })).toBeNull();
        expect(quoteManualLocalAmount({ amount: 49, currency: 'USD', bankCurrency: undefined, rates, fxUpdatedAt: 't' })).toBeNull();
        expect(readManualLocalAmount({ localAmount: 46550, localCurrency: 'CLP', localFxRate: 950, localFxUpdatedAt: 't' }))
            .toEqual({ localAmount: 46550, localCurrency: 'CLP', fxRate: 950, fxUpdatedAt: 't' });
        expect(readManualLocalAmount({})).toBeNull();
    });

    it('el acceso provisional dura 7 días desde hoy o desde el vencimiento vigente', () => {
        const now = new Date('2026-12-05T00:00:00Z');
        expect(computeProvisionalUntil(null, now).toISOString()).toBe('2026-12-12T00:00:00.000Z');
        // Suscripción vigente hasta el 20: el provisional se suma después, no se pierde lo pagado.
        expect(computeProvisionalUntil(new Date('2026-12-20T00:00:00Z'), now).toISOString()).toBe('2026-12-27T00:00:00.000Z');
        // Suscripción ya vencida: cuenta desde hoy.
        expect(computeProvisionalUntil(new Date('2026-11-01T00:00:00Z'), now).toISOString()).toBe('2026-12-12T00:00:00.000Z');
        expect(PROVISIONAL_ACCESS_DAYS).toBe(7);
    });

    it('al deshacer el acceso provisional no se pierden días pagados', () => {
        const now = new Date('2026-12-06T00:00:00Z');
        const base = {
            subscriptionId: 's',
            prevStatus: 'active',
            grantedUntil: '2026-12-27T00:00:00.000Z',
        };
        // Sin cambios desde el provisional: vuelve al vencimiento anterior.
        expect(computeRevertedSubscription({
            snapshot: { ...base, created: false, prevExpiresAt: '2026-12-20T00:00:00.000Z' },
            currentExpiresAt: new Date('2026-12-27T00:00:00Z'),
            currentStatus: 'active',
            now,
        })).toEqual({ expiresAt: new Date('2026-12-20T00:00:00Z'), status: 'active' });
        // El fan pagó 30 días por otro medio entretanto: solo se descuentan los 7 provisionales.
        expect(computeRevertedSubscription({
            snapshot: { ...base, created: false, prevExpiresAt: '2026-12-20T00:00:00.000Z' },
            currentExpiresAt: new Date('2027-01-26T00:00:00Z'),
            currentStatus: 'active',
            now,
        })).toEqual({ expiresAt: new Date('2027-01-19T00:00:00Z'), status: 'active' });
        // Suscripción creada por el provisional: queda vencida.
        expect(computeRevertedSubscription({
            snapshot: { ...base, created: true, prevExpiresAt: null, prevStatus: null, grantedUntil: '2026-12-12T00:00:00.000Z' },
            currentExpiresAt: new Date('2026-12-12T00:00:00Z'),
            currentStatus: 'active',
            now,
        })).toEqual({ expiresAt: now, status: 'expired' });
    });

    it('lee el registro de acceso provisional guardado en la orden', () => {
        const snap = {
            subscriptionId: 'sub-1',
            created: true,
            prevExpiresAt: null,
            prevStatus: null,
            grantedUntil: '2026-12-12T00:00:00.000Z',
        };
        expect(readProvisionalAccess({ provisionalAccess: snap })).toEqual(snap);
        expect(readProvisionalAccess({ provisionalAccess: { created: true } })).toBeNull();
        expect(readProvisionalAccess(null)).toBeNull();
    });

    it('guarda la moneda de la cuenta y usa USD si no es válida', () => {
        const clp = normalizeBankTransferData({ ...BANK, currency: 'clp' });
        expect(clp.ok && clp.data.currency).toBe('CLP');
        const invalid = normalizeBankTransferData({ ...BANK, currency: 'EUR' });
        expect(invalid.ok && invalid.data.currency).toBe('USD');
    });
});
