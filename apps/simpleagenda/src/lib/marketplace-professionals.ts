import { API_BASE } from '@simple/config';

export type MarketplaceProfessional = {
    slug: string;
    displayName: string | null;
    profession: string | null;
    headline: string | null;
    avatarUrl: string | null;
    coverUrl?: string | null;
    city: string | null;
    region: string | null;
    countryCode: string;
    servesOnline: boolean;
    servesPresential: boolean;
};


export function resolveProfessionalMediaUrl(value: string | null | undefined): string | null {
    if (!value?.trim()) return null;
    const trimmed = value.trim();
    if (trimmed.startsWith('http://') || trimmed.startsWith('https://') || trimmed.startsWith('data:')) {
        return trimmed;
    }
    if (trimmed.startsWith('/uploads/') || trimmed.startsWith('uploads/')) {
        const clean = trimmed.startsWith('/') ? trimmed : `/${trimmed}`;
        return `${API_BASE}${clean}`;
    }
    if (trimmed.startsWith('/')) {
        return trimmed;
    }
    return `${API_BASE}/${trimmed}`;
}
