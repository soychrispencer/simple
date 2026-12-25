/** Hay conexión si la última petición llegó al servidor; el navegador solo sabe si hay red. */
let offline = false;
const listeners = new Set<() => void>();

export const isOffline = () => offline;

export function markOffline(value: boolean): void {
    // En el servidor este módulo es de todos: ahí no se guarda nada.
    if (typeof window === 'undefined' || offline === value) return;
    offline = value;
    listeners.forEach((listener) => listener());
}

export function onConnectivity(listener: () => void): () => void {
    listeners.add(listener);
    return () => { listeners.delete(listener); };
}
