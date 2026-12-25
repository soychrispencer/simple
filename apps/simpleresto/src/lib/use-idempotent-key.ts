import { useCallback, useRef } from 'react';
import { createIdempotencyKey } from '@/lib/resto-api';

/**
 * Devuelve la misma Idempotency-Key mientras el cuerpo del command no cambie,
 * así un reintento (doble clic, red caída) no duplica la acción y un cambio
 * real de datos usa una clave nueva (reutilizarla devolvería 422).
 */
export function useIdempotentKey(scope: string) {
    const last = useRef<{ body: string; key: string } | null>(null);
    const keyFor = useCallback((body: unknown) => {
        const serialized = JSON.stringify(body);
        if (last.current?.body === serialized) return last.current.key;
        const key = createIdempotencyKey(scope);
        last.current = { body: serialized, key };
        return key;
    }, [scope]);
    const reset = useCallback(() => {
        last.current = null;
    }, []);
    return { keyFor, reset };
}
