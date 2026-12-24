export function normalizePhoneInput(phone: string, mode: 'cl' | 'international') {
    const cleaned = phone.replace(/[^\d+]/g, '');
    if (!cleaned) return '';
    if (mode === 'international') {
        const digits = cleaned.replace(/\+/g, '');
        return digits ? `+${digits}` : '';
    }
    if (cleaned.startsWith('+')) return cleaned;
    if (cleaned.startsWith('569')) return `+${cleaned}`;
    if (cleaned.startsWith('9')) return `+56${cleaned}`;
    return cleaned;
}

export function isValidPhoneForMode(phone: string, mode: 'cl' | 'international') {
    if (phone === '') return true;
    if (mode === 'international') return /^\+\d{7,15}$/.test(phone);
    return /^\+569\d{8}$/.test(phone);
}
