import { describe, expect, it } from 'vitest';
import { buildAreas, findArea, settingsHref, SETTINGS_GROUPS, visibleSettings } from './navigation';

const every = Object.fromEntries(['ordering', 'pos', 'catalog', 'settlement', 'kitchen', 'delivery', 'inventory', 'customers', 'messaging', 'team', 'public_menu', 'kiosk', 'channels', 'ai', 'api'].map((flag) => [flag, true]));
const owner = { flags: every, hasKitchen: true, hasInventory: true, seesSales: true, seesCustomers: true, manyLocations: true };

describe('menú del panel', () => {
    it('con todo activo son seis áreas y ninguna sección se repite', () => {
        const areas = buildAreas(owner);
        expect(areas.map((area) => area.label)).toEqual(['Inicio', 'Vender', 'Pedidos', 'Carta', 'Clientes', 'Negocio']);
        const hrefs = areas.flatMap((area) => area.tabs.map((tab) => tab.href));
        expect(new Set(hrefs).size).toBe(hrefs.length);
    });
    it('sin módulos queda solo Inicio y un área sin secciones no aparece', () => {
        expect(buildAreas({ flags: {}, hasKitchen: false, hasInventory: false, seesSales: false, seesCustomers: false, manyLocations: false }).map((area) => area.id)).toEqual(['home']);
        expect(buildAreas({ ...owner, seesSales: false, manyLocations: false }).find((area) => area.id === 'business')?.tabs.map((tab) => tab.label)).toEqual(['Equipo']);
    });
    it('encuentra el área de una página, también de sus subpáginas', () => {
        const areas = buildAreas(owner);
        expect(findArea(areas, '/panel/mesas/imprimir')?.area.id).toBe('sell');
        expect(findArea(areas, '/panel')?.area.id).toBe('home');
        expect(findArea(areas, '/panel/ajustes')).toBeNull();
    });
    it('cada ajuste vive en un solo grupo y su enlace lo abre', () => {
        const ids = SETTINGS_GROUPS.flatMap((group) => group.entries.map((entry) => entry.id));
        expect(new Set(ids).size).toBe(ids.length);
        expect(settingsHref('mercadopago')).toBe('/panel/ajustes?s=cobros#mercadopago');
        expect(visibleSettings({}).map((group) => group.id)).toEqual(['local', 'operacion', 'plan']);
    });
});
