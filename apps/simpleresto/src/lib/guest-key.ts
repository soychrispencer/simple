const STORAGE_KEY = 'simpleresto:telefono';
let memory: string | null = null;

/** Identificador al azar de este teléfono: el servidor distingue así quién está pagando qué parte. No dice quién es. */
export function guestKey(): string {
    try {
        const saved = localStorage.getItem(STORAGE_KEY);
        if (saved && /^[A-Za-z0-9_-]{16,40}$/.test(saved)) return saved;
    } catch {
        if (memory) return memory;
    }
    memory = Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) => byte.toString(16).padStart(2, '0')).join('');
    try {
        localStorage.setItem(STORAGE_KEY, memory);
    } catch {
        // Sin almacenamiento: vale mientras la página siga abierta.
    }
    return memory;
}
