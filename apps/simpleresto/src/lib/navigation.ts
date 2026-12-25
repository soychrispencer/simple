/**
 * Mapa del panel: pocas áreas en el menú y, dentro de cada una, sus secciones en pestañas.
 * Cada módulo aparece solo si su flag está activo en el local (ADR-021).
 */
export type NavContext = {
    flags: Record<string, boolean>;
    hasKitchen: boolean;
    hasInventory: boolean;
    seesSales: boolean;
    seesCustomers: boolean;
    manyLocations: boolean;
};
export type NavTab = { href: string; label: string; keywords?: string };
export type NavAreaId = 'home' | 'sell' | 'orders' | 'menu' | 'customers' | 'finance' | 'team';
export type NavArea = { id: NavAreaId; label: string; tabs: NavTab[] };

export function buildAreas({ flags, hasKitchen, hasInventory, seesSales, seesCustomers, manyLocations }: NavContext): NavArea[] {
    const ordering = Boolean(flags.ordering);
    const when = (condition: unknown, tab: NavTab): NavTab[] => (condition ? [tab] : []);
    const areas: NavArea[] = [
        { id: 'home', label: 'Inicio', tabs: [{ href: '/panel', label: 'Inicio' }] },
        {
            id: 'sell',
            label: 'Vender',
            tabs: [
                ...when(ordering && flags.pos && flags.catalog, { href: '/panel/vender', label: 'Mostrador', keywords: 'vender venta punto de venta' }),
                ...when(ordering, { href: '/panel/mesas', label: 'Mesas', keywords: 'salon qr garzon' }),
                ...when(ordering && flags.settlement, { href: '/panel/caja', label: 'Caja', keywords: 'cobrar turno efectivo cierre propinas' }),
            ],
        },
        {
            id: 'orders',
            label: 'Pedidos',
            tabs: [
                ...when(ordering, { href: '/panel/pedidos', label: 'Todos', keywords: 'pedidos comandas' }),
                ...when(ordering && flags.kitchen && hasKitchen, { href: '/panel/cocina', label: 'Cocina', keywords: 'pantalla kds barra' }),
                ...when(ordering && flags.delivery, { href: '/panel/delivery', label: 'Delivery', keywords: 'reparto despacho uber' }),
            ],
        },
        {
            id: 'menu',
            label: 'Carta',
            tabs: [
                ...when(flags.catalog, { href: '/panel/menu', label: 'Productos', keywords: 'menu carta precios categorias' }),
                ...when(flags.catalog && flags.inventory && hasInventory, { href: '/panel/inventario', label: 'Inventario', keywords: 'ingredientes recetas compras stock mermas' }),
            ],
        },
        {
            id: 'customers',
            label: 'Clientes',
            tabs: [
                ...when(ordering && flags.customers, { href: '/panel/reservas', label: 'Reservas', keywords: 'lista de espera' }),
                ...when(ordering && flags.messaging, { href: '/panel/mensajes', label: 'Mensajes', keywords: 'whatsapp chat' }),
                ...when(ordering && flags.customers && seesCustomers, { href: '/panel/clientes', label: 'Clientes', keywords: 'fidelidad puntos campañas promociones cupones regalo opiniones' }),
            ],
        },
        {
            id: 'finance',
            label: 'Finanzas',
            tabs: [
                ...when(ordering && flags.settlement && seesSales, { href: '/panel/reportes', label: 'Reportes', keywords: 'ventas estadisticas' }),
                ...when(ordering && flags.settlement && seesSales, { href: '/panel/finanzas', label: 'Ganancias y deudas', keywords: 'gastos proveedores deudas cuenta corriente fiado ganancia flujo auditoria' }),
                ...when(manyLocations && seesSales, { href: '/panel/locales', label: 'Locales', keywords: 'sucursales' }),
            ],
        },
        { id: 'team', label: 'Equipo', tabs: when(flags.team, { href: '/panel/equipo', label: 'Equipo', keywords: 'turnos horas personas' }) },
    ];
    return areas.filter((area) => area.tabs.length > 0);
}

const covers = (href: string, path: string) => path === href || (href !== '/panel' && path.startsWith(`${href}/`));

export function findArea(areas: NavArea[], path: string): { area: NavArea; tab: NavTab } | null {
    for (const area of areas) {
        const tab = area.tabs.find((item) => covers(item.href, path));
        if (tab) return { area, tab };
    }
    return null;
}

export type SettingsGroupId = 'local' | 'operacion' | 'pedidos' | 'cobros' | 'clientes' | 'conexiones' | 'plan';
type SettingsEntry = { id: string; label: string; flags?: string[]; keywords?: string };
export const SETTINGS_GROUPS: Array<{ id: SettingsGroupId; label: string; hint: string; entries: SettingsEntry[] }> = [
    { id: 'local', label: 'Local', hint: 'Datos, horario e impuestos', entries: [
        { id: 'datos', label: 'Datos del local', keywords: 'nombre direccion telefono' },
        { id: 'horario', label: 'Horario de atención' },
        { id: 'impuestos', label: 'Impuestos y propina', keywords: 'iva propina' },
    ] },
    { id: 'operacion', label: 'Operación', hint: 'Mesas, cocina, inventario y avisos', entries: [
        { id: 'como-opera', label: 'Cómo opera tu local', keywords: 'mesas cocina delivery activar' },
        { id: 'estaciones', label: 'Estaciones', flags: ['kitchen', 'catalog'], keywords: 'cocina barra parrilla kds' },
        { id: 'autorizaciones', label: 'Autorizaciones', flags: ['ordering'], keywords: 'clave pin anular descuento permiso' },
        { id: 'inventario', label: 'Inventario automático', flags: ['inventory'] },
        { id: 'avisos', label: 'Avisos en este dispositivo', flags: ['ordering'], keywords: 'notificaciones' },
    ] },
    { id: 'pedidos', label: 'Pedidos en línea', hint: 'Menú público, tótem y delivery', entries: [
        { id: 'menu-publico', label: 'Menú público', flags: ['public_menu', 'catalog'], keywords: 'enlace carta digital' },
        { id: 'telefono-del-cliente', label: 'Desde el teléfono del cliente', flags: ['ordering', 'catalog'], keywords: 'retiro pagar garzon' },
        { id: 'totem', label: 'Tótem de autoservicio', flags: ['kiosk', 'ordering'] },
        { id: 'uber-direct', label: 'Uber Direct', flags: ['delivery', 'ordering'], keywords: 'reparto delivery' },
        { id: 'apps-delivery', label: 'Uber Eats y Rappi', flags: ['channels', 'ordering'] },
    ] },
    { id: 'cobros', label: 'Cobros y boletas', hint: 'Mercado Pago y SII', entries: [
        { id: 'mercadopago', label: 'Mercado Pago', flags: ['settlement'], keywords: 'point terminal tarjeta' },
        { id: 'boleta', label: 'Boleta electrónica', flags: ['settlement'], keywords: 'sii openfactura' },
    ] },
    { id: 'clientes', label: 'Clientes', hint: 'Fidelidad, reservas y WhatsApp', entries: [
        { id: 'fidelidad', label: 'Programa de fidelidad', flags: ['customers'], keywords: 'puntos visitas premio' },
        { id: 'reservas', label: 'Reservas y lista de espera', flags: ['customers'] },
        { id: 'opiniones', label: 'Opiniones', flags: ['customers', 'ordering'] },
        { id: 'whatsapp', label: 'WhatsApp', flags: ['messaging', 'ordering'], keywords: 'asistente mensajes' },
    ] },
    { id: 'conexiones', label: 'Asistentes y conexiones', hint: 'IA, API y otros sistemas', entries: [
        { id: 'ia', label: 'Asistente de IA', flags: ['ai'] },
        { id: 'integraciones', label: 'API y asistentes externos', flags: ['api'], keywords: 'mcp llave contabilidad' },
    ] },
    { id: 'plan', label: 'Plan y locales', hint: 'Suscripción y sucursales', entries: [
        { id: 'plan', label: 'Tu plan' },
        { id: 'locales', label: 'Agregar locales', keywords: 'sucursal' },
    ] },
];

const entryVisible = (entry: SettingsEntry, flags: Record<string, boolean>) => (entry.flags ?? []).every((flag) => flags[flag]);

export function visibleSettings(flags: Record<string, boolean>) {
    return SETTINGS_GROUPS
        .map((group) => ({ ...group, entries: group.entries.filter((entry) => entryVisible(entry, flags)) }))
        .filter((group) => group.entries.length > 0);
}

export function settingsGroupOf(entryId: string): SettingsGroupId | null {
    return SETTINGS_GROUPS.find((group) => group.entries.some((entry) => entry.id === entryId))?.id ?? null;
}

/** Enlace a un ajuste: abre su grupo y baja hasta él. */
export function settingsHref(entryId: string): string {
    return `/panel/ajustes?s=${settingsGroupOf(entryId) ?? 'local'}#${entryId}`;
}
