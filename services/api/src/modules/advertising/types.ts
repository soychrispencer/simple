// Advertising types and constants
import { AGENDA_PLAN_CATALOG, AGENDA_PRICING, MARKETPLACE_AD_PRICING } from '@simple/utils';
export type AdFormat = 'hero' | 'card' | 'inline';
export type AdDurationDays = 7 | 15 | 30;
export type AdPlacementSection = 'home' | 'ventas' | 'arriendos' | 'proyectos' | 'subastas' | 'mariachis' | 'professionals';
export type AdStatus = 'scheduled' | 'active' | 'paused' | 'ended';
export type AdPaymentStatus = 'pending' | 'paid' | 'failed' | 'cancelled';
export type AdDestinationType = 'none' | 'custom_url' | 'listing' | 'profile';
export type AdOverlayAlign = 'left' | 'center' | 'right';

export type PaymentOrderStatus = 'pending' | 'approved' | 'authorized' | 'in_process' | 'in_mediation' | 'rejected' | 'cancelled' | 'refunded' | 'charged_back';

export type VerticalType = 'autos' | 'propiedades' | 'agenda' | 'serenatas' | 'plataforma';

export type AdCampaignRecord = {
    id: string;
    accountId?: string | null;
    userId: string;
    vertical: VerticalType;
    name: string;
    format: AdFormat;
    status: AdStatus;
    paymentStatus: AdPaymentStatus;
    destinationType: AdDestinationType;
    destinationUrl: string | null;
    listingHref: string | null;
    profileSlug: string | null;
    desktopImageDataUrl: string;
    mobileImageDataUrl: string | null;
    overlayEnabled: boolean;
    overlayTitle: string | null;
    overlaySubtitle: string | null;
    overlayCta: string | null;
    overlayAlign: AdOverlayAlign;
    placementSection: AdPlacementSection | null;
    startAt: number;
    endAt: number;
    durationDays: AdDurationDays;
    paidAt: number | null;
    createdAt: number;
    updatedAt: number;
};

export type SubscriptionPlanRecord = {
    id: string;
    name: string;
    description: string;
    priceMonthly: number;
    currency: string;
    maxListings: number;
    maxImagesPerListing: number;
    analyticsEnabled: boolean;
    prioritySupport: boolean;
    customBranding: boolean;
    apiAccess: boolean;
    maxFreeBoostsPerMonth: number;
    recommended?: boolean;
    promotion?: {
        priceMonthly: number;
        durationMonths: number;
    };
    features: string[];
};

// Constants
export const AD_FORMAT_LABELS: Record<AdFormat, string> = {
    hero: 'Hero principal',
    card: 'Card destacada',
    inline: 'Banner inline',
};

export const MAX_CAMPAIGNS_TOTAL = 10;
export const MAX_ACTIVE_HERO_CAMPAIGNS = 5;

export const AD_PRICING_BY_VERTICAL: Record<VerticalType, Record<AdFormat, Record<AdDurationDays, number>>> = {
    autos: MARKETPLACE_AD_PRICING.autos,
    propiedades: MARKETPLACE_AD_PRICING.propiedades,
    agenda: MARKETPLACE_AD_PRICING.agenda,
    serenatas: MARKETPLACE_AD_PRICING.serenatas,
    plataforma: {
        hero: { 7: 0, 15: 0, 30: 0 },
        card: { 7: 0, 15: 0, 30: 0 },
        inline: { 7: 0, 15: 0, 30: 0 },
    },
};

export const SUBSCRIPTION_PLANS_BY_VERTICAL: Record<VerticalType | 'resto', SubscriptionPlanRecord[]> = {
    // SimpleResto está en lanzamiento: los planes pagados se agregan aquí cuando se definan sus precios.
    resto: [
        {
            id: 'free',
            name: 'Gratis',
            description: 'Todo SimpleResto para tu negocio, sin costo durante el lanzamiento.',
            priceMonthly: 0,
            currency: 'CLP',
            maxListings: 0,
            maxImagesPerListing: 0,
            analyticsEnabled: true,
            prioritySupport: false,
            customBranding: false,
            apiAccess: false,
            maxFreeBoostsPerMonth: 0,
            features: ['Carta y menú público', 'Pedidos por QR en la mesa', 'Pantalla de cocina', 'Caja y cobros con tu Mercado Pago', 'Delivery con tu cuenta de Uber Direct', 'Reportes de ventas'],
        },
    ],
    autos: [
        {
            id: 'free',
            name: 'Gratis',
            description: 'Plan base para comenzar a publicar vehículos.',
            priceMonthly: 0,
            currency: 'CLP',
            maxListings: 3,
            maxImagesPerListing: 5,
            analyticsEnabled: false,
            prioritySupport: false,
            customBranding: false,
            apiAccess: false,
            maxFreeBoostsPerMonth: 0,
            features: ['3 publicaciones activas', '5 fotos por aviso'],
        },
        {
            id: 'pro',
            name: 'Pro',
            description: 'Para profesionales que gestionan su cartera y atienden consultas a diario.',
            priceMonthly: 39990,
            currency: 'CLP',
            maxListings: 50,
            maxImagesPerListing: 20,
            analyticsEnabled: true,
            prioritySupport: false,
            customBranding: false,
            apiAccess: false,
            maxFreeBoostsPerMonth: 3,
            features: ['50 publicaciones activas', '20 fotos por aviso', 'Estadísticas de publicaciones', '3 impulsos gratis al mes'],
        },
        {
            id: 'enterprise',
            name: 'Negocios',
            description: 'Para concesionarias y equipos con una cartera de alto volumen.',
            priceMonthly: 99990,
            currency: 'CLP',
            maxListings: -1, // ilimitado
            maxImagesPerListing: 50,
            analyticsEnabled: true,
            prioritySupport: false,
            customBranding: false,
            apiAccess: false,
            maxFreeBoostsPerMonth: -1,
            features: ['Publicaciones activas sin límite', 'Hasta 50 fotos por aviso', 'Estadísticas de publicaciones', 'Impulsos gratis sin límite mensual'],
        },
    ],
    propiedades: [
        {
            id: 'free',
            name: 'Gratis',
            description: 'Plan base para comenzar a publicar propiedades.',
            priceMonthly: 0,
            currency: 'CLP',
            maxListings: 3,
            maxImagesPerListing: 5,
            analyticsEnabled: false,
            prioritySupport: false,
            customBranding: false,
            apiAccess: false,
            maxFreeBoostsPerMonth: 0,
            features: ['3 publicaciones activas', '5 fotos por aviso'],
        },
        {
            id: 'pro',
            name: 'Pro',
            description: 'Para corredores y administradores que quieren ordenar su cartera y atender consultas.',
            priceMonthly: 39990,
            currency: 'CLP',
            maxListings: 50,
            maxImagesPerListing: 20,
            analyticsEnabled: true,
            prioritySupport: false,
            customBranding: false,
            apiAccess: false,
            maxFreeBoostsPerMonth: 3,
            features: ['50 publicaciones activas', '20 fotos por aviso', 'Estadísticas de publicaciones', '3 impulsos gratis al mes'],
        },
        {
            id: 'enterprise',
            name: 'Negocios',
            description: 'Para inmobiliarias y desarrolladoras con una cartera de alto volumen.',
            priceMonthly: 99990,
            currency: 'CLP',
            maxListings: -1,
            maxImagesPerListing: 50,
            analyticsEnabled: true,
            prioritySupport: false,
            customBranding: false,
            apiAccess: false,
            maxFreeBoostsPerMonth: -1,
            features: ['Publicaciones activas sin límite', 'Hasta 50 fotos por aviso', 'Estadísticas de publicaciones', 'Impulsos gratis sin límite mensual'],
        },
    ],
    agenda: [
        {
            id: 'free',
            name: AGENDA_PLAN_CATALOG.free.name,
            description: AGENDA_PLAN_CATALOG.free.description,
            priceMonthly: 0,
            currency: 'CLP',
            maxListings: 0,
            maxImagesPerListing: 0,
            analyticsEnabled: false,
            prioritySupport: false,
            customBranding: false,
            apiAccess: false,
            maxFreeBoostsPerMonth: 0,
            features: [...AGENDA_PLAN_CATALOG.free.features],
        },
        {
            id: 'pro',
            name: AGENDA_PLAN_CATALOG.pro.name,
            description: AGENDA_PLAN_CATALOG.pro.description,
            priceMonthly: AGENDA_PRICING.proMonthlyNetClp,
            currency: 'CLP',
            maxListings: 0,
            maxImagesPerListing: 0,
            analyticsEnabled: true,
            prioritySupport: true,
            customBranding: true,
            apiAccess: true,
            maxFreeBoostsPerMonth: 0,
            recommended: true,
            features: [...AGENDA_PLAN_CATALOG.pro.features],
        },
        {
            id: 'pro_plus',
            name: AGENDA_PLAN_CATALOG.proPlus.name,
            description: AGENDA_PLAN_CATALOG.proPlus.description,
            priceMonthly: AGENDA_PRICING.proPlusMonthlyNetClp,
            currency: 'CLP',
            maxListings: 0,
            maxImagesPerListing: 0,
            analyticsEnabled: true,
            prioritySupport: true,
            customBranding: true,
            apiAccess: true,
            maxFreeBoostsPerMonth: 0,
            features: [...AGENDA_PLAN_CATALOG.proPlus.features],
        },
        {
            id: 'enterprise',
            name: AGENDA_PLAN_CATALOG.business.name,
            description: AGENDA_PLAN_CATALOG.business.description,
            priceMonthly: AGENDA_PRICING.teamsMonthlyNetClp,
            currency: 'CLP',
            maxListings: 0,
            maxImagesPerListing: 0,
            analyticsEnabled: true,
            prioritySupport: true,
            customBranding: true,
            apiAccess: true,
            maxFreeBoostsPerMonth: 0,
            features: [...AGENDA_PLAN_CATALOG.business.features],
        },
    ],
    serenatas: [
        {
            id: 'free',
            name: 'Gratis',
            description: 'Para empezar: perfil público, solicitudes y agenda sin comisión. Activa Pro por 14 días cuando quieras.',
            priceMonthly: 0,
            currency: 'CLP',
            maxListings: 0,
            maxImagesPerListing: 0,
            analyticsEnabled: false,
            prioritySupport: false,
            customBranding: false,
            apiAccess: false,
            maxFreeBoostsPerMonth: 0,
            features: ['Perfil público y solicitudes de clientes', 'Hasta 10 serenatas nuevas al mes en tu agenda', '1 grupo activo', 'Servicios, agenda y disponibilidad', 'Prueba Pro opcional de 14 días, sin tarjeta', 'Sin comisión por serenata'],
        },
        {
            id: 'pro',
            name: 'Pro',
            description: 'Opera tu grupo completo: solicitudes, agenda, músicos, finanzas y WhatsApp.',
            priceMonthly: 19990,
            currency: 'CLP',
            maxListings: 0,
            maxImagesPerListing: 0,
            analyticsEnabled: true,
            prioritySupport: true,
            customBranding: false,
            apiAccess: false,
            maxFreeBoostsPerMonth: 2,
            recommended: true,
            features: ['Perfil público activo', 'Marketplace y WhatsApp visible', 'Servicios y repertorio completos', 'Solicitudes y agenda avanzada', 'Invitaciones y gestión de músicos', 'Finanzas y pagos a músicos', 'Chat WhatsApp desde panel', 'Mapa y rutas', 'Mayor visibilidad', 'Sin comisión por serenata', '2 boosts gratis al mes'],
        },
    ],
    plataforma: [
        {
            id: 'free',
            name: 'Gratuito',
            description: 'Plan base para plataforma.',
            priceMonthly: 0,
            currency: 'CLP',
            maxListings: 0,
            maxImagesPerListing: 0,
            analyticsEnabled: false,
            prioritySupport: false,
            customBranding: false,
            apiAccess: false,
            maxFreeBoostsPerMonth: 0,
            features: [],
        },
    ],
};
