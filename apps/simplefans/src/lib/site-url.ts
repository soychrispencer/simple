/** URL pública de SimpleFans (sin barra final). En producción: https://simplefans.app. */
export const FANS_SITE_URL = (process.env.NEXT_PUBLIC_APP_URL || 'https://simplefans.app').trim().replace(/\/+$/, '');
