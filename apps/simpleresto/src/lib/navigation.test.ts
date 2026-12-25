import { describe, expect, it } from 'vitest';
import { accountTabs, buildAreas, businessTabs, findArea, settingsHref, SETTINGS_GROUPS, visibleSettings } from './navigation';

const every = Object.fromEntries(['ordering', 'pos', 'catalog', 'settlement', 'kitchen', 'delivery', 'inventory', 'customers', 'messaging', 'team', 'public_menu', 'kiosk', 'channels', 'ai', 'api'].map((flag) => [flag, true]));
const owner = { flags: every, hasKitchen: true, hasInventory: true, seesSales: true, seesCustomers: true, manyLocations: true };

describe('menú del panel', () => {
    it('con todo activo sigue el árbol común y ninguna sección se repite', () => {
        const areas = buildAreas(owner);
        expect(areas.map((area) => area.label)).toEqual(['Inicio', 'Vender', 'Pedidos', 'Carta', 'Clientes', 'Mensajes', 'Opiniones', 'Finanzas', 'Promoción', 'Estadísticas', 'Equipo']);
        const hrefs = areas.flatMap((area) => area.tabs.map((tab) => tab.href));
        expect(new Set(hrefs).size).toBe(hrefs.length);
    });
    it('sin módulos queda solo Inicio y un área sin secciones no aparece', () => {
        expect(buildAreas({ flags: {}, hasKitchen: false, hasInventory: false, seesSales: false, seesCustomers: false, manyLocations: false }).map((area) => area.id)).toEqual(['inicio']);
        expect(buildAreas({ ...owner, seesSales: false, manyLocations: false }).some((area) => area.id === 'finanzas')).toBe(false);
    });
    it('encuentra el área de una página, también de sus subpáginas', () => {
        const areas = buildAreas(owner);
        expect(findArea(areas, '/panel/mesas/imprimir')?.area.id).toBe('vender');
        expect(findArea(areas, '/panel')?.area.id).toBe('inicio');
        expect(findArea(areas, '/panel/ajustes')).toBeNull();
    });
    it('cada ajuste vive en un solo grupo y su enlace lo abre', () => {
        const ids = SETTINGS_GROUPS.flatMap((group) => group.entries.map((entry) => entry.id));
        expect(new Set(ids).size).toBe(ids.length);
        expect(settingsHref('mercadopago')).toBe('/panel/ajustes?s=cobros#mercadopago');
        expect(settingsHref('plan')).toBe('/panel/mi-cuenta/plan#plan');
        expect(visibleSettings({}).map((group) => group.id)).toEqual(['local', 'operacion', 'plan']);
    });
    it('lo del local va en Mi negocio y lo de la cuenta en Configuración', () => {
        expect(businessTabs(every).map((tab) => tab.label)).toEqual(['Datos del negocio', 'Operación', 'Pedidos en línea', 'Pagos', 'Clientes y reservas']);
        expect(accountTabs(every, true).map((tab) => tab.key)).toEqual(expect.arrayContaining(['datos', 'integraciones', 'plan']));
        expect(accountTabs(every, false).some((tab) => tab.key === 'plan')).toBe(false);
    });
});
