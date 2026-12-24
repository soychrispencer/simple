import { logger } from '@simple/logger';
/**
 * Google Ads (anuncios en el buscador) por REST, sin dependencias.
 *
 * Autenticación: cuenta de servicio agregada como usuario del administrador (MCC) de Simple.
 * Google exige una cuenta publicitaria por anunciante: cada profesional tiene la suya bajo el
 * MCC y se vincula en SimpleAdmin.
 */
import { fetchExternal } from '../../lib/fetch-external.js';
import { createSign } from 'node:crypto';

export type GoogleAdsConfig = {
    clientEmail: string;
    privateKey: string;
    managerId: string;
    developerToken: string | null;
    apiVersion: string;
};

export type GoogleAdsAssets = { headlines: string[]; descriptions: string[]; keywords: string[] };

export class GoogleAdsError extends Error {}

export const normalizeGoogleCustomerId = (value: unknown): string | null => {
    const digits = String(value ?? '').replace(/[\s-]/g, '');
    return /^\d{10}$/.test(digits) ? digits : null;
};

export function readGoogleAdsConfig(env: NodeJS.ProcessEnv = process.env): GoogleAdsConfig | null {
    const raw = env.GOOGLE_ADS_SERVICE_ACCOUNT_JSON?.trim();
    const managerId = normalizeGoogleCustomerId(env.GOOGLE_ADS_MANAGER_ID);
    if (!raw || !managerId) return null;
    try {
        // Se acepta el JSON tal cual o en base64 (más cómodo de pegar en Coolify).
        const json = JSON.parse(raw.startsWith('{') ? raw : Buffer.from(raw, 'base64').toString('utf8')) as { client_email?: string; private_key?: string };
        if (!json.client_email || !json.private_key) return null;
        return {
            clientEmail: json.client_email,
            privateKey: json.private_key,
            managerId,
            developerToken: env.GOOGLE_ADS_DEVELOPER_TOKEN?.trim() || null,
            apiVersion: env.GOOGLE_ADS_API_VERSION?.trim() || 'v26',
        };
    } catch {
        logger.error('[google-ads] GOOGLE_ADS_SERVICE_ACCOUNT_JSON no es un JSON válido');
        return null;
    }
}

let cachedToken: { key: string; token: string; expiresAt: number } | null = null;

async function accessToken(config: GoogleAdsConfig): Promise<string> {
    if (cachedToken && cachedToken.key === config.clientEmail && cachedToken.expiresAt > Date.now() + 60_000) return cachedToken.token;
    const encode = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url');
    const now = Math.floor(Date.now() / 1000);
    const unsigned = `${encode({ alg: 'RS256', typ: 'JWT' })}.${encode({
        iss: config.clientEmail,
        scope: 'https://www.googleapis.com/auth/adwords',
        aud: 'https://oauth2.googleapis.com/token',
        iat: now,
        exp: now + 3600,
    })}`;
    const signature = createSign('RSA-SHA256').update(unsigned).sign(config.privateKey).toString('base64url');
    const response = await fetchExternal('https://oauth2.googleapis.com/token', {
        method: 'POST',
        headers: { 'content-type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: `${unsigned}.${signature}` }),
    });
    const json = await response.json().catch(() => null) as { access_token?: string; expires_in?: number; error_description?: string } | null;
    if (!response.ok || !json?.access_token) throw new GoogleAdsError(json?.error_description ?? 'Google no entregó el token de acceso.');
    cachedToken = { key: config.clientEmail, token: json.access_token, expiresAt: Date.now() + (json.expires_in ?? 3600) * 1000 };
    return json.access_token;
}

async function call<T>(config: GoogleAdsConfig, path: string, body: unknown): Promise<T> {
    const response = await fetchExternal(`https://googleads.googleapis.com/${config.apiVersion}/${path}`, {
        method: 'POST',
        headers: {
            authorization: `Bearer ${await accessToken(config)}`,
            'content-type': 'application/json',
            'login-customer-id': config.managerId,
            ...(config.developerToken ? { 'developer-token': config.developerToken } : {}),
        },
        body: JSON.stringify(body),
    }, 30_000);
    const json = await response.json().catch(() => null) as { error?: { message?: string; details?: Array<{ errors?: Array<{ message?: string }> }> } } | null;
    if (!response.ok) {
        const detail = json?.error?.details?.flatMap((item) => item.errors ?? []).map((item) => item.message).filter(Boolean).join(' · ');
        throw new GoogleAdsError(detail || json?.error?.message || `Google Ads respondió ${response.status}`);
    }
    return json as T;
}

async function search(config: GoogleAdsConfig, customerId: string, query: string): Promise<Array<Record<string, any>>> {
    const json = await call<{ results?: Array<Record<string, any>> }>(config, `customers/${customerId}/googleAds:search`, { query });
    return json.results ?? [];
}

/** Comprueba que la cuenta del profesional es accesible desde el MCC (y en qué moneda está). */
export async function readGoogleAccount(config: GoogleAdsConfig, customerId: string): Promise<{ name: string; currency: string }> {
    const [row] = await search(config, customerId, 'SELECT customer.descriptive_name, customer.currency_code FROM customer LIMIT 1');
    return { name: String(row?.customer?.descriptiveName ?? ''), currency: String(row?.customer?.currencyCode ?? '') };
}

// ── Textos y palabras clave ────────────────────────────────────────────────

const clip = (value: string, max: number) => {
    const clean = value.replace(/[!¡]+/g, '').replace(/\p{Extended_Pictographic}/gu, '').replace(/\s+/g, ' ').trim();
    if (clean.length <= max) return clean;
    const cut = clean.slice(0, max + 1);
    return cut.slice(0, cut.lastIndexOf(' ') > 0 ? cut.lastIndexOf(' ') : max).replace(/[\s,.;:·-]+$/, '');
};

const unique = (values: string[]) => {
    const seen = new Set<string>();
    return values.filter((value) => {
        const key = value.toLowerCase();
        if (!value || seen.has(key)) return false;
        seen.add(key);
        return true;
    });
};

/** Anuncio de búsqueda y palabras clave a partir de los datos reales del profesional. */
export function buildGoogleAssets(input: { name: string; activity: string | null; city: string | null; service: string | null; online: boolean; primaryText: string; offerPercent?: number | null }): GoogleAdsAssets {
    // «Psicólogo/a clínico/a» → «Psicólogo clínico»: nadie busca con barras.
    const activity = (input.activity ?? '').replace(/\/(as|os|a|o)(?![\p{L}])/giu, '').replace(/\s+/g, ' ').trim();
    const main = activity.split(' ')[0] ?? '';
    const city = input.city?.trim() ?? '';
    const headlines = unique([
        clip(activity || input.name, 30),
        clip(input.name, 30),
        clip(input.service ?? '', 30),
        main && city ? clip(`${main} en ${city}`, 30) : '',
        input.online && main ? clip(`${main} online`, 30) : '',
        input.offerPercent ? `${input.offerPercent}% de descuento online` : '',
        'Reserva tu hora en línea',
        'Elige día y horario',
        'Agenda en pocos pasos',
    ]).slice(0, 15);
    const descriptions = unique([
        clip(input.primaryText.split('\n')[0] ?? '', 90),
        clip(`Reserva con ${input.name} en línea, sin llamadas.`, 90),
        'Elige el día y la hora que te acomoden y confirma en pocos pasos.',
    ]).slice(0, 4);
    const terms = unique([activity, main, input.service ?? ''].map((term) => term.toLowerCase().trim()));
    const keywords = unique([
        ...terms.flatMap((term) => [term && city ? `${term} en ${city.toLowerCase()}` : '', term && input.online ? `${term} online` : '', term ? `reservar ${term}` : '']),
        input.name.toLowerCase(),
    ].map((keyword) => keyword.replace(/[^\p{L}\p{N} ]/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, 80))).slice(0, 20);
    return { headlines, descriptions, keywords };
}

// ── Publicar, consultar, pausar ────────────────────────────────────────────

/** Fecha y hora en la zona de la cuenta (America/Santiago). */
export const googleDateTime = (date: Date) => new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'America/Santiago', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
}).format(date);

export type GoogleLaunchInput = {
    customerId: string;
    name: string;
    totalBudgetClp: number;
    startAt: Date;
    endAt: Date;
    destinationUrl: string;
    assets: GoogleAdsAssets;
    geo: { mode?: 'local' | 'country'; city?: string | null; radiusKm?: number | null };
};

/** Todo en una sola operación atómica: o queda la campaña completa o no queda nada. */
export function buildGoogleCampaignOperations(input: GoogleLaunchInput) {
    const base = `customers/${input.customerId}`;
    const budget = `${base}/campaignBudgets/-1`;
    const campaign = `${base}/campaigns/-2`;
    const adGroup = `${base}/adGroups/-3`;
    const location = input.geo.mode === 'local' && input.geo.city
        ? { proximity: { address: { cityName: input.geo.city, countryCode: 'CL' }, radius: input.geo.radiusKm ?? 17, radiusUnits: 'KILOMETERS' } }
        : { location: { geoTargetConstant: 'geoTargetConstants/2152' } };
    return [
        // Presupuesto total con fecha de término: Google no puede gastar más de lo pagado.
        { campaignBudgetOperation: { create: { resourceName: budget, name: `${input.name} · presupuesto`, period: 'CUSTOM_PERIOD', totalAmountMicros: String(input.totalBudgetClp * 1_000_000), explicitlyShared: false, deliveryMethod: 'STANDARD' } } },
        {
            campaignOperation: {
                create: {
                    resourceName: campaign,
                    name: input.name,
                    advertisingChannelType: 'SEARCH',
                    status: 'ENABLED',
                    campaignBudget: budget,
                    startDateTime: googleDateTime(input.startAt),
                    endDateTime: googleDateTime(input.endAt),
                    targetSpend: {},
                    networkSettings: { targetGoogleSearch: true, targetSearchNetwork: false, targetContentNetwork: false },
                    geoTargetTypeSetting: { positiveGeoTargetType: 'PRESENCE' },
                    containsEuPoliticalAdvertising: 'DOES_NOT_CONTAIN_EU_POLITICAL_ADVERTISING',
                },
            },
        },
        { campaignCriterionOperation: { create: { campaign, ...location } } },
        { campaignCriterionOperation: { create: { campaign, language: { languageConstant: 'languageConstants/1003' } } } },
        { adGroupOperation: { create: { resourceName: adGroup, campaign, name: 'Anuncio', status: 'ENABLED', type: 'SEARCH_STANDARD' } } },
        ...input.assets.keywords.map((text) => ({ adGroupCriterionOperation: { create: { adGroup, status: 'ENABLED', keyword: { text, matchType: 'PHRASE' } } } })),
        {
            adGroupAdOperation: {
                create: {
                    adGroup,
                    status: 'ENABLED',
                    ad: {
                        finalUrls: [input.destinationUrl],
                        responsiveSearchAd: {
                            headlines: input.assets.headlines.map((text) => ({ text })),
                            descriptions: input.assets.descriptions.map((text) => ({ text })),
                        },
                    },
                },
            },
        },
    ];
}

export async function launchGoogleCampaign(config: GoogleAdsConfig, input: GoogleLaunchInput): Promise<{ campaignId: string }> {
    const json = await call<{ mutateOperationResponses?: Array<{ campaignResult?: { resourceName?: string } }> }>(
        config, `customers/${input.customerId}/googleAds:mutate`, { mutateOperations: buildGoogleCampaignOperations(input) },
    );
    const resource = json.mutateOperationResponses?.map((item) => item.campaignResult?.resourceName).find(Boolean);
    const campaignId = resource?.split('/').pop();
    if (!campaignId) throw new GoogleAdsError('Google no devolvió la campaña creada.');
    return { campaignId };
}

export type GoogleSnapshot = { approval: string | null; review: string | null; campaignStatus: string | null; spendClp: number; impressions: number; clicks: number };

export async function readGoogleCampaignSnapshot(config: GoogleAdsConfig, customerId: string, campaignId: string): Promise<GoogleSnapshot> {
    const id = campaignId.replace(/\D/g, '');
    const [stats] = await search(config, customerId, `SELECT campaign.status, metrics.cost_micros, metrics.impressions, metrics.clicks FROM campaign WHERE campaign.id = ${id}`);
    const [ad] = await search(config, customerId, `SELECT ad_group_ad.policy_summary.approval_status, ad_group_ad.policy_summary.review_status FROM ad_group_ad WHERE campaign.id = ${id}`);
    return {
        campaignStatus: stats?.campaign?.status ?? null,
        approval: ad?.adGroupAd?.policySummary?.approvalStatus ?? null,
        review: ad?.adGroupAd?.policySummary?.reviewStatus ?? null,
        spendClp: Math.round(Number(stats?.metrics?.costMicros ?? 0) / 1_000_000),
        impressions: Number(stats?.metrics?.impressions ?? 0),
        clicks: Number(stats?.metrics?.clicks ?? 0),
    };
}

export async function setGoogleCampaignStatus(config: GoogleAdsConfig, customerId: string, campaignId: string, status: 'ENABLED' | 'PAUSED'): Promise<void> {
    await call(config, `customers/${customerId}/campaigns:mutate`, {
        operations: [{ update: { resourceName: `customers/${customerId}/campaigns/${campaignId}`, status }, updateMask: 'status' }],
    });
}
