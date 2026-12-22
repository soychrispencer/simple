/** Rutas de primer nivel con página estática propia (no son perfiles públicos). */
const RESERVED_TOP_LEVEL_SEGMENTS = new Set([
    'panel',
    'auth',
    'profesionales',
    'privacidad',
    'novedades',
    'terminos',
    'cancelar',
    'mi-cita',
    'nps',
    'para',
]);

/** Perfil público o vista de muestra: estas rutas usan su propia navegación. */
export function isAgendaOperatorSitePath(pathname: string): boolean {
    const path = pathname.split('?')[0]?.split('#')[0] ?? '/';
    if (path === '/') return false;

    const segments = path.split('/').filter(Boolean);
    if (segments[0]?.toLowerCase() === 'demo-rubros' && segments.length === 2) return true;
    // Reserva para insertar en otras webs: /{perfil}/reservar.
    if (segments.length === 2 && segments[1]?.toLowerCase() === 'reservar') {
        return !RESERVED_TOP_LEVEL_SEGMENTS.has(segments[0]!.toLowerCase());
    }
    if (segments.length !== 1) return false;

    return !RESERVED_TOP_LEVEL_SEGMENTS.has(segments[0]!.toLowerCase());
}

/** Header/footer de marketing SimpleAgenda (no aplica a landing ni panel). */
export function shouldShowAgendaMarketplaceChrome(pathname: string): boolean {
    const path = pathname.split('?')[0]?.split('#')[0] ?? '/';
    if (isAgendaOperatorSitePath(pathname)) return false;
    if (path === '/panel' || path.startsWith('/panel/')) return false;
    if (path.startsWith('/nps/')) return false;
    return true;
}
