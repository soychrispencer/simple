import { describe, expect, it } from 'vitest';
import { buildAccountTabs, buildBusinessTabs, buildPanelNav, createPanelMatcher, withPanelAttention } from './panel-tree';

describe('árbol de los paneles', () => {
    it('ordena siempre igual, sin importar cómo lo declare la app', () => {
        const nav = buildPanelNav([
            { id: 'configuracion', href: '/c' },
            { id: 'mi-negocio', href: '/n' },
            { id: 'clientes', href: '/p', label: 'Pacientes' },
            { id: 'agenda', href: '/a' },
            { id: 'inicio', href: '/' },
            { id: 'finanzas', href: '/f' },
        ]);
        expect(nav.map((item) => item.label)).toEqual(['Inicio', 'Agenda', 'Pacientes', 'Finanzas', 'Mi negocio', 'Configuración']);
    });

    it('Mi negocio es una sección del menú y Configuración va aparte, al final', () => {
        const [business, settings] = buildPanelNav([{ id: 'configuracion', href: '/c' }, { id: 'mi-negocio', href: '/n' }]);
        expect(business.section).toBeUndefined();
        expect(settings).toMatchObject({ section: 'settings', sectionHidden: true });
    });

    it('Configuración no mezcla nada del negocio', () => {
        const account = buildAccountTabs({ plan: '/plan' }).map((tab) => tab.label);
        const business = buildBusinessTabs({ equipo: '/e', datos: '/d', configuraciones: '/p' }).map((tab) => tab.label);
        expect(business).toEqual(['Datos del negocio', 'Pagos', 'Equipo']);
        expect(account.filter((label) => business.includes(label))).toEqual([]);
    });

    it('la ruta más específica decide la sección abierta', () => {
        const isActive = createPanelMatcher({ '/panel': [], '/panel/cobros': [], '/panel/configuracion': ['/panel/cobros/como-te-pagan'], '/panel/mi-cuenta': ['/panel/configuracion/plan'] });
        expect(isActive('/panel/cobros/pagados', '/panel/cobros')).toBe(true);
        expect(isActive('/panel/cobros/como-te-pagan', '/panel/cobros')).toBe(false);
        expect(isActive('/panel/cobros/como-te-pagan', '/panel/configuracion')).toBe(true);
        expect(isActive('/panel/configuracion/plan', '/panel/mi-cuenta')).toBe(true);
        expect(isActive('/panel/otra', '/panel')).toBe(false);
    });

    it('marca la sección donde falta un paso', () => {
        const isActive = createPanelMatcher({ '/panel/a': [], '/panel/b': ['/panel/c'] });
        const items = withPanelAttention([{ href: '/panel/a' }, { href: '/panel/b' }], ['/panel/c?s=pagos#x'], isActive);
        expect(items.map((item) => Boolean((item as { attention?: boolean }).attention))).toEqual([false, true]);
    });
});
