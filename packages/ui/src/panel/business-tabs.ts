import type { PanelSectionTabItem } from './panel-section-tabs.js';

/** Tu negocio dentro de Configuración, en Autos y Propiedades (los avisos se publican aparte). */
export const MARKETPLACE_BUSINESS_TABS: PanelSectionTabItem[] = [
    { key: 'pagina', label: 'Datos del negocio', href: '/panel/mi-negocio' },
    { key: 'pagina-publica', label: 'Página pública', href: '/panel/mi-negocio/apariencia' },
    { key: 'direcciones', label: 'Direcciones', href: '/panel/mi-negocio/direcciones' },
    { key: 'horarios', label: 'Horario', href: '/panel/mi-negocio/horarios' },
    { key: 'configuraciones', label: 'Pagos y políticas', href: '/panel/mi-negocio/configuraciones' },
];

/** Tu negocio dentro de Configuración, en Serenatas (los servicios tienen su propia sección). */
export const SERENATAS_BUSINESS_TABS: PanelSectionTabItem[] = [
    { key: 'datos', label: 'Datos del negocio', href: '/panel/mi-negocio' },
    { key: 'apariencia', label: 'Página pública', href: '/panel/mi-negocio/apariencia' },
    { key: 'direcciones', label: 'Direcciones', href: '/panel/mi-negocio/direcciones' },
    { key: 'horarios', label: 'Horario', href: '/panel/mi-negocio/horarios' },
    { key: 'repertorio', label: 'Repertorio', href: '/panel/mi-negocio/repertorio' },
    { key: 'grupos', label: 'Grupos', href: '/panel/mi-negocio/grupos' },
    { key: 'configuraciones', label: 'Pagos y políticas', href: '/panel/mi-negocio/configuraciones' },
];
