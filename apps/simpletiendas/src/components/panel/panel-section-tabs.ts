import { buildAccountTabs, buildBusinessTabs, type PanelSectionTabItem } from '@simple/ui/panel';

export const catalogTabs: PanelSectionTabItem[] = [
    { key: 'productos', label: 'Productos', href: '/panel/productos' },
    { key: 'colecciones', label: 'Colecciones', href: '/panel/colecciones' },
];

/** Promoción: cómo traes compradores. */
export const promotionTabs: PanelSectionTabItem[] = [
    { key: 'cupones', label: 'Cupones', href: '/panel/cupones' },
    { key: 'compartir', label: 'Compartir', href: '/panel/difusion' },
];

/** Mi negocio: tu tienda. */
export const businessTabs = buildBusinessTabs({
    datos: '/panel/mi-tienda',
    entregas: '/panel/mi-tienda?s=entregas',
    configuraciones: '/panel/mi-tienda?s=pagos',
});

/** Configuración: tu cuenta, también lo que tú compras en otras tiendas. */
export const accountTabs = buildAccountTabs({
    ubicacion: '/panel/mi-cuenta/ubicacion',
    compras: '/panel/compras',
    guardados: '/panel/guardados',
    plan: '/panel/planes',
});
