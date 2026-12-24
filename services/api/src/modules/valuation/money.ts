export function detectPriceCurrency(value: unknown): 'UF' | 'CLP' {
    return typeof value === 'string' && value.trim().toUpperCase().startsWith('UF') ? 'UF' : 'CLP';
}
