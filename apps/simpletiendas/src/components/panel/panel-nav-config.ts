import { buildPanelNav, createPanelMatcher } from '@simple/ui/panel';

/** Menú de Tiendas. Nombres, íconos y orden vienen del árbol común de Simple. */
export function getTiendasPanelNavItems() {
    return buildPanelNav([
        { id: 'inicio', href: '/panel' },
        { id: 'pedidos', href: '/panel/pedidos' },
        { id: 'catalogo', href: '/panel/productos' },
        { id: 'mensajes', href: '/panel/preguntas', label: 'Preguntas' },
        { id: 'opiniones', href: '/panel/resenas' },
        { id: 'promocion', href: '/panel/cupones' },
        { id: 'estadisticas', href: '/panel/estadisticas' },
        { id: 'compras', href: '/panel/compras' },
        { id: 'mi-negocio', href: '/panel/mi-tienda' },
        { id: 'configuracion', href: '/panel/mi-cuenta' },
    ]);
}

export const isTiendasPanelNavActive = createPanelMatcher({
    ...Object.fromEntries(getTiendasPanelNavItems().map((item) => [item.href, []])),
    '/panel/productos': ['/panel/colecciones', '/panel/publicar'],
    '/panel/cupones': ['/panel/difusion'],
    '/panel/compras': ['/panel/guardados'],
    '/panel/mi-cuenta': ['/panel/planes'],
});
