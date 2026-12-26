import { API_BASE } from '@simple/config';

export type ApiClientResponse<T> = {
    status: number;
    ok: boolean;
    data: T | null;
};

export type ApiClientOptions = RequestInit & {
    timeoutMs?: number;
};

export async function apiFetch<T>(path: string, init: ApiClientOptions = {}): Promise<ApiClientResponse<T>> {
    const { timeoutMs = 15000, headers, signal, ...requestInit } = init;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), timeoutMs);

    if (signal) {
        if (signal.aborted) controller.abort(signal.reason);
        else signal.addEventListener('abort', () => controller.abort(signal.reason), { once: true });
    }

    try {
        const response = await fetch(`${API_BASE}${path}`, {
            credentials: 'include',
            headers: {
                'Content-Type': 'application/json',
                ...headers,
            },
            signal: controller.signal,
            ...requestInit,
        });
        const data = (await response.json().catch(() => null)) as T | null;
        return { status: response.status, ok: response.ok, data };
    } catch {
        return { status: 0, ok: false, data: null };
    } finally {
        clearTimeout(timeout);
    }
}

/**
 * Simplified API request wrapper matching the app-level `apiRequest` signature.
 * Delegates to `apiFetch` for timeout/abort handling.
 */
export async function apiRequest<T>(path: string, init?: ApiClientOptions): Promise<{ status: number; data: T | null }> {
    const result = await apiFetch<T>(path, init);
    return { status: result.status, data: result.data };
}

/**
 * Datos públicos para una página que se arma en el servidor: llega con el contenido puesto y las fotos parten al tiro.
 * Devuelve `null` si algo falla; la página los pide entonces desde el navegador.
 * `revalidate` son los segundos que se reutiliza la respuesta; 0 la pide siempre.
 */
export async function serverFetch<T>(path: string, revalidate = 60): Promise<T | null> {
    const base = (process.env.API_INTERNAL_URL || process.env.NEXT_PUBLIC_API_URL || 'http://127.0.0.1:4000').replace(/\/+$/, '');
    try {
        const response = await fetch(`${base}${path}`, {
            headers: { accept: 'application/json' },
            signal: AbortSignal.timeout(2500),
            ...(revalidate > 0 ? { next: { revalidate } } : { cache: 'no-store' }),
        } as RequestInit);
        return response.ok ? (await response.json()) as T : null;
    } catch {
        return null;
    }
}

/** Quien pide los datos: el navegador (`publicFetch`) o el servidor (`serverFetch`). */
export type PublicLoader = <T>(path: string) => Promise<T | null>;

/** Los parámetros que recibe una página del servidor, como los entrega el navegador. */
export function toSearchParams(params: Record<string, string | string[] | undefined>): URLSearchParams {
    const result = new URLSearchParams();
    for (const [key, value] of Object.entries(params)) {
        const first = Array.isArray(value) ? value[0] : value;
        if (first) result.set(key, first);
    }
    return result;
}

/**
 * Simple public fetch (no credentials, no auth). Returns parsed JSON or null.
 */
export async function publicFetch<T>(path: string): Promise<T | null> {
    try {
        const response = await fetch(`${API_BASE}${path}`, { cache: 'no-store' });
        if (!response.ok) return null;
        return (await response.json().catch(() => null)) as T | null;
    } catch {
        return null;
    }
}
