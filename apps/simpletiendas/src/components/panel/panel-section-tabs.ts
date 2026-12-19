export { PanelSectionTabs } from '@simple/ui/panel';
import { ACCOUNT_HELP_TAB, ACCOUNT_PLATFORMS_TAB, type PanelSectionTabItem } from '@simple/ui/panel';

/** Configuración de tu tienda (unificada dentro de Configuración). */
export const tiendasSettingsStoreTabs: PanelSectionTabItem[] = [
    { key: 'tienda', label: 'Tienda y cobros', href: '/panel/mi-tienda' },
    { key: 'planes', label: 'Plan 0% comisión', href: '/panel/planes' },
];

/** Tu cuenta personal compartida en el ecosistema Simple. */
export const tiendasAccountSectionTabs: PanelSectionTabItem[] = [
    { key: 'datos', label: 'Datos personales', href: '/panel/mi-cuenta' },
    { key: 'ubicacion', label: 'Direcciones', href: '/panel/mi-cuenta/ubicacion' },
    { key: 'notificaciones', label: 'Notificaciones', href: '/panel/mi-cuenta/notificaciones' },
    { key: 'preferencias', label: 'Apariencia', href: '/panel/mi-cuenta/preferencias' },
    { key: 'seguridad', label: 'Seguridad', href: '/panel/mi-cuenta/seguridad' },
    ACCOUNT_PLATFORMS_TAB,
    ACCOUNT_HELP_TAB,
];
