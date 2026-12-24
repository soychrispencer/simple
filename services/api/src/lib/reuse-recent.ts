/**
 * Comparte el resultado de una tarea cara: las llamadas simultáneas esperan la misma ejecución
 * y no se repite hasta que pasen `ttlMs`. Un fallo no se guarda.
 */
export function reuseRecent<T>(run: () => Promise<T>, ttlMs: number): () => Promise<T> {
    let current: { at: number; result: Promise<T> } | null = null;
    return () => {
        if (current && Date.now() - current.at < ttlMs) return current.result;
        const entry = { at: Date.now(), result: run() };
        current = entry;
        entry.result.catch(() => { if (current === entry) current = null; });
        return entry.result;
    };
}
