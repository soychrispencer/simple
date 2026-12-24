/**
 * Patrón para buscar un texto en cualquier parte con LIKE o ILIKE.
 * Escapa los comodines: sin esto, buscar «50%» o «_» encuentra cualquier cosa.
 */
export function likeContains(text: string): string {
    return `%${text.replace(/[\\%_]/g, '\\$&')}%`;
}
