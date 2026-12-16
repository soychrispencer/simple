/** Modalidad de cada día del horario semanal. */
export type RuleModality = 'both' | 'online' | 'presential';

export function ruleModality(value: unknown): RuleModality {
    return value === 'online' || value === 'presential' ? value : 'both';
}

/** Modalidades en que se puede atender un servicio. Sin servicio devuelve undefined (no filtra). */
export function serviceModalities(service: { isOnline?: boolean | null; isPresential?: boolean | null } | null | undefined): string[] | undefined {
    if (!service) return undefined;
    const list = [service.isOnline ? 'online' : null, service.isPresential ? 'presential' : null].filter(Boolean) as string[];
    return list.length > 0 ? list : undefined;
}

/** Deja solo los horarios de los días en que se atiende en alguna de esas modalidades. */
export function rulesForModalities<T extends { modality?: string | null }>(rules: T[], modalities?: string[]): T[] {
    if (!modalities?.length) return rules;
    return rules.filter((rule) => {
        const modality = ruleModality(rule.modality);
        return modality === 'both' || modalities.includes(modality);
    });
}
