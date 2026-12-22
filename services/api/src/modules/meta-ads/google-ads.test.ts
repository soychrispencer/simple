import { describe, expect, it } from 'vitest';
import { aggregateChannelStatus, mapGoogleStatus, normalizeAdChannels, splitBudget } from './channels.js';
import { buildGoogleAssets, buildGoogleCampaignOperations, normalizeGoogleCustomerId, readGoogleAdsConfig } from './google-client.js';

const assets = buildGoogleAssets({
    name: 'Christian Spencer Rojas Valenzuela',
    activity: 'Psicólogo/a clínico/a',
    city: 'Providencia',
    service: 'Terapia individual para adultos y jóvenes',
    online: true,
    primaryText: '¡Reserva tu hora en línea! Atención profesional, cercana y confidencial para adultos en Providencia y online.\n\n🎁 10% de descuento.',
});

describe('canales', () => {
    it('usa Meta por defecto y descarta canales desconocidos', () => {
        expect(normalizeAdChannels(undefined)).toEqual(['meta']);
        expect(normalizeAdChannels(['google', 'tiktok'])).toEqual(['google']);
        expect(normalizeAdChannels(['google', 'meta'])).toEqual(['meta', 'google']);
    });

    it('reparte el presupuesto sin perder ni inventar pesos', () => {
        expect(splitBudget(['meta'], 5000, 14)).toEqual({ metaDailyClp: 5000, googleTotalClp: 0 });
        expect(splitBudget(['google'], 5000, 14)).toEqual({ metaDailyClp: 0, googleTotalClp: 70000 });
        const both = splitBudget(['meta', 'google'], 5001, 7);
        expect(both.metaDailyClp * 7 + both.googleTotalClp).toBe(5001 * 7);
    });

    it('resume el estado sin dar por perdida una campaña que espera cuenta', () => {
        expect(aggregateChannelStatus(['active', 'rejected'])).toBe('active');
        expect(aggregateChannelStatus(['rejected', 'waiting_account'])).toBeNull();
        expect(aggregateChannelStatus(['rejected', 'failed'])).toBe('rejected');
        expect(mapGoogleStatus({ approval: 'APPROVED', review: 'REVIEWED', campaignStatus: 'ENABLED' })).toBe('active');
        expect(mapGoogleStatus({ approval: 'DISAPPROVED', review: 'REVIEWED', campaignStatus: 'ENABLED' })).toBe('rejected');
    });
});

describe('Google Ads', () => {
    it('respeta los límites del anuncio y no usa barras de género', () => {
        expect(assets.headlines.length).toBeGreaterThanOrEqual(3);
        expect(assets.headlines.every((text) => text.length <= 30)).toBe(true);
        expect(assets.descriptions.length).toBeGreaterThanOrEqual(2);
        expect(assets.descriptions.every((text) => text.length <= 90 && !text.includes('!') && !text.includes('🎁'))).toBe(true);
        expect(assets.headlines).toContain('Psicólogo clínico');
        expect(assets.keywords).toContain('psicólogo en providencia');
        expect(assets.keywords).toContain('psicólogo clínico online');
    });

    it('crea la campaña con presupuesto total y fecha de término', () => {
        const operations = buildGoogleCampaignOperations({
            customerId: '1234567890',
            name: 'Simple · prueba',
            totalBudgetClp: 70000,
            startAt: new Date('2026-12-14T15:00:00Z'),
            endAt: new Date('2026-12-28T15:00:00Z'),
            destinationUrl: 'https://simpleagenda.app/christian',
            assets,
            geo: { mode: 'local', city: 'Providencia', radiusKm: 17 },
        }) as any[];
        expect(operations[0].campaignBudgetOperation.create).toMatchObject({ period: 'CUSTOM_PERIOD', totalAmountMicros: '70000000000' });
        expect(operations[1].campaignOperation.create.endDateTime).toBe('2026-12-28 12:00:00');
        expect(operations.filter((item) => item.adGroupCriterionOperation)).toHaveLength(assets.keywords.length);
    });

    it('solo se activa con credenciales completas', () => {
        const account = JSON.stringify({ client_email: 'ads@simple.iam.gserviceaccount.com', private_key: 'x' });
        expect(readGoogleAdsConfig({})).toBeNull();
        expect(readGoogleAdsConfig({ GOOGLE_ADS_SERVICE_ACCOUNT_JSON: Buffer.from(account).toString('base64'), GOOGLE_ADS_MANAGER_ID: '123-456-7890' })?.managerId).toBe('1234567890');
        expect(normalizeGoogleCustomerId('12345')).toBeNull();
    });
});
