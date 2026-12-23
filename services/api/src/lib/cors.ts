/**
 * Orígenes permitidos para CORS y validación de cookies cross-origin.
 * Extraído de index.ts para modularización incremental.
 */

const LOCAL_ORIGINS = [
    'http://localhost:3000',
    'http://localhost:3001',
    'http://localhost:3002',
    'http://localhost:3003',
    'http://localhost:3004',
    'http://localhost:3005',
    'http://localhost:3006',
    'http://localhost:3008',
    'http://localhost:3009',
] as const;

// simpletickets.app no va aquí: pertenece a un tercero. SimpleTickets se agrega cuando tenga dominio propio.
const DEFAULT_CORS_ORIGINS = [
    'https://simpleautos.app',
    'https://simpleserenatas.app',
    'https://simplepropiedades.app',
    'https://simpleagenda.app',
    'https://simplefans.app',
    'https://simpletiendas.app',
    'https://simpleadmin.app',
    'https://simpleplataforma.app',
    'https://admin.simpleplataforma.app',
    'https://www.simpleautos.app',
    'https://www.simplepropiedades.app',
    'https://www.simpleagenda.app',
    'https://www.simplefans.app',
    'https://www.simpleadmin.app',
    'https://www.simpleplataforma.app',
    'https://www.simpleserenatas.app',
    'https://www.simpletiendas.app',
] as const;

export function getAllowedOrigins(options?: { isProduction?: boolean }): Set<string> {
    const production = options?.isProduction ?? process.env.NODE_ENV === 'production';
    const raw = process.env.CORS_ORIGINS;
    const extraOrigins = (raw ?? '')
        .split(',')
        .map((item) => item.trim())
        .filter(Boolean);
    return new Set([...DEFAULT_CORS_ORIGINS, ...(production ? [] : LOCAL_ORIGINS), ...extraOrigins]);
}

export const allowedOrigins = getAllowedOrigins();

export function getDefaultCorsOrigin(): string {
    const productionOrigin = (process.env.AUTOS_APP_URL?.trim() || 'https://simpleautos.app').replace(/\/$/, '');
    const deploymentHints = [
        process.env.NODE_ENV,
        process.env.INSTAGRAM_REDIRECT_URI,
        process.env.API_BASE_URL,
        process.env.API_PUBLIC_URL,
    ].filter(Boolean).join(' ');
    if (process.env.NODE_ENV === 'production' || /simpleplataforma\.app/i.test(deploymentHints)) {
        return productionOrigin;
    }
    return 'http://localhost:3000';
}

export const defaultCorsOrigin = getDefaultCorsOrigin();

export function isLocalOrigin(origin: string): boolean {
    return /^https?:\/\/localhost:\d+$/.test(origin) || /^https?:\/\/127\.0\.0\.1:\d+$/.test(origin);
}

export function isAllowedBrowserOrigin(origin: string, options?: { isProduction?: boolean }): boolean {
    if (!origin) return false;
    if (allowedOrigins.has(origin)) return true;
    const production = options?.isProduction ?? process.env.NODE_ENV === 'production';
    return !production && isLocalOrigin(origin);
}
