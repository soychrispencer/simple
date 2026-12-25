import { SIMPLE_BRAND_ARTWORK } from './brand-vectors.js';
import { buildSimpleBrandIconDataUri, buildSimpleBrandIconSvg } from './brand-icon-svg.js';

export type SimpleAppId =
    | 'simpleautos'
    | 'simplepropiedades'
    | 'simpleadmin'
    | 'simpleplataforma'
    | 'simpleagenda'
    | 'simpleserenatas'
    | 'simpletickets'
    | 'simpleresto'
    | 'simplecontable'
    | 'simplefans'
    | 'simpletiendas';

// ─────────────────────────────────────────────────────────────────────────────
// Storage Provider (abstraction layer for file uploads)
// ─────────────────────────────────────────────────────────────────────────────

export type StorageFileType = 'image' | 'video' | 'document';

export type StorageUploadInput = {
    file: any; // Can be File (browser) or Buffer (Node.js)
    fileName: string;
    mimeType: string;
    fileType: StorageFileType;
    userId: string;
    listingId?: string;
    /** Store documents/attachments outside the public media bucket or upload directory. */
    isPrivate?: boolean;
};

export type StorageUploadResult = {
    fileId: string;
    url: string;
    publicUrl: string;
    fileName: string;
    mimeType: string;
    sizeBytes: number;
    uploadedAt: number;
};

export interface StorageProvider {
    /**
     * Upload a file to storage
     */
    upload(input: StorageUploadInput): Promise<StorageUploadResult>;

    /**
     * Delete a file from storage
     */
    delete(fileId: string): Promise<void>;

    /**
     * Get a public URL for a file
     */
    getUrl(fileId: string): string;

    /**
     * Verify storage is accessible
     */
    health(): Promise<boolean>;
}

export type SimpleAppBrand = {
    id: SimpleAppId;
    name: string;
    shortName: string;
    title: string;
    description: string;
    category: string;
    siteUrl: string;
    keywords: string[];
    accentLight: string;
    accentDark: string;
};

export type PublicationLifecycleState =
    | 'active'
    | 'paused'
    | 'closed'
    | 'review_required'
    | 'review_expired';

export type PublicationLifecycleStep =
    | 'sale'
    | 'rent'
    | 'auction'
    | 'project'
    | 'service'
    | 'product';

export type PublicationLifecyclePolicy = {
    appId: Extract<SimpleAppId, 'simpleautos' | 'simplepropiedades'>;
    operationType: PublicationLifecycleStep;
    initialStatus: 'active';
    reviewIntervalDays: number | null;
    reviewGraceDays: number | null;
    summaryLabel: string;
    notice: string;
    states: Array<{
        id: PublicationLifecycleState;
        label: string;
        description: string;
    }>;
};

export type PublicationLifecycleView = {
    state: PublicationLifecycleState;
    label: string;
    description: string;
    nextReviewAt: number | null;
    reviewRequiredAt: number | null;
    reviewExpiredAt: number | null;
};

const SHARED_THEME = {
    locale: 'es_CL',
    backgroundColorLight: '#fafafa',
    backgroundColorDark: '#0E0E10',
    surfaceLight: '#ffffff',
    surfaceDark: '#161618',
    foregroundLight: '#111111',
    foregroundDark: '#F4F4F5',
    themeColor: '#111111',
    generator: 'Simple',
} as const;

const SIMPLE_APP_BRANDS: Record<SimpleAppId, SimpleAppBrand> = {
    simpleautos: {
        id: 'simpleautos',
        name: 'SimpleAutos',
        shortName: 'SimpleAutos',
        title: 'SimpleAutos | Marketplace de Vehículos en Chile',
        description: 'SimpleAutos simplifica la compra, venta y arriendo de vehículos en Chile.',
        category: 'automotive',
        siteUrl: 'https://simpleautos.app',
        keywords: ['SimpleAutos', 'autos', 'vehículos', 'Chile', 'compra', 'venta', 'arriendo', 'subastas'],
        accentLight: '#0B0B0C',
        accentDark: '#FFFFFF',
    },
    simplepropiedades: {
        id: 'simplepropiedades',
        name: 'SimplePropiedades',
        shortName: 'SimplePropiedades',
        title: 'SimplePropiedades | Marketplace Inmobiliario en Chile',
        description: 'SimplePropiedades simplifica la compra, venta y arriendo de propiedades en Chile.',
        category: 'real_estate',
        siteUrl: 'https://simplepropiedades.app',
        keywords: ['SimplePropiedades', 'propiedades', 'inmobiliaria', 'Chile', 'compra', 'venta', 'arriendo', 'proyectos'],
        accentLight: '#0B0B0C',
        accentDark: '#FFFFFF',
    },
    simpleadmin: {
        id: 'simpleadmin',
        name: 'SimpleAdmin',
        shortName: 'SimpleAdmin',
        title: 'SimpleAdmin | Panel de administración',
        description: 'SimpleAdmin centraliza la administración del ecosistema Simple.',
        category: 'business',
        siteUrl: 'https://simpleadmin.app',
        keywords: ['SimpleAdmin', 'admin', 'panel', 'moderación', 'ecosistema', 'Simple'],
        accentLight: '#0B0B0C',
        accentDark: '#FFFFFF',
    },
    simpleplataforma: {
        id: 'simpleplataforma',
        name: 'SimplePlataforma',
        shortName: 'SimplePlataforma',
        title: 'Simple | Hazlo simple',
        description: 'Apps hechas en Chile para reservar, vender, comprar y arrendar: agenda, autos, propiedades, tiendas y serenatas. Con una sola cuenta.',
        category: 'business',
        siteUrl: 'https://simpleplataforma.app',
        keywords: ['Simple', 'SimplePlataforma', 'Chile', 'agenda online', 'autos', 'propiedades', 'serenatas'],
        accentLight: '#0B0B0C',
        accentDark: '#FFFFFF',
    },
    simpleagenda: {
        id: 'simpleagenda',
        name: 'SimpleAgenda',
        shortName: 'SimpleAgenda',
        title: 'SimpleAgenda | Agenda online y sistema de reservas',
        description: 'Agenda online para reservas, citas, clientes y pagos. SimpleAgenda ayuda a profesionales, barberías, estética, salud privada y servicios a recibir reservas online.',
        category: 'business',
        siteUrl: 'https://simpleagenda.app',
        keywords: [
            'SimpleAgenda',
            'agenda online',
            'agenda digital',
            'sistema de reservas',
            'reservas online',
            'agenda para barbería',
            'agenda para estética',
            'agenda para profesionales',
            'citas online',
            'gestión de clientes',
            'Chile',
        ],
        accentLight: '#0B0B0C',
        accentDark: '#FFFFFF',
    },
    simpleserenatas: {
        id: 'simpleserenatas',
        name: 'SimpleSerenatas',
        shortName: 'Serenatas',
        title: 'SimpleSerenatas | Contrata mariachis en Chile',
        description: 'Contrata mariachis y serenatas en Chile: compara grupos por comuna y fecha, y reserva en línea. Los grupos ordenan ahí su agenda, músicos y rutas.',
        category: 'business',
        siteUrl: 'https://simpleserenatas.app',
        keywords: ['SimpleSerenatas', 'mariachis', 'serenatas', 'músicos', 'agenda', 'rutas', 'Chile'],
        accentLight: '#0B0B0C',
        accentDark: '#FFFFFF',
    },
    simpletickets: {
        id: 'simpletickets',
        name: 'SimpleTickets',
        shortName: 'Tickets',
        title: 'SimpleTickets | Entradas sin comisión de plataforma',
        description: 'SimpleTickets permite crear, vender y validar entradas sin comisión Simple. El pago llega a la cuenta Mercado Pago del organizador.',
        category: 'events',
        siteUrl: 'http://localhost:3006',
        keywords: ['SimpleTickets', 'entradas', 'eventos', 'ticketera', 'QR', 'Chile', 'Mercado Pago'],
        accentLight: '#0B0B0C',
        accentDark: '#FFFFFF',
    },
    simpleresto: {
        id: 'simpleresto',
        name: 'SimpleResto',
        shortName: 'Resto',
        title: 'SimpleResto | El sistema operativo de tu negocio gastronómico',
        description: 'SimpleResto conecta la venta, la caja, la cocina y los resultados de restaurantes, cafeterías y food trucks en una sola app.',
        category: 'food_service',
        siteUrl: 'http://localhost:3007',
        keywords: ['SimpleResto', 'restaurante', 'POS', 'carta digital', 'pedidos', 'Chile'],
        accentLight: '#0B0B0C',
        accentDark: '#FFFFFF',
    },
    simplecontable: {
        id: 'simplecontable',
        name: 'SimpleContable',
        shortName: 'Contable',
        title: 'SimpleContable | Las cuentas de tu negocio, al día',
        description: 'SimpleContable emite tus boletas y facturas y mantiene al día las cuentas de tu negocio.',
        category: 'finance',
        // Todavía sin sitio propio: se anuncia en la portada de Simple.
        siteUrl: 'https://simpleplataforma.app',
        keywords: ['SimpleContable', 'boletas', 'facturas', 'contabilidad', 'Chile'],
        accentLight: '#0B0B0C',
        accentDark: '#FFFFFF',
    },
    simplefans: {
        id: 'simplefans',
        name: 'SimpleFans',
        shortName: 'Fans',
        title: 'SimpleFans | Tus fans, tu contenido',
        description: 'Comunidad exclusiva para conectar con creadores reales e IA verificados, contenido privado y sesiones en vivo.',
        category: 'social',
        siteUrl: 'https://simplefans.app',
        keywords: ['SimpleFans', 'creadores', 'suscripciones', 'colaboraciones', 'LATAM', 'perfiles IA'],
        accentLight: '#0B0B0C',
        accentDark: '#FFFFFF',
    },
    simpletiendas: {
        id: 'simpletiendas',
        name: 'SimpleTiendas',
        shortName: 'Tiendas',
        title: 'SimpleTiendas | Compra y vende sin comisiones',
        description: 'El marketplace y vitrina online de Chile con 0% comisión por venta. Compras con cuenta verificada y pago directo a cada tienda.',
        category: 'shopping',
        siteUrl: 'https://simpletiendas.app',
        keywords: ['SimpleTiendas', 'marketplace', 'tiendas online', 'comprar', 'vender sin comisión', 'Chile', 'Mercado Pago'],
        accentLight: '#0B0B0C',
        accentDark: '#FFFFFF',
    },
};

const PUBLICATION_LIFECYCLE_STATES: PublicationLifecyclePolicy['states'] = [
    {
        id: 'active',
        label: 'Activo',
        description: 'Visible y recibiendo contactos.',
    },
    {
        id: 'paused',
        label: 'Pausado',
        description: 'Oculto temporalmente hasta que lo reanudes.',
    },
    {
        id: 'closed',
        label: 'Cerrado',
        description: 'Dejó de estar disponible por venta, arriendo o cierre manual.',
    },
    {
        id: 'review_required',
        label: 'Requiere renovación',
        description: 'Debe confirmar vigencia o refrescar datos antes de seguir expuesto con normalidad.',
    },
    {
        id: 'review_expired',
        label: 'Vencido por revisión',
        description: 'Se despublica hasta que el aviso se actualice o confirme vigencia.',
    },
];

const PUBLICATION_LIFECYCLE_RULES: Record<`${Extract<SimpleAppId, 'simpleautos' | 'simplepropiedades'>}:${PublicationLifecycleStep}`, Omit<PublicationLifecyclePolicy, 'states'>> = {
    'simpleautos:sale': {
        appId: 'simpleautos',
        operationType: 'sale',
        initialStatus: 'active',
        reviewIntervalDays: 60,
        reviewGraceDays: 15,
        summaryLabel: 'Revisión cada 60 días',
        notice: 'El aviso quedará activo por defecto. Revisaremos su vigencia cada 60 días y, si hace falta renovarlo, te avisaremos antes de despublicarlo.',
    },
    'simpleautos:rent': {
        appId: 'simpleautos',
        operationType: 'rent',
        initialStatus: 'active',
        reviewIntervalDays: 60,
        reviewGraceDays: 15,
        summaryLabel: 'Revisión cada 60 días',
        notice: 'El aviso quedará activo por defecto. Revisaremos su vigencia cada 60 días y, si hace falta renovarlo, te avisaremos antes de despublicarlo.',
    },
    'simpleautos:auction': {
        appId: 'simpleautos',
        operationType: 'auction',
        initialStatus: 'active',
        reviewIntervalDays: null,
        reviewGraceDays: null,
        summaryLabel: 'Vigente hasta el cierre de la subasta',
        notice: 'La subasta quedará activa hasta su fecha de cierre o hasta que la pauses manualmente. No requiere revisión periódica mientras siga vigente.',
    },
    'simpleautos:project': {
        appId: 'simpleautos',
        operationType: 'project',
        initialStatus: 'active',
        reviewIntervalDays: 60,
        reviewGraceDays: 15,
        summaryLabel: 'Revisión cada 60 días',
        notice: 'El aviso quedará activo por defecto. Revisaremos su vigencia cada 60 días y, si hace falta renovarlo, te avisaremos antes de despublicarlo.',
    },
    'simpleautos:service': {
        appId: 'simpleautos',
        operationType: 'service',
        initialStatus: 'active',
        reviewIntervalDays: null,
        reviewGraceDays: null,
        summaryLabel: 'Activo hasta que lo pauses',
        notice: 'El servicio quedará visible en tu perfil y en el explorador hasta que lo pauses o edites desde Mis publicaciones.',
    },
    'simpleautos:product': {
        appId: 'simpleautos',
        operationType: 'product',
        initialStatus: 'active',
        reviewIntervalDays: null,
        reviewGraceDays: null,
        summaryLabel: 'Activo hasta que lo pauses',
        notice: 'El producto quedará visible en tu perfil y en el explorador hasta que lo pauses o edites desde Mis publicaciones.',
    },
    'simplepropiedades:sale': {
        appId: 'simplepropiedades',
        operationType: 'sale',
        initialStatus: 'active',
        reviewIntervalDays: 90,
        reviewGraceDays: 15,
        summaryLabel: 'Revisión cada 90 días',
        notice: 'El aviso quedará activo por defecto. Revisaremos su vigencia cada 90 días y, si hace falta renovarlo, te avisaremos antes de despublicarlo.',
    },
    'simplepropiedades:rent': {
        appId: 'simplepropiedades',
        operationType: 'rent',
        initialStatus: 'active',
        reviewIntervalDays: 90,
        reviewGraceDays: 15,
        summaryLabel: 'Revisión cada 90 días',
        notice: 'El aviso quedará activo por defecto. Revisaremos su vigencia cada 90 días y, si hace falta renovarlo, te avisaremos antes de despublicarlo.',
    },
    'simplepropiedades:auction': {
        appId: 'simplepropiedades',
        operationType: 'auction',
        initialStatus: 'active',
        reviewIntervalDays: null,
        reviewGraceDays: null,
        summaryLabel: 'Vigente hasta el cierre de la subasta',
        notice: 'La subasta quedará activa hasta su fecha de cierre o hasta que la pauses manualmente. No requiere revisión periódica mientras siga vigente.',
    },
    'simplepropiedades:project': {
        appId: 'simplepropiedades',
        operationType: 'project',
        initialStatus: 'active',
        reviewIntervalDays: 120,
        reviewGraceDays: 30,
        summaryLabel: 'Revisión cada 120 días',
        notice: 'El proyecto quedará activo por defecto. Revisaremos su vigencia cada 120 días y, si hace falta renovar la información de entrega, unidades o rangos, te lo avisaremos antes de despublicarlo.',
    },
    'simplepropiedades:service': {
        appId: 'simplepropiedades',
        operationType: 'service',
        initialStatus: 'active',
        reviewIntervalDays: null,
        reviewGraceDays: null,
        summaryLabel: 'Activo hasta que lo pauses',
        notice: 'El servicio quedará visible en tu perfil y en el explorador hasta que lo pauses o edites desde Mis publicaciones.',
    },
    'simplepropiedades:product': {
        appId: 'simplepropiedades',
        operationType: 'product',
        initialStatus: 'active',
        reviewIntervalDays: null,
        reviewGraceDays: null,
        summaryLabel: 'Activo hasta que lo pauses',
        notice: 'El producto quedará visible en tu perfil y en el explorador hasta que lo pauses o edites desde Mis publicaciones.',
    },
};

export function getSimpleAppBrand(appId: SimpleAppId): SimpleAppBrand {
    return SIMPLE_APP_BRANDS[appId];
}

export function getPublicationLifecyclePolicy(
    appId: Extract<SimpleAppId, 'simpleautos' | 'simplepropiedades'>,
    operationType: PublicationLifecycleStep
): PublicationLifecyclePolicy {
    const rule = PUBLICATION_LIFECYCLE_RULES[`${appId}:${operationType}`];

    if (!rule) {
        throw new Error(`Missing publication lifecycle policy for ${appId}:${operationType}`);
    }

    return {
        ...rule,
        states: PUBLICATION_LIFECYCLE_STATES,
    };
}

export function evaluatePublicationLifecycle(
    policy: PublicationLifecyclePolicy,
    status: 'draft' | 'active' | 'paused' | 'sold' | 'archived' | 'closed',
    updatedAt: number
): PublicationLifecycleView {
    const activeState = policy.states.find((item) => item.id === 'active')!;
    const pausedState = policy.states.find((item) => item.id === 'paused')!;
    const closedState = policy.states.find((item) => item.id === 'closed')!;
    const reviewRequiredState = policy.states.find((item) => item.id === 'review_required')!;
    const reviewExpiredState = policy.states.find((item) => item.id === 'review_expired')!;

    if (status === 'paused') {
        return {
            state: 'paused',
            label: pausedState.label,
            description: pausedState.description,
            nextReviewAt: null,
            reviewRequiredAt: null,
            reviewExpiredAt: null,
        };
    }

    if (status === 'sold' || status === 'archived' || status === 'closed') {
        return {
            state: 'closed',
            label: closedState.label,
            description: closedState.description,
            nextReviewAt: null,
            reviewRequiredAt: null,
            reviewExpiredAt: null,
        };
    }

    if (!policy.reviewIntervalDays) {
        return {
            state: 'active',
            label: activeState.label,
            description: activeState.description,
            nextReviewAt: null,
            reviewRequiredAt: null,
            reviewExpiredAt: null,
        };
    }

    const dayMs = 24 * 60 * 60 * 1000;
    const reviewRequiredAt = updatedAt + policy.reviewIntervalDays * dayMs;
    const reviewExpiredAt = reviewRequiredAt + (policy.reviewGraceDays ?? 0) * dayMs;
    const now = Date.now();

    if (now >= reviewExpiredAt) {
        return {
            state: 'review_expired',
            label: reviewExpiredState.label,
            description: reviewExpiredState.description,
            nextReviewAt: null,
            reviewRequiredAt,
            reviewExpiredAt,
        };
    }

    if (now >= reviewRequiredAt) {
        return {
            state: 'review_required',
            label: reviewRequiredState.label,
            description: reviewRequiredState.description,
            nextReviewAt: null,
            reviewRequiredAt,
            reviewExpiredAt,
        };
    }

    return {
        state: 'active',
        label: activeState.label,
        description: activeState.description,
        nextReviewAt: reviewRequiredAt,
        reviewRequiredAt,
        reviewExpiredAt,
    };
}

/** Pantalla del celular: permite acercar con los dedos y usa toda la superficie. Igual en todas las apps. */
export const simpleAppViewport = {
    width: 'device-width',
    initialScale: 1,
    viewportFit: 'cover' as const,
    themeColor: [
        { media: '(prefers-color-scheme: light)', color: '#fafafa' },
        { media: '(prefers-color-scheme: dark)', color: '#0e0e10' },
    ],
};

/** Ficha del sitio para los buscadores. `searchPath` es donde se muestran los resultados, con el texto al final. */
export function buildSimpleSiteSchema(appId: SimpleAppId, searchPath: string) {
    const { name, siteUrl } = getSimpleAppBrand(appId);
    const url = process.env.NEXT_PUBLIC_APP_URL ?? siteUrl;
    return {
        '@context': 'https://schema.org',
        '@graph': [
            {
                '@type': 'Organization',
                '@id': `${url}/#organization`,
                name,
                url,
                logo: { '@type': 'ImageObject', url: `${url}/icon` },
            },
            {
                '@type': 'WebSite',
                '@id': `${url}/#website`,
                url,
                name,
                publisher: { '@id': `${url}/#organization` },
                potentialAction: {
                    '@type': 'SearchAction',
                    target: { '@type': 'EntryPoint', urlTemplate: `${url}${searchPath}{search_term_string}` },
                    'query-input': 'required name=search_term_string',
                },
                inLanguage: 'es-CL',
            },
        ],
    };
}

export function buildSimpleAppMetadata(appId: SimpleAppId) {
    const brand = getSimpleAppBrand(appId);

    return {
        metadataBase: new URL(brand.siteUrl),
        title: brand.title,
        description: brand.description,
        applicationName: brand.name,
        generator: SHARED_THEME.generator,
        keywords: brand.keywords,
        category: brand.category,
        alternates: {
            // Relativa a la página actual: cada una declara su propia dirección.
            canonical: './',
        },
        openGraph: {
            type: 'website',
            locale: SHARED_THEME.locale,
            url: './',
            siteName: brand.name,
            title: brand.title,
            description: brand.description,
        },
        twitter: {
            card: 'summary_large_image' as const,
            title: brand.title,
            description: brand.description,
        },
        appleWebApp: {
            capable: true,
            statusBarStyle: 'default' as const,
            title: brand.name,
        },
        icons: {
            icon: [
                { url: '/icon', type: 'image/svg+xml', sizes: 'any' },
            ],
            apple: [
                { url: '/apple-icon', type: 'image/svg+xml', sizes: 'any' },
            ],
            shortcut: ['/icon'],
        },
        manifest: '/manifest.webmanifest',
    };
}

/** Título, descripción y vista previa al compartir de una página concreta de una app. */
export function buildSimplePageMetadata(
    appId: SimpleAppId,
    page: { title: string; description: string; image?: string | null; index?: boolean },
) {
    const brand = getSimpleAppBrand(appId);
    const title = page.title.includes(brand.name) ? page.title : `${page.title} | ${brand.name}`;
    const text = page.description.replace(/\s+/g, ' ').trim();
    const description = text.length > 160 ? `${text.slice(0, 159).trimEnd()}…` : text;
    const images = [page.image || '/opengraph-image'];

    return {
        // Absoluto: el nombre de la app ya viene incluido.
        title: { absolute: title },
        description,
        openGraph: {
            type: 'website' as const,
            locale: SHARED_THEME.locale,
            url: './',
            siteName: brand.name,
            title,
            description,
            images,
        },
        twitter: { card: 'summary_large_image' as const, title, description, images },
        ...(page.index === false ? { robots: { index: false, follow: false } } : {}),
    };
}

export function buildSimpleAppManifest(appId: SimpleAppId) {
    const brand = getSimpleAppBrand(appId);

    return {
        name: brand.name,
        short_name: brand.shortName,
        description: brand.description,
        start_url: '/',
        scope: '/',
        display: 'browser' as const,
        lang: 'es-CL',
        background_color: SHARED_THEME.backgroundColorLight,
        theme_color: SHARED_THEME.themeColor,
        icons: [
            {
                src: '/icon',
                sizes: 'any',
                type: 'image/svg+xml',
                purpose: 'any' as const,
            },
            {
                src: '/apple-icon',
                sizes: 'any',
                type: 'image/svg+xml',
            },
        ],
    };
}

export function getSimpleBrandIconTokens(appId: SimpleAppId) {
    return {
        canvas: SHARED_THEME.backgroundColorLight,
        tile: SHARED_THEME.foregroundLight,
        // Dibujo negro sobre el color de la app; la marca Simple va en blanco y negro.
        glyph: SIMPLE_BRAND_ARTWORK[appId].glyph,
        accent: SIMPLE_BRAND_ARTWORK[appId].color,
        ring: '#e7e5e4',
    };
}

/** Approved vector artwork shared by websites, email and profile exports. */
export function getSimpleBrandArtwork(appId: SimpleAppId) {
    return SIMPLE_BRAND_ARTWORK[appId];
}

export function getSimpleBrandIconSvg(appId: SimpleAppId, micro = false): string {
    const tokens = getSimpleBrandIconTokens(appId);
    return buildSimpleBrandIconSvg(appId, tokens, micro);
}

/** Data URI para correos (no depende de localhost ni CDN). */
export function getSimpleBrandIconDataUri(appId: SimpleAppId): string {
    const tokens = getSimpleBrandIconTokens(appId);
    return buildSimpleBrandIconDataUri(appId, tokens);
}

// ─────────────────────────────────────────────────────────────────────────────
// API Configuration
// ─────────────────────────────────────────────────────────────────────────────

/**
 * URL base del API del backend.
 * En el navegador, si la URL pública apunta a otro host (p. ej. api.simpleplataforma.app),
 * usamos same-origin (`/api` vía rewrite de Next) para que la cookie de sesión quede en el dominio de la app.
 */
function resolveApiBase(): string {
    if (typeof window === 'undefined') {
        return (
            process.env.API_INTERNAL_URL ||
            process.env.NEXT_PUBLIC_API_URL ||
            'http://127.0.0.1:4000'
        );
    }

    const configured = (process.env.NEXT_PUBLIC_API_URL ?? '').trim();
    if (!configured) return '';

    try {
        const apiHost = new URL(configured).host;
        if (apiHost !== window.location.host) return '';
    } catch {
        return configured;
    }

    return configured;
}

export const API_BASE = resolveApiBase();
