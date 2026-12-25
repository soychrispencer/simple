import { buildBusinessTabs } from './panel-tree.js';

/** Mi negocio en Autos y Propiedades (los avisos se publican aparte). */
export const MARKETPLACE_BUSINESS_TABS = buildBusinessTabs({
    datos: '/panel/mi-negocio',
    apariencia: '/panel/mi-negocio/apariencia',
    direcciones: '/panel/mi-negocio/direcciones',
    horarios: '/panel/mi-negocio/horarios',
    configuraciones: '/panel/mi-negocio/configuraciones',
    equipo: '/panel/equipo',
});

/** Mi negocio en Serenatas (los servicios tienen su propia sección). */
export const SERENATAS_BUSINESS_TABS = buildBusinessTabs({
    datos: '/panel/mi-negocio',
    apariencia: '/panel/mi-negocio/apariencia',
    direcciones: '/panel/mi-negocio/direcciones',
    horarios: '/panel/mi-negocio/horarios',
    configuraciones: '/panel/mi-negocio/configuraciones',
    repertorio: '/panel/mi-negocio/repertorio',
    grupos: '/panel/mi-negocio/grupos',
});
