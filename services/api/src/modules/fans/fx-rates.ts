import { FANS_CURRENCY_META, type FansCurrencyCode } from './pricing.js';

const SUPPORTED_CURRENCIES: FansCurrencyCode[] = ['CLP', 'USD', 'MXN', 'COP', 'ARS', 'BRL', 'PEN'];
const FX_TTL_MS = 6 * 60 * 60 * 1000;
const MP_SITE_CACHE_TTL_MS = 24 * 60 * 60 * 1000;

export type FansFxRateMap = Record<FansCurrencyCode, number>;

type CachedFxSnapshot = {
    rates: FansFxRateMap;
    source: 'live' | 'fallback';
    updatedAt: string;
    expiresAt: number;
};

const SITE_ID_TO_CURRENCY: Record<string, FansCurrencyCode> = {
    MLC: 'CLP',
    MLM: 'MXN',
    MLA: 'ARS',
    MCO: 'COP',
    MLB: 'BRL',
    MPE: 'PEN',
};

const COUNTRY_TO_CURRENCY: Record<string, FansCurrencyCode> = {
    CL: 'CLP',
    MX: 'MXN',
    AR: 'ARS',
    CO: 'COP',
    BR: 'BRL',
    PE: 'PEN',
};

function buildFallbackRates(): FansFxRateMap {
    return {
        CLP: FANS_CURRENCY_META.CLP.usdRateApprox,
        USD: 1,
        MXN: FANS_CURRENCY_META.MXN.usdRateApprox,
        COP: FANS_CURRENCY_META.COP.usdRateApprox,
        ARS: FANS_CURRENCY_META.ARS.usdRateApprox,
        BRL: FANS_CURRENCY_META.BRL.usdRateApprox,
        PEN: FANS_CURRENCY_META.PEN.usdRateApprox,
    };
}

let cachedFx: CachedFxSnapshot | null = null;
const mpSiteCurrencyCache = new Map<string, { currency: FansCurrencyCode; expiresAt: number }>();

export async function getLiveUsdFxRates(): Promise<{
    rates: FansFxRateMap;
    source: 'live' | 'fallback';
    updatedAt: string;
}> {
    const now = Date.now();
    if (cachedFx && now < cachedFx.expiresAt) {
        return {
            rates: cachedFx.rates,
            source: cachedFx.source,
            updatedAt: cachedFx.updatedAt,
        };
    }

    const fallback = buildFallbackRates();
    const fallbackUpdatedAt = new Date(now).toISOString();

    if (process.env.NODE_ENV === 'test' || process.env.VITEST) {
        return { rates: fallback, source: 'fallback', updatedAt: fallbackUpdatedAt };
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3500);
    try {
        const res = await fetch('https://open.er-api.com/v6/latest/USD', {
            signal: controller.signal,
            headers: { Accept: 'application/json' },
        });
        if (!res.ok) throw new Error(`FX HTTP ${res.status}`);
        const payload = await res.json() as {
            result?: string;
            time_last_update_utc?: string;
            rates?: Record<string, number>;
        };
        const apiRates = payload?.rates;
        if (!apiRates || typeof apiRates !== 'object') {
            throw new Error('Invalid FX payload');
        }

        const merged = { ...fallback };
        for (const code of SUPPORTED_CURRENCIES) {
            const val = apiRates[code];
            if (typeof val === 'number' && Number.isFinite(val) && val > 0) {
                merged[code] = code === 'USD' ? 1 : val;
            }
        }
        const updatedAt = payload.time_last_update_utc
            ? new Date(payload.time_last_update_utc).toISOString()
            : fallbackUpdatedAt;

        cachedFx = {
            rates: merged,
            source: 'live',
            updatedAt,
            expiresAt: now + FX_TTL_MS,
        };
        return { rates: merged, source: 'live', updatedAt };
    } catch {
        cachedFx = {
            rates: fallback,
            source: 'fallback',
            updatedAt: fallbackUpdatedAt,
            expiresAt: now + 5 * 60 * 1000,
        };
        return { rates: fallback, source: 'fallback', updatedAt: fallbackUpdatedAt };
    } finally {
        clearTimeout(timer);
    }
}

export function roundAmountForCurrency(amount: number, currency: FansCurrencyCode): number {
    if (currency === 'CLP' || currency === 'COP' || currency === 'ARS') {
        return Math.max(1, Math.round(amount));
    }
    return Math.max(0.5, Math.round(amount * 100) / 100);
}

export function convertAmountUsingRates(
    amount: number,
    fromCurrency: FansCurrencyCode,
    toCurrency: FansCurrencyCode,
    rates: FansFxRateMap = buildFallbackRates(),
): { convertedAmount: number; fxRate: number } {
    if (fromCurrency === toCurrency) {
        return {
            convertedAmount: roundAmountForCurrency(amount, toCurrency),
            fxRate: 1,
        };
    }
    const fromRate = rates[fromCurrency] || FANS_CURRENCY_META[fromCurrency]?.usdRateApprox || 1;
    const toRate = rates[toCurrency] || FANS_CURRENCY_META[toCurrency]?.usdRateApprox || 1;
    const fxRate = toRate / fromRate;
    const rawConverted = (amount / fromRate) * toRate;
    return {
        convertedAmount: roundAmountForCurrency(rawConverted, toCurrency),
        fxRate,
    };
}

export function resolveMercadoPagoCurrencyFromSiteOrCountry(
    siteId?: string | null,
    countryCode?: string | null,
): FansCurrencyCode {
    if (siteId) {
        const mapped = SITE_ID_TO_CURRENCY[siteId.trim().toUpperCase()];
        if (mapped) return mapped;
    }
    if (countryCode) {
        const mapped = COUNTRY_TO_CURRENCY[countryCode.trim().toUpperCase()];
        if (mapped) return mapped;
    }
    const envDefault = (process.env.FANS_PLATFORM_MP_CURRENCY ?? 'CLP').trim().toUpperCase();
    return (envDefault in COUNTRY_TO_CURRENCY || envDefault === 'CLP')
        ? (envDefault as FansCurrencyCode)
        : 'CLP';
}

export function getCachedMercadoPagoSiteCurrency(
    accessToken?: string | null,
    countryCode?: string | null,
): FansCurrencyCode | null {
    if (!accessToken) return null;
    const cacheKey = `${accessToken.slice(0, 12)}:${accessToken.slice(-8)}`;
    const cached = mpSiteCurrencyCache.get(cacheKey);
    if (cached && Date.now() < cached.expiresAt) {
        return cached.currency;
    }
    return resolveMercadoPagoCurrencyFromSiteOrCountry(null, countryCode);
}

export async function fetchMercadoPagoSiteCurrency(
    accessToken: string,
    countryCode?: string | null,
): Promise<FansCurrencyCode> {
    const cacheKey = `${accessToken.slice(0, 12)}:${accessToken.slice(-8)}`;
    const now = Date.now();
    const cached = mpSiteCurrencyCache.get(cacheKey);
    if (cached && now < cached.expiresAt) {
        return cached.currency;
    }

    const fallback = resolveMercadoPagoCurrencyFromSiteOrCountry(null, countryCode);
    if (process.env.NODE_ENV === 'test' || process.env.VITEST) {
        return fallback;
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 2500);
    try {
        const res = await fetch('https://api.mercadopago.com/users/me', {
            signal: controller.signal,
            headers: {
                Authorization: `Bearer ${accessToken}`,
                Accept: 'application/json',
            },
        });
        if (!res.ok) return fallback;
        const payload = await res.json() as { site_id?: string; country_id?: string };
        const resolved = resolveMercadoPagoCurrencyFromSiteOrCountry(payload.site_id, payload.country_id ?? countryCode);
        mpSiteCurrencyCache.set(cacheKey, {
            currency: resolved,
            expiresAt: now + MP_SITE_CACHE_TTL_MS,
        });
        return resolved;
    } catch {
        return fallback;
    } finally {
        clearTimeout(timer);
    }
}
