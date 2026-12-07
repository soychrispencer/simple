import {
    normalizeAgendaSiteExtras,
    type AgendaSiteExtras,
    type OperatorSiteLandingAppearance,
    type OperatorSiteLandingContent,
    type OperatorSiteProfileDraft,
} from '@simple/utils';
import type { AgendaProfile, NpsResponseRow } from '@/lib/agenda-api';

/** Borrador del perfil con los extras de Agenda ya normalizados. */
export type AgendaPageProfileDraft = Omit<OperatorSiteProfileDraft, 'siteExtras'> & {
    siteExtras: AgendaSiteExtras;
};

export type AgendaPageReview = {
    id: string;
    stars: number;
    comment: string | null;
    authorLabel: string;
    submittedAt: string | null;
};

/** Lo que el editor le manda a la vista previa en vivo (iframe). */
export type AgendaPagePreviewState = {
    profile: AgendaPageProfileDraft;
    /** null en Gratis: la página usa el diseño estándar. */
    content: OperatorSiteLandingContent | null;
    appearance: OperatorSiteLandingAppearance;
    reviews: AgendaPageReview[] | null;
    /** Sección a mostrar (id del bloque en la página pública). */
    scrollTo?: string | null;
};

export const PAGE_PREVIEW_STATE_MESSAGE = 'simple:agenda-page-preview-state';
export const PAGE_PREVIEW_READY_MESSAGE = 'simple:agenda-page-preview-ready';
/** La vista previa avisa qué sección tocó la persona, para abrir ese bloque en el editor. */
export const PAGE_PREVIEW_SECTION_MESSAGE = 'simple:agenda-page-preview-section';

export const EMPTY_PAGE_CONTENT: OperatorSiteLandingContent = {
    heroHeadline: '',
    heroSubheadline: '',
    aboutTitle: '',
    aboutText: '',
    highlightsTitle: '',
    highlights: [],
    seoTitle: '',
    seoDescription: '',
};

/** Lo publicado hoy, en forma de borrador. */
export function publishedProfileDraft(profile: AgendaProfile): AgendaPageProfileDraft {
    return {
        displayName: profile.displayName ?? '',
        headline: profile.headline ?? null,
        bio: profile.bio ?? null,
        avatarUrl: profile.avatarUrl ?? null,
        publicEmail: profile.publicEmail ?? null,
        publicPhone: profile.publicPhone ?? null,
        publicWhatsapp: profile.publicWhatsapp ?? null,
        websiteUrl: profile.websiteUrl ?? null,
        instagramUrl: profile.instagramUrl ?? null,
        facebookUrl: profile.facebookUrl ?? null,
        linkedinUrl: profile.linkedinUrl ?? null,
        tiktokUrl: profile.tiktokUrl ?? null,
        youtubeUrl: profile.youtubeUrl ?? null,
        twitterUrl: profile.twitterUrl ?? null,
        siteExtras: normalizeAgendaSiteExtras(profile.siteExtras),
    };
}

/** Borrador pendiente si existe; si no, lo publicado. */
export function currentProfileDraft(profile: AgendaProfile): AgendaPageProfileDraft {
    const published = publishedProfileDraft(profile);
    const pending = profile.operatorSiteLandingConfig?.draftProfile;
    if (!pending) return published;
    return {
        ...published,
        ...pending,
        siteExtras: normalizeAgendaSiteExtras(pending.siteExtras ?? published.siteExtras),
    };
}

/** Compara borradores ignorando espacios y vacíos (null === ''). */
export function sameProfileDraft(a: AgendaPageProfileDraft, b: AgendaPageProfileDraft): boolean {
    const clean = (draft: AgendaPageProfileDraft) => JSON.stringify({
        ...Object.fromEntries(Object.entries(draft).map(([key, value]) => [key, typeof value === 'string' ? value.trim() || null : value])),
        siteExtras: normalizeAgendaSiteExtras(draft.siteExtras),
    });
    return clean(a) === clean(b);
}

/** Forma que acepta la API (sin vacíos). */
export function profileDraftPayload(draft: AgendaPageProfileDraft): OperatorSiteProfileDraft {
    const text = (value: string | null) => (value?.trim() ? value.trim() : null);
    return {
        displayName: draft.displayName.trim(),
        headline: text(draft.headline),
        bio: text(draft.bio),
        avatarUrl: draft.avatarUrl,
        publicEmail: text(draft.publicEmail),
        publicPhone: text(draft.publicPhone),
        publicWhatsapp: text(draft.publicWhatsapp),
        websiteUrl: text(draft.websiteUrl),
        instagramUrl: text(draft.instagramUrl),
        facebookUrl: text(draft.facebookUrl),
        linkedinUrl: text(draft.linkedinUrl),
        tiktokUrl: text(draft.tiktokUrl),
        youtubeUrl: text(draft.youtubeUrl),
        twitterUrl: text(draft.twitterUrl),
        siteExtras: normalizeAgendaSiteExtras(draft.siteExtras),
    };
}

function reviewAuthor(rawName?: string | null): string {
    const parts = (rawName ?? '').trim().split(/\s+/).filter(Boolean);
    if (parts.length === 0) return 'Paciente verificado';
    if (parts.length === 1) return parts[0];
    return `${parts[0]} ${parts[1][0]?.toUpperCase() ?? ''}.`;
}

export function reviewStars(row: Pick<NpsResponseRow, 'ratingStars' | 'score'>): number {
    if (typeof row.ratingStars === 'number' && row.ratingStars >= 1 && row.ratingStars <= 5) return Math.round(row.ratingStars);
    const score = typeof row.score === 'number' ? row.score : 10;
    return Math.max(1, Math.min(5, Math.round(score / 2)));
}

/** Mismas reglas que la página pública: visible, con permiso del cliente y respondida. */
export function publicReviewsFromNps(rows: NpsResponseRow[]): AgendaPageReview[] {
    return rows
        .filter((row) => row.isPublic && row.publicConsent && row.submittedAt)
        .map((row) => ({
            id: row.id,
            stars: reviewStars(row),
            comment: row.comment ?? null,
            authorLabel: reviewAuthor(row.clientName),
            submittedAt: row.submittedAt,
        }));
}

export function reviewSummary(reviews: AgendaPageReview[]): { count: number; averageStars: number } | null {
    if (reviews.length === 0) return null;
    return {
        count: reviews.length,
        averageStars: Number((reviews.reduce((sum, review) => sum + review.stars, 0) / reviews.length).toFixed(1)),
    };
}
