const PREFIX = 'simple:tab:';

/**
 * Lo que una pestaña recuerda al recargar, para dibujar el panel sin esperar al servidor.
 * Es solo para mostrar algo mientras llega la respuesta real: nunca decide permisos.
 * Se borra al cerrar la sesión o la pestaña.
 */
export function readTabMemory<T>(key: string): T | null {
    if (typeof window === 'undefined') return null;
    try {
        const saved = window.sessionStorage.getItem(PREFIX + key);
        return saved ? JSON.parse(saved) as T : null;
    } catch {
        return null;
    }
}

export function writeTabMemory(key: string, value: unknown): void {
    if (typeof window === 'undefined') return;
    try {
        window.sessionStorage.setItem(PREFIX + key, JSON.stringify(value));
    } catch {
        // Sin espacio o sin permiso: la próxima carga solo espera un poco más.
    }
}

/** Olvida todo: lo de una persona no puede quedar para la siguiente. */
export function clearTabMemory(): void {
    if (typeof window === 'undefined') return;
    try {
        Object.keys(window.sessionStorage)
            .filter((key) => key.startsWith(PREFIX))
            .forEach((key) => window.sessionStorage.removeItem(key));
    } catch {
        // Sin acceso al almacenamiento no hay nada guardado.
    }
}
