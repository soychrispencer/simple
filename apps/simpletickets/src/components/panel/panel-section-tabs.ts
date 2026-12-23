export { PanelSectionTabs } from '@simple/ui/panel';
import { ACCOUNT_HELP_TAB, ACCOUNT_PLATFORMS_TAB, type PanelSectionTabItem } from '@simple/ui/panel';

/** Ventas y reportes comparten la vista operativa de ingresos. */
export const salesTabs: PanelSectionTabItem[] = [
    { key: 'ordenes', label: 'Órdenes', href: '/panel/ventas' },
    { key: 'devoluciones', label: 'Devoluciones', href: '/panel/devoluciones' },
    { key: 'tarjetas', label: 'Tarjetas de regalo', href: '/panel/tarjetas' },
    { key: 'reportes', label: 'Reportes', href: '/panel/reportes' },
];

/** Configuración de la productora (una sola puerta en menú). */
export const settingsProducerTabs: PanelSectionTabItem[] = [
    { key: 'organizador', label: 'Organizador y pagos', href: '/panel/configuracion' },
    { key: 'equipo', label: 'Equipo y roles', href: '/panel/equipo' },
    { key: 'planes', label: 'Plan y licencias', href: '/panel/planes' },
    { key: 'desarrolladores', label: 'API y webhooks', href: '/panel/desarrolladores' },
];

/** Tu cuenta personal compartida en el ecosistema Simple. */
export const accountSectionTabs: PanelSectionTabItem[] = [
    { key: 'datos', label: 'Datos personales', href: '/panel/mi-cuenta' },
    { key: 'seguridad', label: 'Seguridad', href: '/panel/mi-cuenta/seguridad' },
    { key: 'notificaciones', label: 'Notificaciones', href: '/panel/mi-cuenta/notificaciones' },
    { key: 'preferencias', label: 'Preferencias', href: '/panel/mi-cuenta/preferencias' },
    ACCOUNT_PLATFORMS_TAB,
    ACCOUNT_HELP_TAB,
];
