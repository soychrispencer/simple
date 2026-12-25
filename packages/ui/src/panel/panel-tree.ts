import type { ComponentType } from 'react';
import {
    IconActivity,
    IconAddressBook,
    IconBell,
    IconBookmark,
    IconBuildingStore,
    IconCalendarEvent,
    IconCash,
    IconChartBar,
    IconCompass,
    IconHome,
    IconListDetails,
    IconLivePhoto,
    IconMap,
    IconMessageCircle,
    IconMusic,
    IconPackage,
    IconPhoto,
    IconQrcode,
    IconSettings,
    IconShoppingBag,
    IconShoppingBagPlus,
    IconSparkles,
    IconSpeakerphone,
    IconStar,
    IconToolsKitchen2,
    IconUsers,
    IconUsersGroup,
} from '@tabler/icons-react';
import type { PanelSectionTabItem } from './panel-section-tabs.js';

/**
 * El árbol de los paneles de Simple. Es el único lugar donde se decide el nombre, el ícono y el orden
 * de cada sección; cada app solo dice cuáles usa y dónde están.
 *
 * Tronco (igual en todas): Inicio, Clientes, Mensajes, Opiniones, Finanzas, Promoción, Estadísticas,
 * Mi negocio y Configuración. Ramas (propias de cada oficio): el trabajo diario y lo que ofreces.
 *
 * - Mi negocio: todo lo que ven o usan tus clientes (datos, página, direcciones, horario, pagos, equipo).
 * - Configuración: solo tu cuenta (datos personales, seguridad, avisos, conexiones y plan).
 */
type PanelIcon = ComponentType<{ size?: number; stroke?: number }>;
type TreeSection = { label: string; icon: PanelIcon };

const SECTIONS = {
    inicio: { label: 'Inicio', icon: IconHome },
    // Trabajo diario: cada app, el suyo.
    explorar: { label: 'Explorar', icon: IconCompass },
    'en-vivo': { label: 'En vivo', icon: IconLivePhoto },
    actividad: { label: 'Mi actividad', icon: IconActivity },
    vender: { label: 'Vender', icon: IconShoppingBagPlus },
    solicitudes: { label: 'Solicitudes', icon: IconBell },
    invitaciones: { label: 'Invitaciones', icon: IconUsersGroup },
    pedidos: { label: 'Pedidos', icon: IconListDetails },
    agenda: { label: 'Agenda', icon: IconCalendarEvent },
    serenatas: { label: 'Serenatas', icon: IconMusic },
    mapa: { label: 'Mapa', icon: IconMap },
    eventos: { label: 'Eventos', icon: IconCalendarEvent },
    puerta: { label: 'Puerta', icon: IconQrcode },
    // Lo que ofreces.
    publicaciones: { label: 'Publicaciones', icon: IconPhoto },
    catalogo: { label: 'Catálogo', icon: IconPackage },
    carta: { label: 'Carta', icon: IconToolsKitchen2 },
    servicios: { label: 'Servicios', icon: IconListDetails },
    tienda: { label: 'Tienda', icon: IconShoppingBag },
    // Tronco común.
    clientes: { label: 'Clientes', icon: IconUsers },
    mensajes: { label: 'Mensajes', icon: IconMessageCircle },
    opiniones: { label: 'Opiniones', icon: IconStar },
    finanzas: { label: 'Finanzas', icon: IconCash },
    promocion: { label: 'Promoción', icon: IconSpeakerphone },
    estadisticas: { label: 'Estadísticas', icon: IconChartBar },
    compras: { label: 'Tus compras', icon: IconShoppingBag },
    guardados: { label: 'Guardados', icon: IconBookmark },
    equipo: { label: 'Equipo', icon: IconUsersGroup },
    agencia: { label: 'Agencia', icon: IconAddressBook },
    'hazte-creador': { label: 'Hazte creador', icon: IconSparkles },
    'mi-negocio': { label: 'Mi negocio', icon: IconBuildingStore },
    configuracion: { label: 'Configuración', icon: IconSettings },
} satisfies Record<string, TreeSection>;

export type PanelSectionId = keyof typeof SECTIONS;

const SECTION_ORDER = Object.keys(SECTIONS) as PanelSectionId[];

export type PanelTreeEntry = {
    id: PanelSectionId;
    href: string;
    /** Solo si el oficio usa otra palabra: «Pacientes», «Asistentes», «Preguntas». */
    label?: string;
    badge?: string;
};

export type PanelTreeItem = {
    id: PanelSectionId;
    href: string;
    label: string;
    icon: PanelIcon;
    badge?: string;
    section?: string;
    /** Configuración va aparte, al final del menú. */
    sectionHidden?: boolean;
    /** Falta completar algo aquí. */
    attention?: boolean;
};

export function panelSectionLabel(id: PanelSectionId): string {
    return SECTIONS[id].label;
}

export function panelSectionIcon(id: PanelSectionId): PanelIcon {
    return SECTIONS[id].icon;
}

/** Arma el menú de una app: siempre en el orden del árbol, sin importar cómo se declare. */
export function buildPanelNav(entries: PanelTreeEntry[]): PanelTreeItem[] {
    return [...entries]
        .sort((a, b) => SECTION_ORDER.indexOf(a.id) - SECTION_ORDER.indexOf(b.id))
        .map((entry) => ({
            ...entry,
            label: entry.label ?? SECTIONS[entry.id].label,
            icon: SECTIONS[entry.id].icon,
            ...(entry.id === 'configuracion' ? { section: 'settings', sectionHidden: true } : {}),
        }));
}

/** Mi negocio por dentro. */
const BUSINESS = {
    datos: 'Datos del negocio',
    apariencia: 'Página pública',
    direcciones: 'Direcciones',
    horarios: 'Horario',
    reservas: 'Reservas',
    operacion: 'Operación',
    'pedidos-en-linea': 'Pedidos en línea',
    entregas: 'Entregas',
    configuraciones: 'Pagos',
    fidelidad: 'Clientes y reservas',
    repertorio: 'Repertorio',
    grupos: 'Grupos',
    avisos: 'Avisos a clientes',
    equipo: 'Equipo',
} as const;

/** Configuración por dentro: tu cuenta. */
const ACCOUNT = {
    datos: 'Datos personales',
    'perfil-musico': 'Perfil público',
    seguridad: 'Seguridad',
    notificaciones: 'Notificaciones',
    ubicacion: 'Ubicación',
    apariencia: 'Apariencia',
    guardados: 'Guardados',
    verificacion: 'Verificación',
    integraciones: 'Integraciones',
    plan: 'Plan',
    invita: 'Invita y gana',
    plataformas: 'Tus plataformas',
    ayuda: 'Ayuda',
} as const;

export type PanelBusinessKey = keyof typeof BUSINESS;
export type PanelAccountKey = keyof typeof ACCOUNT;
export type PanelBusinessTab = PanelSectionTabItem & { key: PanelBusinessKey };
export type PanelAccountTab = PanelSectionTabItem & { key: PanelAccountKey };

function branch<K extends string>(labels: Record<K, string>, hrefs: Partial<Record<K, string>>): Array<PanelSectionTabItem & { key: K }> {
    return (Object.keys(labels) as K[]).flatMap((key) => {
        const href = hrefs[key];
        return href ? [{ key, label: labels[key], href }] : [];
    });
}

export function buildBusinessTabs(hrefs: Partial<Record<PanelBusinessKey, string>>): PanelBusinessTab[] {
    return branch(BUSINESS, hrefs);
}

/** Las que resuelve sola la página común de cuenta (`PanelAccountPage`), en todas las apps. */
const COMMON_ACCOUNT_HREFS: Partial<Record<PanelAccountKey, string>> = {
    datos: '/panel/mi-cuenta',
    seguridad: '/panel/mi-cuenta/seguridad',
    notificaciones: '/panel/mi-cuenta/notificaciones',
    apariencia: '/panel/mi-cuenta/apariencia',
    plataformas: '/panel/mi-cuenta/plataformas',
    ayuda: '/panel/mi-cuenta/ayuda',
};

/** Configuración: lo común más lo que agregue la app (plan, conexiones…). */
export function buildAccountTabs(extra: Partial<Record<PanelAccountKey, string>> = {}): PanelAccountTab[] {
    return branch(ACCOUNT, { ...COMMON_ACCOUNT_HREFS, ...extra });
}

/** Solo las secciones indicadas, para las apps que no usan las rutas comunes. */
export function pickAccountTabs(hrefs: Partial<Record<PanelAccountKey, string>>): PanelAccountTab[] {
    return branch(ACCOUNT, hrefs);
}

function cleanPath(href: string): string {
    return href.split(/[?#]/)[0] ?? href;
}

function matches(pathname: string, path: string): boolean {
    return pathname === path || pathname.startsWith(`${path}/`);
}

/**
 * Dice qué sección del menú está abierta. `sections` lleva, por cada sección, las otras rutas que le
 * pertenecen; si varias calzan, gana la más específica.
 */
export function createPanelMatcher(sections: Record<string, string[]>): (pathname: string, href: string) => boolean {
    const paths = Object.entries(sections)
        .flatMap(([section, others]) => [section, ...others].map((path) => ({ section, path: cleanPath(path) })))
        .sort((a, b) => b.path.length - a.path.length);
    const ownerOf = (pathname: string) => (
        paths.find(({ path }) => (path === '/panel' ? pathname === path : matches(pathname, path)))?.section ?? null
    );
    return (pathname, href) => {
        const owner = ownerOf(pathname);
        return owner !== null && owner === ownerOf(cleanPath(href));
    };
}

/** Marca con un punto las secciones donde falta completar un paso de la guía. */
export function withPanelAttention<T extends { href: string }>(
    items: T[],
    pendingHrefs: string[],
    isActive: (pathname: string, href: string) => boolean,
): Array<T & { attention?: boolean }> {
    const flagged = new Set<string>();
    for (const pending of pendingHrefs) {
        const path = cleanPath(pending);
        const owner = items
            .filter((item) => item.href !== '/panel' && isActive(path, item.href))
            .sort((a, b) => b.href.length - a.href.length)[0];
        if (owner) flagged.add(owner.href);
    }
    return items.map((item) => (flagged.has(item.href) ? { ...item, attention: true } : item));
}
