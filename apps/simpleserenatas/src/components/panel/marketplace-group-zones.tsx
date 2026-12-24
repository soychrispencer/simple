'use client';

import type { ProviderGroup } from '@/lib/serenatas-api';
import { profileZonesSummary } from '@/lib/marketplace-group-display';


/** Resumen compacto para fichas (sin listar todas las comunas). */
export function MarketplaceGroupZonesSummary({
    group,
    maxVisible = 4,
    className = '',
}: {
    group: ProviderGroup;
    maxVisible?: number;
    className?: string;
}) {
    const line = profileZonesSummary(group, maxVisible);
    if (!line) {
        return <p className={`text-sm text-fg-muted ${className}`.trim()}>Zonas de atención por publicar</p>;
    }
    const region = group.region?.trim();
    return (
        <p className={`text-sm leading-snug text-fg ${className}`.trim()}>
            {region ? (
                <>
                    <span className="text-fg-muted">{region}: </span>
                    {line}
                </>
            ) : (
                line
            )}
        </p>
    );
}
