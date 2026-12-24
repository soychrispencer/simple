/**
 * `fetch` hacia servicios de terceros. Sin un límite, un proveedor colgado deja esperando
 * a la persona (y a la conexión) hasta cinco minutos.
 */
export function fetchExternal(url: string | URL, init: RequestInit = {}, timeoutMs = 15_000): Promise<Response> {
    return fetch(url, { ...init, signal: init.signal ?? AbortSignal.timeout(timeoutMs) });
}
