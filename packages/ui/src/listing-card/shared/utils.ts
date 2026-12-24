import type { ListingBadgeTone, ListingVariant, OwnerListingStatus } from '../types';

export function initialsFromName(name: string): string {
    return name
        .trim()
        .split(/\s+/)
        .slice(0, 2)
        .map((part) => part[0] ?? '')
        .join('')
        .toUpperCase();
}

export function formatMetric(value: number): string {
    if (value >= 1000) {
        const units = Math.round(value / 100) / 10;
        return `${units}k`;
    }
    return value.toLocaleString('es-CL');
}

export function variantBadgeLabel(variant: ListingVariant): string {
    if (variant === 'rent') return 'Arriendo';
    if (variant === 'auction') return 'Subasta';
    if (variant === 'project') return 'Proyecto';
    return 'Venta';
}

export function defaultCtaByVariant(variant: ListingVariant): string {
    if (variant === 'rent') return 'Ver disponibilidad';
    if (variant === 'auction') return 'Entrar';
    if (variant === 'project') return 'Ver proyecto';
    return 'Ver detalle';
}

export type StatusPalette = {
    tone: ListingBadgeTone;
    borderColor: string;
    label: string;
};

export function ownerStatusPalette(status: OwnerListingStatus, explicitLabel?: string): StatusPalette {
    switch (status) {
        case 'active':
            return { tone: 'success', borderColor: 'var(--color-success)', label: explicitLabel ?? 'Activa' };
        case 'paused':
            return { tone: 'warning', borderColor: 'var(--color-warning)', label: explicitLabel ?? 'Pausada' };
        case 'expired':
            return { tone: 'danger', borderColor: 'var(--color-error)', label: explicitLabel ?? 'Expirada' };
        case 'sold':
            return { tone: 'accent', borderColor: 'var(--accent)', label: explicitLabel ?? 'Vendida' };
        case 'review_required':
            return { tone: 'info', borderColor: '#2563eb', label: explicitLabel ?? 'Revisar' };
        case 'draft':
        default:
            return { tone: 'neutral', borderColor: 'var(--border-strong)', label: explicitLabel ?? 'Borrador' };
    }
}
