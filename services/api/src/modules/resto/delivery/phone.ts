/** Código de país y largos válidos del número nacional. */
const PHONE_RULES: Record<string, { code: string; lengths: number[] }> = {
    CL: { code: '56', lengths: [9] },
    AR: { code: '54', lengths: [10, 11] },
    PE: { code: '51', lengths: [8, 9] },
    CO: { code: '57', lengths: [10] },
    MX: { code: '52', lengths: [10] },
    UY: { code: '598', lengths: [8] },
    US: { code: '1', lengths: [10] },
};

/** Uber exige `+` y el código de país; la gente escribe "9 1234 5678". null = no es un teléfono. */
export function normalizePhone(raw: string, countryCode: string): string | null {
    const trimmed = raw.trim().replace(/^00/, '+');
    const digits = trimmed.replace(/\D/g, '');
    const rule = PHONE_RULES[countryCode];
    if (rule && digits.startsWith(rule.code) && rule.lengths.includes(digits.length - rule.code.length)) return `+${digits}`;
    if (trimmed.startsWith('+')) {
        if (rule && digits.startsWith(rule.code) && countryCode !== 'US') return null;
        return digits.length >= 8 && digits.length <= 15 ? `+${digits}` : null;
    }
    const national = digits.replace(/^0+/, '');
    return rule?.lengths.includes(national.length) ? `+${rule.code}${national}` : null;
}
