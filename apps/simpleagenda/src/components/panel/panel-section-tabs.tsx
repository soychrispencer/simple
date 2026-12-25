import { buildAccountTabs, buildBusinessTabs, type PanelSectionTabItem } from '@simple/ui/panel';

export { PanelSectionTabs } from '@simple/ui/panel';

/** Mi negocio: lo que ven y usan tus clientes para reservar. */
export const businessTabs = buildBusinessTabs({
    datos: '/panel/configuracion',
    apariencia: '/panel/mi-pagina',
    direcciones: '/panel/disponibilidad/atencion',
    horarios: '/panel/disponibilidad',
    reservas: '/panel/disponibilidad/reservas',
    configuraciones: '/panel/cobros/como-te-pagan',
    avisos: '/panel/configuracion/avisos',
    equipo: '/panel/configuracion/equipo',
});

/** Configuración: tu cuenta. */
export const accountTabs = buildAccountTabs({
    integraciones: '/panel/configuracion/integraciones',
    plan: '/panel/configuracion/plan',
    invita: '/panel/mi-cuenta/invita',
});

/** Mi negocio › Página pública. */
export const myPageTabs: PanelSectionTabItem[] = [
    { key: 'contenido', label: 'Contenido', href: '/panel/mi-pagina' },
    { key: 'diseno', label: 'Diseño', href: '/panel/mi-pagina/diseno' },
    { key: 'compartir', label: 'Compartir', href: '/panel/mi-pagina/compartir' },
];

/** Finanzas: lo que te deben y lo que te pagaron. */
export const financeTabs: PanelSectionTabItem[] = [
    { key: 'por-cobrar', label: 'Por cobrar', href: '/panel/cobros' },
    { key: 'pagados', label: 'Pagados', href: '/panel/cobros/pagados' },
];

/** Promoción: cómo atraes y llenas horas libres. */
export const promotionTabs: PanelSectionTabItem[] = [
    { key: 'anuncios', label: 'Anuncios', href: '/panel/publicidad' },
    { key: 'descuentos', label: 'Descuentos', href: '/panel/mis-servicios/promociones' },
];
