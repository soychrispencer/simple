import { useSyncExternalStore } from 'react';

/** Hay conexión si la última petición llegó al servidor; el navegador solo sabe si hay red. */
let offline = false;
const listeners = new Set<() => void>();

export function markOffline(value: boolean): void {
    if (offline === value) return;
    offline = value;
    listeners.forEach((listener) => listener());
}

const subscribe = (listener: () => void) => {
    listeners.add(listener);
    return () => { listeners.delete(listener); };
};
export const useOffline = () => useSyncExternalStore(subscribe, () => offline, () => false);
