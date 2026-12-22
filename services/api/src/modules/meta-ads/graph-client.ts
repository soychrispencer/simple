/**
 * Cliente mínimo de la Marketing API de Meta para la cuenta publicitaria de Simple.
 * Las claves viven solo en variables de entorno de simple-api (las configura el dueño en Coolify).
 */

const GRAPH_VERSION = process.env.META_ADS_API_VERSION?.trim() || 'v27.0';

export type MetaAdsConfig = {
    accessToken: string;
    adAccountId: string;
    pageId: string;
    instagramUserId: string | null;
};

export function readMetaAdsConfig(env: NodeJS.ProcessEnv = process.env): MetaAdsConfig | null {
    const accessToken = env.META_ADS_ACCESS_TOKEN?.trim();
    const adAccountId = env.META_ADS_ACCOUNT_ID?.trim().replace(/^act_/, '');
    const pageId = env.META_ADS_PAGE_ID?.trim();
    if (!accessToken || !adAccountId || !pageId) return null;
    return { accessToken, adAccountId, pageId, instagramUserId: env.META_ADS_INSTAGRAM_USER_ID?.trim() || null };
}

export class MetaGraphError extends Error {
    constructor(message: string, readonly code: number | null, readonly userMessage: string | null) {
        super(message);
    }
}

type FetchLike = typeof fetch;

async function graph<T>(
    config: MetaAdsConfig,
    method: 'GET' | 'POST',
    path: string,
    params: Record<string, unknown> = {},
    fetchImpl: FetchLike = fetch,
): Promise<T> {
    const body = new URLSearchParams();
    for (const [key, value] of Object.entries(params)) {
        if (value === undefined || value === null) continue;
        body.set(key, typeof value === 'object' ? JSON.stringify(value) : String(value));
    }
    body.set('access_token', config.accessToken);
    const url = `https://graph.facebook.com/${GRAPH_VERSION}/${path}`;
    const response = method === 'GET'
        ? await fetchImpl(`${url}?${body.toString()}`, { signal: AbortSignal.timeout(20_000) })
        : await fetchImpl(url, { method: 'POST', body, signal: AbortSignal.timeout(30_000) });
    const json = await response.json().catch(() => ({})) as { error?: { message?: string; code?: number; error_user_msg?: string } } & T;
    if (!response.ok || json.error) {
        const error = json.error ?? {};
        throw new MetaGraphError(error.message ?? `Meta respondió ${response.status}`, error.code ?? null, error.error_user_msg ?? null);
    }
    return json;
}

export type MetaCampaignSpec = {
    name: string;
    dailyBudgetClp: number;
    startAt: Date;
    endAt: Date;
    destinationUrl: string;
    headline: string;
    primaryText: string;
    imageUrl: string | null;
    sourceInstagramMediaId?: string | null;
    callToAction: string;
    geo: MetaAudience;
};

/** Dónde y a qué edades se muestra el anuncio. */
export type MetaAudience = {
    mode?: 'local' | 'country';
    city?: string | null;
    radiusKm?: number | null;
    ageMin?: number | null;
    ageMax?: number | null;
    /** Intereses según el rubro del profesional (ver rubro-interests.ts). */
    interests?: Array<{ id: string; name: string }> | null;
};

/** Descarga la imagen y la convierte a JPG (máx. 1080 px). Si algo falla, Meta la intenta leer por URL. */
async function imageAsJpegBase64(url: string, fetchImpl: FetchLike): Promise<string | null> {
    try {
        const response = await fetchImpl(url, { signal: AbortSignal.timeout(20_000) });
        if (!response.ok) return null;
        const input = Buffer.from(await response.arrayBuffer());
        const sharp = (await import('sharp')).default;
        const output = await sharp(input, { failOn: 'none' }).rotate()
            .resize(1080, 1080, { fit: 'inside', withoutEnlargement: true })
            .flatten({ background: '#ffffff' })
            .jpeg({ quality: 88 })
            .toBuffer();
        return output.toString('base64');
    } catch {
        return null;
    }
}

export type MetaLaunchResult = { campaignId: string; adSetId: string; creativeId: string; adId: string };

function normalizePlace(value: string): string {
    return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();
}

/**
 * Busca la comuna o ciudad en Meta (Chile). Devuelve null si Meta no la reconoce.
 * Las comunas de Santiago (Providencia, Las Condes, Ñuñoa…) vienen como "subcity", no como "city":
 * si solo se aceptaran ciudades, esos anuncios se mostrarían en todo el país.
 */
export async function resolveMetaCityKey(config: MetaAdsConfig, city: string, fetchImpl: FetchLike = fetch): Promise<string | null> {
    const result = await graph<{ data?: Array<{ key: string; name?: string; type: string; country_code?: string }> }>(config, 'GET', 'search', {
        type: 'adgeolocation',
        location_types: ['city'],
        country_code: 'CL',
        q: city,
        limit: 10,
    }, fetchImpl);
    const wanted = normalizePlace(city);
    const candidates = (result.data ?? []).filter((item) => (item.type === 'city' || item.type === 'subcity') && (item.country_code ?? 'CL') === 'CL');
    const exact = candidates.filter((item) => item.name && normalizePlace(item.name) === wanted);
    const pool = exact.length > 0 ? exact : candidates;
    return (pool.find((item) => item.type === 'city') ?? pool[0])?.key ?? null;
}

/** Solo Facebook e Instagram: Audience Network y Messenger traen clics accidentales que no reservan. */
const PUBLISHER_PLATFORMS = ['facebook', 'instagram'];

export function targetingFor(geo: MetaCampaignSpec['geo'], cityKey: string | null) {
    const ageMin = Math.min(Math.max(Math.round(geo.ageMin ?? 18), 18), 65);
    const ageMax = Math.min(Math.max(Math.round(geo.ageMax ?? 65), ageMin), 65);
    const customAges = ageMin !== 18 || ageMax !== 65;
    const interests = (geo.interests ?? []).filter((item) => item.id).map((item) => ({ id: item.id, name: item.name }));
    return {
        geo_locations: cityKey
            ? { cities: [{ key: cityKey, radius: Math.min(Math.max(geo.radiusKm ?? 10, 17), 80), distance_unit: 'kilometer' }] }
            : { countries: ['CL'] },
        age_min: ageMin,
        age_max: ageMax,
        publisher_platforms: PUBLISHER_PLATFORMS,
        ...(interests.length > 0 ? { flexible_spec: [{ interests }] } : {}),
        // Con edades a medida o intereses, Meta respeta el público; si no, amplía cuando ve buenos resultados.
        targeting_automation: { advantage_audience: customAges || interests.length > 0 ? 0 : 1 },
    };
}

/** Público mínimo para que un anuncio con intereses se entregue bien con presupuestos chicos. */
export const MIN_INTEREST_AUDIENCE = 30_000;

/**
 * Si los intereses dejan el público demasiado chico (o Meta no puede estimarlo), se quitan:
 * es mejor mostrar el anuncio en la comuna que no mostrarlo.
 */
export async function withEnoughAudience(config: MetaAdsConfig, geo: MetaAudience, cityKey: string | null, fetchImpl: FetchLike = fetch): Promise<MetaAudience> {
    if (!geo.interests?.length) return geo;
    try {
        const result = await graph<{ data?: { users_lower_bound?: number } }>(config, 'GET', `act_${config.adAccountId}/reachestimate`, {
            targeting_spec: targetingFor(geo, cityKey),
        }, fetchImpl);
        if (Number(result.data?.users_lower_bound ?? 0) >= MIN_INTEREST_AUDIENCE) return geo;
    } catch {
        // sin estimación: se usa el público sin intereses
    }
    return { ...geo, interests: null };
}

/**
 * Crea campaña → conjunto → creatividad → anuncio, todo en pausa, y luego activa la campaña.
 * Si algo falla a medio camino, lo ya creado queda en pausa (no gasta) y se informa el error.
 */
/** Extrae el shortcode de un enlace instagram.com/reel/XYZ o instagram.com/p/XYZ. */
export function extractInstagramShortcode(url: string | null | undefined): string | null {
    if (!url) return null;
    const match = url.trim().match(/instagram\.com\/(?:reel|p)\/([A-Za-z0-9_-]+)/i);
    return match?.[1] ?? null;
}

/**
 * Busca el media_id numérico de una publicación/Reel dentro de la cuenta de Instagram
 * vinculada a Meta Business para poder promocionarla con `source_instagram_media_id`.
 */
export async function resolveInstagramMediaIdByUrl(
    config: MetaAdsConfig,
    reelUrl: string,
    fetchImpl: FetchLike = fetch,
): Promise<string | null> {
    const shortcode = extractInstagramShortcode(reelUrl);
    if (!shortcode || !config.instagramUserId) return null;
    try {
        const res = await graph<{ data?: Array<{ id?: string; permalink?: string }> }>(
            config,
            'GET',
            `${config.instagramUserId}/media`,
            { fields: 'id,permalink', limit: 50 },
            fetchImpl,
        );
        const found = (res.data ?? []).find((item) => item.permalink && item.permalink.includes(shortcode));
        return found?.id ?? null;
    } catch {
        return null;
    }
}

export async function launchMetaCampaign(config: MetaAdsConfig, spec: MetaCampaignSpec, fetchImpl: FetchLike = fetch): Promise<MetaLaunchResult> {
    const account = `act_${config.adAccountId}`;
    // Presencial: alrededor de su comuna. Online o comuna desconocida: todo Chile.
    const cityKey = spec.geo.mode === 'local' && spec.geo.city
        ? await resolveMetaCityKey(config, spec.geo.city, fetchImpl).catch(() => null)
        : null;
    // Elegiste una comuna y Meta no la reconoce: no se publica en todo Chile con tu dinero.
    if (spec.geo.mode === 'local' && spec.geo.city && !cityKey) {
        throw new MetaGraphError(`Meta no reconoce la comuna "${spec.geo.city}"`, null, 'No pudimos ubicar tu comuna en Meta. Elige otra cercana o anuncia en todo Chile.');
    }
    const audience = await withEnoughAudience(config, spec.geo, cityKey, fetchImpl);
    const campaign = await graph<{ id: string }>(config, 'POST', `${account}/campaigns`, {
        name: spec.name,
        objective: 'OUTCOME_TRAFFIC',
        status: 'PAUSED',
        special_ad_categories: [],
        is_adset_budget_sharing_enabled: false,
    }, fetchImpl);

    const adSet = await graph<{ id: string }>(config, 'POST', `${account}/adsets`, {
        name: spec.name,
        campaign_id: campaign.id,
        daily_budget: spec.dailyBudgetClp, // CLP no tiene decimales: Meta lo recibe en pesos.
        billing_event: 'IMPRESSIONS',
        optimization_goal: 'LANDING_PAGE_VIEWS', // personas que sí cargan tu página, no clics accidentales
        bid_strategy: 'LOWEST_COST_WITHOUT_CAP',
        start_time: spec.startAt.toISOString(),
        end_time: spec.endAt.toISOString(),
        targeting: targetingFor(audience, cityKey),
        status: 'PAUSED',
    }, fetchImpl);

    let imageHash: string | null = null;
    if (!spec.sourceInstagramMediaId && spec.imageUrl) {
        // Se envía como JPG: las imágenes de Simple se guardan en WebP y Meta prefiere JPG/PNG.
        const bytes = await imageAsJpegBase64(spec.imageUrl, fetchImpl);
        const image = await graph<{ images?: Record<string, { hash: string }> }>(config, 'POST', `${account}/adimages`, bytes ? { bytes } : { url: spec.imageUrl }, fetchImpl);
        imageHash = Object.values(image.images ?? {})[0]?.hash ?? null;
    }

    const creativePayload = spec.sourceInstagramMediaId
        ? {
            name: spec.name,
            source_instagram_media_id: spec.sourceInstagramMediaId,
            ...(config.instagramUserId ? { instagram_user_id: config.instagramUserId } : {}),
        }
        : {
            name: spec.name,
            object_story_spec: {
                page_id: config.pageId,
                ...(config.instagramUserId ? { instagram_user_id: config.instagramUserId } : {}),
                link_data: {
                    link: spec.destinationUrl,
                    message: spec.primaryText,
                    name: spec.headline,
                    ...(imageHash ? { image_hash: imageHash } : {}),
                    call_to_action: { type: spec.callToAction, value: { link: spec.destinationUrl } },
                },
            },
        };

    const creative = await graph<{ id: string }>(config, 'POST', `${account}/adcreatives`, creativePayload, fetchImpl);

    const ad = await graph<{ id: string }>(config, 'POST', `${account}/ads`, {
        name: spec.name,
        adset_id: adSet.id,
        creative: { creative_id: creative.id },
        status: 'ACTIVE',
    }, fetchImpl);

    await graph(config, 'POST', adSet.id, { status: 'ACTIVE' }, fetchImpl);
    await graph(config, 'POST', campaign.id, { status: 'ACTIVE' }, fetchImpl);

    return { campaignId: campaign.id, adSetId: adSet.id, creativeId: creative.id, adId: ad.id };
}

export async function setMetaCampaignStatus(config: MetaAdsConfig, campaignId: string, status: 'ACTIVE' | 'PAUSED', fetchImpl: FetchLike = fetch): Promise<void> {
    await graph(config, 'POST', campaignId, { status }, fetchImpl);
}

export type MetaAdSnapshot = {
    effectiveStatus: string | null;
    spendClp: number;
    impressions: number;
    clicks: number;
};

/** Estado de revisión del anuncio y métricas acumuladas de la campaña. */
export async function readMetaCampaignSnapshot(config: MetaAdsConfig, ids: { campaignId: string; adId: string }, fetchImpl: FetchLike = fetch): Promise<MetaAdSnapshot> {
    const [ad, insights] = await Promise.all([
        graph<{ effective_status?: string }>(config, 'GET', ids.adId, { fields: 'effective_status' }, fetchImpl),
        graph<{ data?: Array<{ spend?: string; impressions?: string; inline_link_clicks?: string }> }>(config, 'GET', `${ids.campaignId}/insights`, {
            fields: 'spend,impressions,inline_link_clicks',
            date_preset: 'maximum',
        }, fetchImpl),
    ]);
    const row = insights.data?.[0];
    return {
        effectiveStatus: ad.effective_status ?? null,
        spendClp: Math.round(Number(row?.spend ?? 0)),
        impressions: Number(row?.impressions ?? 0),
        clicks: Number(row?.inline_link_clicks ?? 0),
    };
}

export type MetaDeliveryEstimate = {
    audienceMin: number | null;
    audienceMax: number | null;
    dailyReach: number | null;
    dailyClicks: number | null;
};

type CurvePoint = { spend?: number; reach?: number; actions?: number };

/** Interpola un punto de la curva de Meta para el presupuesto diario elegido. */
export function interpolateDeliveryCurve(curve: CurvePoint[], dailyBudget: number): { reach: number | null; actions: number | null } {
    const points = curve
        .filter((point) => Number.isFinite(point.spend))
        .sort((a, b) => Number(a.spend) - Number(b.spend));
    if (points.length === 0) return { reach: null, actions: null };
    let lower = points[0]!;
    let upper = points[points.length - 1]!;
    for (const point of points) {
        if (Number(point.spend) <= dailyBudget) lower = point;
        if (Number(point.spend) >= dailyBudget) { upper = point; break; }
    }
    const span = Number(upper.spend) - Number(lower.spend);
    const t = span > 0 ? Math.min(Math.max((dailyBudget - Number(lower.spend)) / span, 0), 1) : 0;
    const mix = (a?: number, b?: number) => (Number.isFinite(a) && Number.isFinite(b) ? Math.round(Number(a) + (Number(b) - Number(a)) * t) : null);
    return { reach: mix(lower.reach, upper.reach), actions: mix(lower.actions, upper.actions) };
}

/** Tamaño del público y alcance diario estimado según Meta (antes de pagar). */
export async function estimateMetaDelivery(config: MetaAdsConfig, geo: MetaAudience, dailyBudgetClp: number, fetchImpl: FetchLike = fetch): Promise<MetaDeliveryEstimate> {
    const cityKey = geo.mode === 'local' && geo.city
        ? await resolveMetaCityKey(config, geo.city, fetchImpl).catch(() => null)
        : null;
    const audience = await withEnoughAudience(config, geo, cityKey, fetchImpl);
    const result = await graph<{ data?: Array<{ estimate_mau_lower_bound?: number; estimate_mau_upper_bound?: number; daily_outcomes_curve?: CurvePoint[] }> }>(
        config,
        'GET',
        `act_${config.adAccountId}/delivery_estimate`,
        { optimization_goal: 'LANDING_PAGE_VIEWS', targeting_spec: targetingFor(audience, cityKey) },
        fetchImpl,
    );
    const row = result.data?.[0];
    const point = interpolateDeliveryCurve(row?.daily_outcomes_curve ?? [], dailyBudgetClp);
    return {
        audienceMin: row?.estimate_mau_lower_bound ?? null,
        audienceMax: row?.estimate_mau_upper_bound ?? null,
        dailyReach: point.reach,
        dailyClicks: point.actions,
    };
}
