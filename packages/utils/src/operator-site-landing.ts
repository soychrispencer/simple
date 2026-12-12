import type { OperatorSiteColorMode, OperatorSiteLayout } from './operator-site-theme.js';

export type OperatorSiteLandingTone = 'cercano' | 'profesional' | 'sereno' | 'premium' | 'dinamico';
/** Bloques que se pueden mostrar, ocultar y reordenar (van después de los servicios). */
export const OPERATOR_SITE_LANDING_SECTIONS = ['gallery', 'about', 'highlights', 'reviews', 'location', 'faq', 'contact'] as const;
export type OperatorSiteLandingSection = (typeof OPERATOR_SITE_LANDING_SECTIONS)[number];
export const OPERATOR_SITE_LANDING_MAX_FAQS = 8;

/**
 * Deja un orden guardado completo y sin repetidos. Los bloques que no traía
 * (por ejemplo, uno nuevo) se insertan junto al bloque que los precede en el
 * orden recomendado, para no mover lo que el profesional ya ordenó.
 */
export function normalizeOperatorSiteSectionOrder(order: unknown): OperatorSiteLandingSection[] | undefined {
    if (!Array.isArray(order)) return undefined;
    const valid = new Set<string>(OPERATOR_SITE_LANDING_SECTIONS);
    const result: OperatorSiteLandingSection[] = [];
    for (const item of order) {
        if (typeof item === 'string' && valid.has(item) && !result.includes(item as OperatorSiteLandingSection)) {
            result.push(item as OperatorSiteLandingSection);
        }
    }
    if (result.length === 0) return undefined;
    OPERATOR_SITE_LANDING_SECTIONS.forEach((section, index) => {
        if (result.includes(section)) return;
        const previous = OPERATOR_SITE_LANDING_SECTIONS.slice(0, index).reverse().find((item) => result.includes(item));
        result.splice(previous ? result.indexOf(previous) + 1 : 0, 0, section);
    });
    return result;
}

export type OperatorSiteLandingGenerationTarget = 'all' | 'hero' | 'about' | 'highlights' | 'seo';

export type OperatorSiteLandingBrief = {
    audience: string;
    differentiators: string;
    credentials: string;
    tone: OperatorSiteLandingTone;
};

export type OperatorSiteLandingHighlight = {
    title: string;
    description: string;
};

export type OperatorSiteLandingFaq = {
    question: string;
    answer: string;
};

export type OperatorSiteLandingContent = {
    heroHeadline: string;
    heroSubheadline: string;
    aboutTitle: string;
    aboutText: string;
    highlightsTitle: string;
    highlights: OperatorSiteLandingHighlight[];
    seoTitle: string;
    seoDescription: string;
    sections?: Partial<Record<OperatorSiteLandingSection, boolean>>;
    sectionOrder?: OperatorSiteLandingSection[];
    /** Preguntas frecuentes propias; van antes de las que arma la página sola. */
    faqs?: OperatorSiteLandingFaq[];
    /** Imagen propia al compartir el link (1200×630); vacía = la que se arma sola. */
    shareImageUrl?: string | null;
};

export type OperatorSiteLandingAppearance = {
    layout: OperatorSiteLayout;
    colorMode: OperatorSiteColorMode;
    accentColor: string;
    avatarUrl: string | null;
    coverUrl: string | null;
};

export type OperatorSiteLandingVersion = {
    content: OperatorSiteLandingContent | null;
    appearance: OperatorSiteLandingAppearance;
};

/**
 * Datos del perfil que se editan en Mi página y solo se aplican al publicar
 * (nombre, foto, presentación, contacto, redes y extras del sitio).
 */
export type OperatorSiteProfileDraft = {
    displayName: string;
    headline: string | null;
    bio: string | null;
    avatarUrl: string | null;
    publicEmail: string | null;
    publicPhone: string | null;
    publicWhatsapp: string | null;
    websiteUrl: string | null;
    instagramUrl: string | null;
    facebookUrl: string | null;
    linkedinUrl: string | null;
    tiktokUrl: string | null;
    youtubeUrl: string | null;
    twitterUrl: string | null;
    /** Extras propios de cada vertical (en Agenda: trayectoria, fotos, reseñas de Google). */
    siteExtras?: unknown;
};

export const OPERATOR_SITE_PROFILE_DRAFT_KEYS = [
    'displayName', 'headline', 'bio', 'avatarUrl',
    'publicEmail', 'publicPhone', 'publicWhatsapp', 'websiteUrl',
    'instagramUrl', 'facebookUrl', 'linkedinUrl', 'tiktokUrl', 'youtubeUrl', 'twitterUrl',
] as const;

export type OperatorSiteLandingConfig = {
    version: 1;
    brief: OperatorSiteLandingBrief;
    draft: OperatorSiteLandingContent | null;
    published: OperatorSiteLandingContent | null;
    draftAppearance?: OperatorSiteLandingAppearance;
    draftRevision?: string;
    previous?: OperatorSiteLandingVersion;
    publishedAt?: string;
    /** Cambios del perfil pendientes de publicar. */
    draftProfile?: OperatorSiteProfileDraft;
    /** Cuándo usó el asistente «Haz mi página» por primera vez (en Gratis es una vez). */
    aiWizardUsedAt?: string;
};

export const DEFAULT_OPERATOR_SITE_LANDING_BRIEF: OperatorSiteLandingBrief = {
    audience: '',
    differentiators: '',
    credentials: '',
    tone: 'profesional',
};

export function emptyOperatorSiteLandingConfig(): OperatorSiteLandingConfig {
    return {
        version: 1,
        brief: { ...DEFAULT_OPERATOR_SITE_LANDING_BRIEF },
        draft: null,
        published: null,
    };
}
