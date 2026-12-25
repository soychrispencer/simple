export { PanelSectionTabs } from '@simple/ui/panel';
import { ACCOUNT_HELP_TAB, ACCOUNT_PLATFORMS_TAB, type PanelSectionTabItem } from '@simple/ui/panel';

/** Configuración de tu tienda. */
export const tiendasSettingsStoreTabs: PanelSectionTabItem[] = [
    { key: 'tienda', label: 'Tienda y cobros', href: '/panel/mi-tienda' },
    { key: 'planes', label: 'Plan', href: '/panel/planes' },
];

/** Tu cuenta personal. */
export const tiendasAccountSectionTabs: PanelSectionTabItem[] = [
    { key: 'datos', label: 'Datos personales', href: '/panel/mi-cuenta' },
    { key: 'seguridad', label: 'Seguridad', href: '/panel/mi-cuenta/seguridad' },
    { key: 'notificaciones', label: 'Notificaciones', href: '/panel/mi-cuenta/notificaciones' },
    { key: 'ubicacion', label: 'Direcciones', href: '/panel/mi-cuenta/ubicacion' },
    { key: 'preferencias', label: 'Apariencia', href: '/panel/mi-cuenta/preferencias' },
    ACCOUNT_PLATFORMS_TAB,
    ACCOUNT_HELP_TAB,
];
