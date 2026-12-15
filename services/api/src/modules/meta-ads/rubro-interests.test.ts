import { describe, expect, it, vi } from 'vitest';
import { metaInterestsForProfession } from './rubro-interests.js';
import { launchMetaCampaign, resolveMetaCityKey, targetingFor, withEnoughAudience } from './graph-client.js';

const config = { accessToken: 't', adAccountId: '123', pageId: 'p1', instagramUserId: 'ig1' };

function metaMock(handlers: Record<string, unknown | ((body: Record<string, string>) => unknown)>) {
    const calls: Array<{ path: string; body: Record<string, string> }> = [];
    const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
        const path = new URL(url).pathname.replace(/^\/v[\d.]+\//, '');
        const body = init?.body ? Object.fromEntries(new URLSearchParams(String(init.body))) : Object.fromEntries(new URL(url).searchParams);
        calls.push({ path, body });
        const key = Object.keys(handlers).find((item) => path === item || path.endsWith(item));
        const reply = key ? handlers[key] : { success: true };
        return new Response(JSON.stringify(typeof reply === 'function' ? reply(body) : reply), { status: 200 });
    });
    return { calls, fetchMock: fetchMock as unknown as typeof fetch };
}

describe('intereses según el rubro', () => {
    it('reconoce profesiones con o sin tildes y mayúsculas', () => {
        expect(metaInterestsForProfession('Psicóloga clínica')?.label).toBe('Psicología');
        expect(metaInterestsForProfession('NUTRICIONISTA')?.label).toBe('Nutrición');
        expect(metaInterestsForProfession('Barbero')?.label).toBe('Barbería');
        expect(metaInterestsForProfession('Manicurista')?.label).toBe('Uñas');
        expect(metaInterestsForProfession('Kinesiólogo')?.label).toBe('Kinesiología y rehabilitación');
    });

    it('sin una regla segura no inventa intereses', () => {
        expect(metaInterestsForProfession('Contador')).toBeNull();
        expect(metaInterestsForProfession(null)).toBeNull();
        expect(metaInterestsForProfession('Espacio de trabajo')).toBeNull();
    });
});

describe('público del anuncio', () => {
    it('muestra solo en Facebook e Instagram y respeta los intereses', () => {
        const spec = targetingFor({ mode: 'country', interests: [{ id: '1', name: 'Psicología' }] }, null);
        expect(spec.publisher_platforms).toEqual(['facebook', 'instagram']);
        expect(spec.flexible_spec).toEqual([{ interests: [{ id: '1', name: 'Psicología' }] }]);
        expect(spec.targeting_automation.advantage_audience).toBe(0);
        expect(targetingFor({ mode: 'country' }, null).flexible_spec).toBeUndefined();
    });

    it('las comunas de Santiago (subcity) sí se reconocen', async () => {
        const { fetchMock } = metaMock({ search: { data: [
            { key: 'otra', name: 'Pedro de Valdivia', type: 'subcity', country_code: 'CL' },
            { key: 'prov', name: 'Providencia', type: 'subcity', country_code: 'CL' },
        ] } });
        expect(await resolveMetaCityKey(config, 'Providencia', fetchMock)).toBe('prov');
    });

    it('prefiere la ciudad cuando el nombre coincide y no confunde tildes', async () => {
        const { fetchMock } = metaMock({ search: { data: [
            { key: 'sub', name: 'Valdivia', type: 'subcity', country_code: 'CL' },
            { key: 'ciudad', name: 'Valdivia', type: 'city', country_code: 'CL' },
        ] } });
        expect(await resolveMetaCityKey(config, 'valdívia', fetchMock)).toBe('ciudad');
    });

    it('quita los intereses si el público queda muy chico', async () => {
        const chico = metaMock({ reachestimate: { data: { users_lower_bound: 5000 } } });
        const geo = { mode: 'local' as const, city: 'X', interests: [{ id: '1', name: 'A' }] };
        expect((await withEnoughAudience(config, geo, 'k', chico.fetchMock)).interests).toBeNull();
        const grande = metaMock({ reachestimate: { data: { users_lower_bound: 900000 } } });
        expect((await withEnoughAudience(config, geo, 'k', grande.fetchMock)).interests).toHaveLength(1);
        const falla = vi.fn(async () => new Response(JSON.stringify({ error: { message: 'x' } }), { status: 400 }));
        expect((await withEnoughAudience(config, geo, 'k', falla as unknown as typeof fetch)).interests).toBeNull();
    });
});

describe('lanzamiento', () => {
    const spec = {
        name: 'Prueba', dailyBudgetClp: 5000, startAt: new Date('2027-01-01'), endAt: new Date('2027-01-08'),
        destinationUrl: 'https://simpleagenda.app/ana', headline: 'Reserva', primaryText: 'Texto',
        imageUrl: null, callToAction: 'BOOK_NOW',
    };

    it('no publica en todo Chile si Meta no reconoce la comuna', async () => {
        const { fetchMock, calls } = metaMock({ search: { data: [] } });
        await expect(launchMetaCampaign(config, { ...spec, geo: { mode: 'local', city: 'Comuna inventada' } }, fetchMock)).rejects.toThrow(/comuna/);
        expect(calls.some((call) => call.path.endsWith('/campaigns'))).toBe(false);
    });

    it('optimiza por visitas a la página con intereses del rubro', async () => {
        const { fetchMock, calls } = metaMock({
            search: { data: [{ key: 'k1', name: 'Ñuñoa', type: 'subcity', country_code: 'CL' }] },
            reachestimate: { data: { users_lower_bound: 500000 } },
            '/campaigns': { id: 'c1' }, '/adsets': { id: 's1' }, '/adcreatives': { id: 'cr1' }, '/ads': { id: 'a1' },
        });
        await launchMetaCampaign(config, { ...spec, geo: { mode: 'local', city: 'Ñuñoa', interests: [{ id: '1', name: 'Psicología' }] } }, fetchMock);
        const adset = calls.find((call) => call.path === 'act_123/adsets')!.body;
        expect(adset.optimization_goal).toBe('LANDING_PAGE_VIEWS');
        const targeting = JSON.parse(adset.targeting);
        expect(targeting.geo_locations.cities[0].key).toBe('k1');
        expect(targeting.publisher_platforms).toEqual(['facebook', 'instagram']);
        expect(targeting.flexible_spec[0].interests[0].id).toBe('1');
    });
});
