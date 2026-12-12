/**
 * Contenido adicional de la página web del profesional (SimpleAgenda):
 * formación, registro sanitario, convenios de salud y galería de fotos.
 * Se guarda como un solo JSON en `agenda_professional_profiles.site_extras`.
 */

export type AgendaEducationItem = {
    /** Ej.: «Psicóloga clínica», «Magíster en Psicología Clínica». */
    title: string;
    /** Ej.: «Universidad de Chile». */
    institution: string;
    /** Año de egreso o rango, texto libre corto (ej.: «2015»). */
    year: string;
};

export type AgendaGalleryItem = {
    url: string;
    caption: string;
};

export type AgendaHealthCoverage = {
    fonasa: boolean;
    isapre: boolean;
    /** Isapres con convenio; vacío = «Isapres» en general. */
    isapres: string[];
    /** Entrega boleta para solicitar reembolso. */
    reimbursement: boolean;
    /** Aclaración breve (ej.: «Fonasa nivel 3»). */
    note: string;
};

export type AgendaSiteExtras = {
    education: AgendaEducationItem[];
    /** N° de registro en la Superintendencia de Salud (prestadores individuales). */
    registryNumber: string;
    yearsExperience: number | null;
    coverage: AgendaHealthCoverage;
    gallery: AgendaGalleryItem[];
    /** Link para dejar una reseña en la ficha de Google del negocio. */
    googleReviewUrl: string;
};

export const AGENDA_SITE_EXTRAS_LIMITS = {
    education: 8,
    gallery: 12,
    text: 140,
    note: 160,
} as const;

/** Isapres abiertas en Chile, para elegir rápido en el panel. */
export const CHILE_ISAPRES = [
    'Banmédica',
    'Colmena',
    'Consalud',
    'CruzBlanca',
    'Esencial',
    'Nueva Masvida',
    'Vida Tres',
] as const;

/** Buscador público del Registro Nacional de Prestadores Individuales de Salud. */
export const CHILE_HEALTH_REGISTRY_URL = 'https://rnpi.superdesalud.gob.cl/';

export function emptyAgendaSiteExtras(): AgendaSiteExtras {
    return {
        education: [],
        registryNumber: '',
        yearsExperience: null,
        coverage: { fonasa: false, isapre: false, isapres: [], reimbursement: false, note: '' },
        gallery: [],
        googleReviewUrl: '',
    };
}

function text(value: unknown, max: number = AGENDA_SITE_EXTRAS_LIMITS.text): string {
    return typeof value === 'string' ? value.replace(/\s+/g, ' ').trim().slice(0, max) : '';
}

function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function mediaUrl(value: unknown): string {
    const url = typeof value === 'string' ? value.trim() : '';
    if (!url || url.length > 500) return '';
    if (url.startsWith('/uploads/')) return url;
    return /^https:\/\/[^\s"'<>]+$/i.test(url) ? url : '';
}

/** Limpia y acota lo que venga del cliente o de la base de datos. */
export function normalizeAgendaSiteExtras(raw: unknown): AgendaSiteExtras {
    const base = emptyAgendaSiteExtras();
    if (!isRecord(raw)) return base;

    const education = Array.isArray(raw.education)
        ? raw.education
            .filter(isRecord)
            .map((item) => ({
                title: text(item.title),
                institution: text(item.institution),
                year: text(item.year, 20),
            }))
            .filter((item) => item.title)
            .slice(0, AGENDA_SITE_EXTRAS_LIMITS.education)
        : [];

    const years = typeof raw.yearsExperience === 'number' ? raw.yearsExperience : Number(raw.yearsExperience);
    const yearsExperience = Number.isFinite(years) && years >= 1 && years <= 70 ? Math.round(years) : null;

    const coverageRaw = isRecord(raw.coverage) ? raw.coverage : {};
    const isapre = coverageRaw.isapre === true;
    const coverage: AgendaHealthCoverage = {
        fonasa: coverageRaw.fonasa === true,
        isapre,
        isapres: isapre && Array.isArray(coverageRaw.isapres)
            ? Array.from(new Set(coverageRaw.isapres.map((name) => text(name, 40)).filter(Boolean))).slice(0, 12)
            : [],
        reimbursement: coverageRaw.reimbursement === true,
        note: text(coverageRaw.note, AGENDA_SITE_EXTRAS_LIMITS.note),
    };

    const seen = new Set<string>();
    const gallery = Array.isArray(raw.gallery)
        ? raw.gallery
            .filter(isRecord)
            .map((item) => ({ url: mediaUrl(item.url), caption: text(item.caption) }))
            .filter((item) => {
                if (!item.url || seen.has(item.url)) return false;
                seen.add(item.url);
                return true;
            })
            .slice(0, AGENDA_SITE_EXTRAS_LIMITS.gallery)
        : [];

    return {
        education,
        registryNumber: text(raw.registryNumber, 30).replace(/[^\p{L}\p{N} .\-/]/gu, ''),
        yearsExperience,
        coverage,
        gallery,
        googleReviewUrl: normalizeGoogleReviewUrl(raw.googleReviewUrl),
    };
}

const GOOGLE_REVIEW_HOSTS = /^(?:[a-z0-9-]+\.)*(?:google\.(?:com|co)(?:\.[a-z]{2})?|google\.[a-z]{2}|g\.page|goo\.gl)$/i;

/** Solo links https de Google (ficha, Maps o g.page); cualquier otro se descarta. */
export function normalizeGoogleReviewUrl(value: unknown): string {
    const raw = typeof value === 'string' ? value.trim() : '';
    if (!raw || raw.length > 500) return '';
    try {
        const url = new URL(raw);
        if (url.protocol !== 'https:' || !GOOGLE_REVIEW_HOSTS.test(url.hostname)) return '';
        return url.toString();
    } catch {
        return '';
    }
}

export function hasAgendaHealthCoverage(coverage: AgendaHealthCoverage | null | undefined): boolean {
    return Boolean(coverage && (coverage.fonasa || coverage.isapre || coverage.reimbursement));
}

/** «Fonasa, Isapres (Banmédica, Colmena) y boleta para reembolso». */
export function describeAgendaHealthCoverage(coverage: AgendaHealthCoverage): string {
    const parts: string[] = [];
    if (coverage.fonasa) parts.push('Fonasa');
    if (coverage.isapre) parts.push(coverage.isapres.length > 0 ? `Isapres (${coverage.isapres.join(', ')})` : 'Isapres');
    if (coverage.reimbursement) parts.push('boleta para reembolso');
    if (parts.length <= 1) return parts.join('');
    return `${parts.slice(0, -1).join(', ')} y ${parts[parts.length - 1]}`;
}
