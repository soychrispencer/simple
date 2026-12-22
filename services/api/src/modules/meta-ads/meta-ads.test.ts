import { describe, expect, it, vi } from 'vitest';

vi.mock('../../db/index.js', () => ({ db: {} }));
vi.mock('../../lib/gemini.js', () => ({ generateGeminiText: vi.fn() }));

import { fallbackMetaAdCopy, isSafeMetaAdCopy } from './copy.js';
import { launchMetaCampaign, readMetaAdsConfig, targetingFor } from './graph-client.js';
import { quoteMetaAds, validateMetaAdsBudget } from './pricing.js';
import { isAllowedMetaAdImageUrl, mapMetaEffectiveStatus, normalizeMetaAudience, parseMetaAdRef } from './service.js';

describe('precios de publicidad en Meta', () => {
    it('cobra presupuesto + comisión redondeada', () => {
        expect(quoteMetaAds(5000, 7, 20, 0)).toEqual({ dailyBudgetClp: 5000, durationDays: 7, budgetClp: 35000, feeClp: 7000, vatClp: 0, chargeClp: 42000, feePercent: 20, vatPercent: 0 });
        expect(quoteMetaAds(3333, 3, 15).feeClp).toBe(1500);
    });

    it('suma IVA (19 %) sobre presupuesto y tarifa', () => {
        const quote = quoteMetaAds(5000, 7, 10);
        expect(quote).toMatchObject({ budgetClp: 35000, feeClp: 3500, vatClp: 7315, chargeClp: 45815, vatPercent: 19 });
    });

    it('rechaza presupuestos y plazos fuera de rango', () => {
        expect(validateMetaAdsBudget(2000, 7).ok).toBe(false);
        expect(validateMetaAdsBudget(5000, 2).ok).toBe(false);
        expect(validateMetaAdsBudget(5000, 31).ok).toBe(false);
        expect(validateMetaAdsBudget('5000', '7')).toEqual({ ok: true, daily: 5000, days: 7 });
    });
});

describe('textos del anuncio', () => {
    it('el texto de respaldo usa solo datos reales e invita a reservar', () => {
        const copy = fallbackMetaAdCopy({ vertical: 'agenda', name: 'Ana Pérez', activity: 'Psicóloga', city: 'Ñuñoa', modality: ['online'], offer: 'Sesión de psicoterapia', price: '$35.000', description: null });
        expect(copy.headline).toBe('Reserva con Ana Pérez');
        expect(copy.primaryText).toContain('Sesión de psicoterapia online');
        expect(copy.primaryText).toContain('Desde $35.000');
        expect(copy.primaryText).toContain('Reserva tu hora');
    });

    it('bloquea frases sobre la condición de quien lee y promesas', () => {
        expect(isSafeMetaAdCopy({ headline: '¿Tienes ansiedad?', primaryText: 'Agenda hoy' })).toBe(false);
        expect(isSafeMetaAdCopy({ headline: 'Terapia', primaryText: 'Resultados garantizados' })).toBe(false);
        expect(isSafeMetaAdCopy({ headline: 'Terapia online', primaryText: 'Reserva tu hora.' })).toBe(true);
    });
});

describe('estado y atribución', () => {
    it('traduce el estado de Meta', () => {
        expect(mapMetaEffectiveStatus('PENDING_REVIEW', null)).toBe('in_review');
        expect(mapMetaEffectiveStatus('ACTIVE', null)).toBe('active');
        expect(mapMetaEffectiveStatus('DISAPPROVED', null)).toBe('rejected');
        expect(mapMetaEffectiveStatus('ACTIVE', new Date('2020-01-01'))).toBe('completed');
    });

    it('reconoce solo referencias válidas', () => {
        expect(parseMetaAdRef('sa-0F8FAD5B-D9CB-469F-A165-70867728950E')).toBe('0f8fad5b-d9cb-469f-a165-70867728950e');
        expect(parseMetaAdRef('sa-123')).toBeNull();
        expect(parseMetaAdRef(undefined)).toBeNull();
    });
});

describe('Marketing API', () => {
    it('sin claves no hay configuración', () => {
        expect(readMetaAdsConfig({})).toBeNull();
        expect(readMetaAdsConfig({ META_ADS_ACCESS_TOKEN: 't', META_ADS_ACCOUNT_ID: 'act_123', META_ADS_PAGE_ID: 'p' })).toMatchObject({ adAccountId: '123' });
    });

    it('segmenta por comuna o todo Chile', () => {
        expect(targetingFor({ mode: 'local', city: 'Ñuñoa', radiusKm: 20 }, 'k1').geo_locations).toEqual({ cities: [{ key: 'k1', radius: 20, distance_unit: 'kilometer' }] });
        expect(targetingFor({ mode: 'country' }, null).geo_locations).toEqual({ countries: ['CL'] });
        expect(targetingFor({ mode: 'country' }, null)).toMatchObject({ age_min: 18, age_max: 65, targeting_automation: { advantage_audience: 1 } });
        expect(targetingFor({ mode: 'country', ageMin: 25, ageMax: 45 }, null)).toMatchObject({ age_min: 25, age_max: 45, targeting_automation: { advantage_audience: 0 } });
    });

    it('valida el público elegido', () => {
        expect(normalizeMetaAudience({ mode: 'local', radiusKm: 25, ageMin: 30, ageMax: 20 }, 'Ñuñoa')).toEqual({ mode: 'local', city: 'Ñuñoa', radiusKm: 25, ageMin: 30, ageMax: 30 });
        expect(normalizeMetaAudience({ mode: 'local', radiusKm: 5 }, 'Ñuñoa').radiusKm).toBe(17);
        expect(normalizeMetaAudience({ mode: 'local' }, null)).toEqual({ mode: 'country', city: null, ageMin: 18, ageMax: 65 });
        expect(normalizeMetaAudience({ ageMin: 10 }, null).ageMin).toBe(18);
    });

    it('solo acepta imágenes del almacenamiento de Simple', () => {
        expect(isAllowedMetaAdImageUrl('https://media.simpleplataforma.app/a.jpg')).toBe(true);
        expect(isAllowedMetaAdImageUrl('https://pub-1.r2.dev/a.jpg')).toBe(true);
        expect(isAllowedMetaAdImageUrl('https://evil.com/a.jpg')).toBe(false);
        expect(isAllowedMetaAdImageUrl('http://media.simpleplataforma.app/a.jpg')).toBe(false);
    });

    it('crea campaña, conjunto, creatividad y anuncio, y los activa', async () => {
        const calls: Array<{ path: string; body: Record<string, string> }> = [];
        const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
            const path = new URL(url).pathname.replace(/^\/v[\d.]+\//, '');
            const body = init?.body ? Object.fromEntries(new URLSearchParams(String(init.body))) : Object.fromEntries(new URL(url).searchParams);
            calls.push({ path, body });
            const reply = path === 'search' ? { data: [{ key: 'city-1', type: 'city', country_code: 'CL' }] }
                : path.endsWith('/adimages') ? { images: { x: { hash: 'h1' } } }
                : path.endsWith('/campaigns') ? { id: 'c1' }
                : path.endsWith('/adsets') ? { id: 's1' }
                : path.endsWith('/adcreatives') ? { id: 'cr1' }
                : path.endsWith('/ads') ? { id: 'a1' }
                : { success: true };
            return new Response(JSON.stringify(reply), { status: 200 });
        });
        const result = await launchMetaCampaign(
            { accessToken: 't', adAccountId: '123', pageId: 'p1', instagramUserId: 'ig1' },
            {
                name: 'Prueba', dailyBudgetClp: 5000, startAt: new Date('2027-01-01'), endAt: new Date('2027-01-08'),
                destinationUrl: 'https://simpleagenda.app/ana?ref=sa-x', headline: 'Reserva', primaryText: 'Texto',
                imageUrl: 'https://img/x.jpg', callToAction: 'BOOK_NOW', geo: { mode: 'local', city: 'Ñuñoa', radiusKm: 20 },
            },
            fetchMock as unknown as typeof fetch,
        );
        expect(result).toEqual({ campaignId: 'c1', adSetId: 's1', creativeId: 'cr1', adId: 'a1' });
        const adset = calls.find((call) => call.path === 'act_123/adsets')!.body;
        expect(adset.daily_budget).toBe('5000');
        expect(adset.status).toBe('PAUSED');
        expect(JSON.parse(adset.targeting).geo_locations.cities[0].key).toBe('city-1');
        const creative = JSON.parse(calls.find((call) => call.path === 'act_123/adcreatives')!.body.object_story_spec);
        expect(creative).toMatchObject({ page_id: 'p1', instagram_user_id: 'ig1', link_data: { image_hash: 'h1', call_to_action: { type: 'BOOK_NOW' } } });
        expect(calls.at(-1)).toMatchObject({ path: 'c1', body: { status: 'ACTIVE' } });
    });
});

describe('tarifa, saldo y oferta', () => {
    it('cobra 20 % en Gratis y 10 % en planes pagados', async () => {
        const { metaAdsFeePercent } = await import('./pricing.js');
        expect(metaAdsFeePercent({}, false)).toBe(20);
        expect(metaAdsFeePercent({}, true)).toBe(10);
        expect(metaAdsFeePercent({ META_ADS_FEE_PERCENT_PAID: '12' }, true)).toBe(12);
    });

    it('devuelve como saldo lo no gastado con su tarifa proporcional', async () => {
        const { unspentMetaAdCredit } = await import('./service.js');
        expect(unspentMetaAdCredit({ budgetClp: 35000, feeClp: 7000, spendClp: 30000 })).toBe(6000);
        expect(unspentMetaAdCredit({ budgetClp: 35000, feeClp: 7000, spendClp: 34800 })).toBe(0);
        expect(unspentMetaAdCredit({ budgetClp: 35000, feeClp: 3500, spendClp: 0 })).toBe(38500);
        expect(unspentMetaAdCredit({ budgetClp: 35000, feeClp: 3500, vatClp: 7315, spendClp: 0 })).toBe(45815);
    });

    it('solo acepta ofertas de 10, 15 o 20 %', async () => {
        const { normalizeMetaAdOffer, metaAdOfferLine } = await import('./service.js');
        expect(normalizeMetaAdOffer('15')).toBe(15);
        expect(normalizeMetaAdOffer(50)).toBeNull();
        expect(metaAdOfferLine(10)).toContain('10% de descuento');
    });
});

describe('estimación y correos', () => {
    it('interpola el alcance diario para el presupuesto elegido', async () => {
        const { interpolateDeliveryCurve } = await import('./graph-client.js');
        const curve = [{ spend: 0, reach: 0, actions: 0 }, { spend: 4000, reach: 2000, actions: 20 }, { spend: 8000, reach: 3000, actions: 30 }];
        expect(interpolateDeliveryCurve(curve, 6000)).toEqual({ reach: 2500, actions: 25 });
        expect(interpolateDeliveryCurve([], 5000)).toEqual({ reach: null, actions: null });
    });

    it('el resumen final dice cuánto costó cada reserva y el saldo', async () => {
        const { buildMetaAdsEmail } = await import('./emails.js');
        const campaign = { id: 'c1', headline: 'Reserva', spendClp: 30000, clicks: 120, impressions: 9000, vertical: 'agenda' } as never;
        const mail = buildMetaAdsEmail('results', { campaign, creditClp: 6000, bookings: 6, bookedAmountClp: 210000 });
        expect(mail.body).toContain('6 reservas');
        expect(mail.body).toContain('$5.000');
        expect(mail.body).toContain('$6.000 de saldo');
        expect(mail.panelPath).toBe('/panel/publicidad?repetir=c1');
    });
});
