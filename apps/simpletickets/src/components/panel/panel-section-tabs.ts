import { buildAccountTabs, buildBusinessTabs, type PanelSectionTabItem } from '@simple/ui/panel';

/** Finanzas: lo que vendes, lo que devuelves y el saldo de regalo. */
export const financeTabs: PanelSectionTabItem[] = [
    { key: 'ordenes', label: 'Ventas', href: '/panel/ventas' },
    { key: 'devoluciones', label: 'Devoluciones', href: '/panel/devoluciones' },
    { key: 'tarjetas', label: 'Tarjetas de regalo', href: '/panel/tarjetas' },
];

/** Mi negocio: tu productora. */
export const businessTabs = buildBusinessTabs({
    datos: '/panel/configuracion',
    apariencia: '/panel/configuracion?s=pagina',
    configuraciones: '/panel/configuracion?s=pagos',
    equipo: '/panel/equipo',
});

/** Configuración: tu cuenta. */
export const accountTabs = buildAccountTabs({
    integraciones: '/panel/desarrolladores',
    plan: '/panel/planes',
});
