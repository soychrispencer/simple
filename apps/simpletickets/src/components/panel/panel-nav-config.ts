import { buildPanelNav, createPanelMatcher } from '@simple/ui/panel';

/** Menú de Tickets. Nombres, íconos y orden vienen del árbol común de Simple. */
export function getTicketsPanelNavItems() {
    return buildPanelNav([
        { id: 'inicio', href: '/panel' },
        { id: 'eventos', href: '/panel/eventos' },
        { id: 'puerta', href: '/panel/accesos' },
        { id: 'clientes', href: '/panel/asistentes', label: 'Asistentes' },
        { id: 'mensajes', href: '/panel/mensajes' },
        { id: 'opiniones', href: '/panel/opiniones' },
        { id: 'finanzas', href: '/panel/ventas' },
        { id: 'promocion', href: '/panel/promociones' },
        { id: 'estadisticas', href: '/panel/reportes' },
        { id: 'mi-negocio', href: '/panel/configuracion' },
        { id: 'configuracion', href: '/panel/mi-cuenta' },
    ]);
}

export const isTicketsPanelNavActive = createPanelMatcher({
    ...Object.fromEntries(getTicketsPanelNavItems().map((item) => [item.href, []])),
    '/panel/ventas': ['/panel/devoluciones', '/panel/tarjetas'],
    '/panel/configuracion': ['/panel/equipo'],
    '/panel/mi-cuenta': ['/panel/planes', '/panel/desarrolladores'],
});
