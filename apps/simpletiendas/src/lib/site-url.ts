export const TIENDAS_SITE_URL = (
    process.env.NEXT_PUBLIC_APP_URL
    || 'https://simpletiendas.app'
).replace(/\/$/, '');

export const TIENDAS_INTERNAL_API_BASE = (
    process.env.API_INTERNAL_URL
    || process.env.NEXT_PUBLIC_API_URL
    || 'http://127.0.0.1:4000'
).replace(/\/$/, '');

export function resolveAbsoluteMediaUrl(url?: string | null): string | undefined {
    if (!url) return undefined;
    if (url.startsWith('http://') || url.startsWith('https://')) return url;
    return `${TIENDAS_SITE_URL}${url.startsWith('/') ? '' : '/'}${url}`;
}
