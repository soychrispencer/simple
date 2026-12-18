export { PanelSectionTabs } from '@simple/ui/panel';
import { ACCOUNT_HELP_TAB, ACCOUNT_PLATFORMS_TAB, type PanelSectionTabItem } from '@simple/ui/panel';

export type AgendaPanelTab = PanelSectionTabItem;

/** Mi página: todo lo que ven tus clientes y cómo te promocionas. */
export const myPageTabs: PanelSectionTabItem[] = [
    { key: 'contenido', label: 'Contenido', href: '/panel/mi-pagina' },
    { key: 'diseno', label: 'Diseño', href: '/panel/mi-pagina/diseno' },
    { key: 'compartir', label: 'Compartir', href: '/panel/mi-pagina/compartir' },
    { key: 'publicidad', label: 'Publicidad', href: '/panel/publicidad' },
];

/** Servicios y horarios: qué ofreces, cuándo, dónde y cómo te pueden reservar. */
export const availabilityTabs: PanelSectionTabItem[] = [
    { key: 'servicios', label: 'Servicios', href: '/panel/mis-servicios' },
    { key: 'horarios', label: 'Horarios', href: '/panel/disponibilidad' },
    { key: 'atencion', label: 'Dónde atiendes', href: '/panel/disponibilidad/atencion' },
    { key: 'reservas', label: 'Reglas de reserva', href: '/panel/disponibilidad/reservas' },
];

/** Configuración: ajustes que se hacen una vez (va al final del menú). */
export const settingsTabs: PanelSectionTabItem[] = [
    { key: 'general', label: 'General', href: '/panel/configuracion' },
    { key: 'avisos', label: 'Avisos de citas', href: '/panel/configuracion/avisos' },
    { key: 'integraciones', label: 'Integraciones', href: '/panel/configuracion/integraciones' },
    { key: 'equipo', label: 'Equipo', href: '/panel/configuracion/equipo' },
    { key: 'plan', label: 'Plan y facturación', href: '/panel/configuracion/plan' },
];

/** Cobros: lo que te deben, lo que te pagaron y cómo te pagan. */
export const paymentsTabs: PanelSectionTabItem[] = [
    { key: 'por-cobrar', label: 'Por cobrar', href: '/panel/cobros' },
    { key: 'pagados', label: 'Pagados', href: '/panel/cobros/pagados' },
    { key: 'como-te-pagan', label: 'Cómo te pagan', href: '/panel/cobros/como-te-pagan' },
];

/** Tu cuenta (dentro de Configuración): mismas rutas /panel/mi-cuenta que el resto de Simple. */
export const accountSectionTabs: PanelSectionTabItem[] = [
    { key: 'datos', label: 'Datos personales', href: '/panel/mi-cuenta' },
    { key: 'seguridad', label: 'Seguridad', href: '/panel/mi-cuenta/seguridad' },
    { key: 'notificaciones', label: 'Notificaciones', href: '/panel/mi-cuenta/notificaciones' },
    { key: 'preferencias', label: 'Preferencias', href: '/panel/mi-cuenta/preferencias' },
    { key: 'invita', label: 'Invita y gana', href: '/panel/mi-cuenta/invita' },
    ACCOUNT_PLATFORMS_TAB,
    ACCOUNT_HELP_TAB,
];
