import { logger } from '@simple/logger';
import { parseLimit } from '../../lib/query-params.js';
import { reuseRecent } from '../../lib/reuse-recent.js';
import { fetchExternal } from '../../lib/fetch-external.js';
import { rateLimit } from '../../lib/rate-limit.js';
import { Hono, type Context } from 'hono';
import { itemViewSchema, recordItemView, withListingCounts, type ListingCounts } from '../platform/item-views.js';
import { listPublicListingsFromSource } from './listing-search.js';

export interface PublicRouterDeps {
    /** Quién mira, si inició sesión. */
    authUser: (c: Context) => Promise<{ id: string } | null>;
    parseVertical: (v: string | undefined) => any;
    asString: (v: any) => string;
    asObject: (v: any) => Record<string, unknown>;
    parseNumberFromString: (v: any) => number | null;
    parseBoostSection: (section: string, vertical: any) => any;
    listingsById: Map<string, any>;
    isPublicListingVisible: (listing: any) => boolean;
    matchesListingSlug: (listing: any, slug: string) => boolean;
    listingToPublicResponse: (listing: any) => any;
    usersById: Map<string, any>;
    getPublishedPublicProfileBySlug: (vertical: any, slug: string) => any;
    userCanUsePublicProfile: (user: any, vertical: any, accountId?: string | null) => boolean;
    getListingBySlug: (slugLike: string) => Promise<any | null>;
    fetchActivePublicListingRowsForMarketplace: (input: {
        vertical: string;
        section?: string | null;
        fetchLimit: number;
        searchQuery?: import('./listing-search.js').PublicListingSearchQuery;
    }) => Promise<unknown[]>;
    mapListingRowToRecord: (row: unknown) => any;
    buildPublicProfileResponse: (user: any, vertical: any, profile: any) => Promise<any>;
    searchPublicOperatorCatalog?: (input: {
        vertical: 'autos' | 'propiedades';
        q?: string;
        category?: string;
        region?: string;
        commune?: string;
        limit?: number;
    }) => Promise<{
        services: unknown[];
        packs: unknown[];
        promotions: unknown[];
    }>;
    searchPublicOperatorProducts?: (input: {
        vertical: 'autos' | 'propiedades';
        q?: string;
        category?: string;
        region?: string;
        commune?: string;
        limit?: number;
    }) => Promise<unknown[]>;
    getPublicOperatorServiceById?: (input: {
        vertical: 'autos' | 'propiedades';
        id: string;
    }) => Promise<unknown | null>;
    getPublicOperatorProductById?: (input: {
        vertical: 'autos' | 'propiedades';
        id: string;
    }) => Promise<unknown | null>;
    geocodeLocationRequestSchema: any;
    normalizeListingLocation: (location: any) => any;
    geocodeLocationRemotely: (location: any) => Promise<any>;
    propertyValuationRequestSchema: any;
    vehicleValuationRequestSchema: any;
    refreshValuationFeeds: () => Promise<any>;
    estimatePropertyValuation: (req: any) => any;
    refreshVehicleValuationFeeds: () => Promise<any>;
    estimateVehicleValuation: (req: any) => any;
}

/** Último recurso si mindicador.cl no responde y aún no hubo una consulta buena. */
const UF_FALLBACK = 39643;

type UfValue = { valor: number; fecha: string };
let lastKnownUf: UfValue | null = null;

// La UF cambia una vez al día: no hace falta preguntarla en cada visita.
const getLatestUf = reuseRecent(async (): Promise<UfValue> => {
    const response = await fetchExternal('https://mindicador.cl/api/uf', {}, 8_000);
    if (!response.ok) throw new Error('mindicador.cl no respondió la UF');
    const data = await response.json() as { serie?: UfValue[] };
    const latest = data.serie?.[0];
    if (!latest) throw new Error('mindicador.cl no entregó ningún valor de la UF');
    return latest;
}, 60 * 60_000);

export function createPublicRouter(deps: PublicRouterDeps) {
    const {
        authUser,
        parseVertical,
        asString,
        asObject,
        parseNumberFromString,
        parseBoostSection,
        listingsById,
        isPublicListingVisible,
        listingToPublicResponse,
        usersById,
        getPublishedPublicProfileBySlug,
        userCanUsePublicProfile,
        getListingBySlug,
        fetchActivePublicListingRowsForMarketplace,
        mapListingRowToRecord,
        buildPublicProfileResponse,
        searchPublicOperatorCatalog,
        searchPublicOperatorProducts,
        getPublicOperatorServiceById,
        getPublicOperatorProductById,
        geocodeLocationRequestSchema,
        normalizeListingLocation,
        geocodeLocationRemotely,
        propertyValuationRequestSchema,
        vehicleValuationRequestSchema,
        refreshValuationFeeds,
        estimatePropertyValuation,
        refreshVehicleValuationFeeds,
        estimateVehicleValuation,
    } = deps;

    const app = new Hono();

    app.get('/listings', async (c) => {
        const vertical = parseVertical(c.req.query('vertical'));
        const sectionRaw = c.req.query('section');
        const limit = parseLimit(c.req.query('limit'), 60, 120);
        const normalizedSection = sectionRaw ? parseBoostSection(sectionRaw, vertical) : null;

        const searchQuery = {
            q: c.req.query('q'),
            region: c.req.query('region'),
            commune: c.req.query('commune'),
            priceFrom: c.req.query('price_from'),
            priceTo: c.req.query('price_to'),
            brand: c.req.query('brand'),
            model: c.req.query('model'),
            yearFrom: c.req.query('year_from'),
            yearTo: c.req.query('year_to'),
            fuel: c.req.query('fuel'),
            propertyType: c.req.query('property_type'),
            bedrooms: c.req.query('bedrooms'),
            bathrooms: c.req.query('bathrooms'),
            parking: c.req.query('parking'),
            minArea: c.req.query('min_area'),
            salesStage: c.req.query('sales_stage'),
            deliveryStatus: c.req.query('delivery_status'),
        };

        const items = await listPublicListingsFromSource({
            vertical,
            section: normalizedSection,
            limit,
            searchQuery,
            deps: {
                asString,
                asObject,
                parseNumberFromString,
                isPublicListingVisible,
                listingToPublicResponse,
                fetchActiveRowsFromDb: () =>
                    fetchActivePublicListingRowsForMarketplace({
                        vertical,
                        section: normalizedSection,
                        fetchLimit: Math.min(500, Math.max(limit * 4, limit)),
                        searchQuery,
                    }),
                mapRowToListing: mapListingRowToRecord,
                listingsById,
            },
        });

        return c.json({ ok: true, items: await withListingCounts(items as ListingCounts[]) });
    });

    // Visita a un aviso o a un producto. No pide sesión: mira cualquiera.
    app.post('/item-view', rateLimit({ name: 'item-view', limit: 60, windowMs: 60_000 }), async (c) => {
        const parsed = itemViewSchema.safeParse(await c.req.json().catch(() => null));
        if (!parsed.success) return c.json({ ok: false }, 400);
        const viewer = await authUser(c).catch(() => null);
        await recordItemView(parsed.data, viewer?.id ?? null);
        return c.json({ ok: true });
    });

    app.get('/listings/:slug', async (c) => {
        const vertical = parseVertical(c.req.query('vertical'));
        const slug = c.req.param('slug') ?? '';
        const listing = await getListingBySlug(slug);

        if (!listing || listing.vertical !== vertical || !isPublicListingVisible(listing)) {
            return c.json({ ok: false, error: 'Publicación no encontrada' }, 404);
        }
        const [item] = await withListingCounts([listingToPublicResponse(listing)]);
        return c.json({ ok: true, item });
    });

    app.get('/profiles/:slug', async (c) => {
        const vertical = parseVertical(c.req.query('vertical'));
        const slug = c.req.param('slug') ?? '';
        const profile = getPublishedPublicProfileBySlug(vertical, slug);
        if (!profile) return c.json({ ok: false, error: 'Perfil no encontrado' }, 404);

        const user = usersById.get(profile.userId) ?? null;
        if (!user || !userCanUsePublicProfile(user, vertical, profile.accountId ?? null)) {
            return c.json({ ok: false, error: 'Perfil no encontrado' }, 404);
        }

        const payload = await buildPublicProfileResponse(user, vertical, profile);
        return c.json({ ok: true, ...payload });
    });

    app.get('/services', async (c) => {
        const vertical = parseVertical(c.req.query('vertical'));
        if (vertical !== 'autos' && vertical !== 'propiedades') {
            return c.json({ ok: false, error: 'Vertical inválida' }, 400);
        }
        if (!searchPublicOperatorCatalog) {
            return c.json({ ok: true, services: [], packs: [], promotions: [], items: [] });
        }
        const catalog = await searchPublicOperatorCatalog({
            vertical,
            q: asString(c.req.query('q')) || undefined,
            category: asString(c.req.query('category')) || undefined,
            region: asString(c.req.query('region')) || undefined,
            commune: asString(c.req.query('commune')) || undefined,
            limit: parseNumberFromString(c.req.query('limit')) ?? 48,
        });
        return c.json({
            ok: true,
            services: catalog.services,
            packs: catalog.packs,
            promotions: catalog.promotions,
            items: catalog.services,
        });
    });

    app.get('/services/:id', async (c) => {
        const vertical = parseVertical(c.req.query('vertical'));
        if (vertical !== 'autos' && vertical !== 'propiedades') {
            return c.json({ ok: false, error: 'Vertical inválida' }, 400);
        }
        const id = c.req.param('id') ?? '';
        if (!id || !getPublicOperatorServiceById) {
            return c.json({ ok: false, error: 'Servicio no encontrado' }, 404);
        }
        const item = await getPublicOperatorServiceById({ vertical, id });
        if (!item) return c.json({ ok: false, error: 'Servicio no encontrado' }, 404);
        return c.json({ ok: true, item });
    });

    app.get('/products', async (c) => {
        const vertical = parseVertical(c.req.query('vertical'));
        if (vertical !== 'autos' && vertical !== 'propiedades') {
            return c.json({ ok: false, error: 'Vertical inválida' }, 400);
        }
        if (!searchPublicOperatorProducts) {
            return c.json({ ok: true, products: [], items: [] });
        }
        const products = await searchPublicOperatorProducts({
            vertical,
            q: asString(c.req.query('q')) || undefined,
            category: asString(c.req.query('category')) || undefined,
            region: asString(c.req.query('region')) || undefined,
            commune: asString(c.req.query('commune')) || undefined,
            limit: parseNumberFromString(c.req.query('limit')) ?? 48,
        });
        return c.json({ ok: true, products, items: products });
    });

    app.get('/products/:id', async (c) => {
        const vertical = parseVertical(c.req.query('vertical'));
        if (vertical !== 'autos' && vertical !== 'propiedades') {
            return c.json({ ok: false, error: 'Vertical inválida' }, 400);
        }
        const id = c.req.param('id') ?? '';
        if (!id || !getPublicOperatorProductById) {
            return c.json({ ok: false, error: 'Producto no encontrado' }, 404);
        }
        const item = await getPublicOperatorProductById({ vertical, id });
        if (!item) return c.json({ ok: false, error: 'Producto no encontrado' }, 404);
        return c.json({ ok: true, item });
    });

    // Cada consulta puede costar dinero en Google Maps: se limita por visitante.
    app.post('/locations/geocode', rateLimit({ name: 'public-geocode', limit: 20, windowMs: 60_000 }), async (c) => {
        const payload = await c.req.json().catch(() => null);
        const parsed = geocodeLocationRequestSchema.safeParse(payload);
        if (!parsed.success) return c.json({ ok: false, provider: 'none', error: 'Payload inválido' }, 400);

        const normalized = normalizeListingLocation(parsed.data.location);
        if (!normalized) return c.json({ ok: false, provider: 'none', error: 'No pudimos procesar la ubicación.' }, 400);
        const location = await geocodeLocationRemotely(normalized);
        if (!location) {
            return c.json({
                ok: true,
                provider: normalized.geoPoint.provider ?? 'none',
                location: normalized,
                error: 'No pudimos confirmar automáticamente el punto exacto. Revisa la dirección en Google Maps antes de guardar.',
            });
        }

        return c.json({
            ok: true,
            provider: location.geoPoint.provider ?? 'none',
            location,
        });
    });

    app.post('/valuations/properties/estimate', async (c) => {
        try {
            await refreshValuationFeeds();
        } catch {
            // best-effort refresh; no bloquear la estimación
        }

        const payload = await c.req.json().catch(() => null);
        const parsed = propertyValuationRequestSchema.safeParse(payload);
        if (!parsed.success) return c.json({ ok: false, error: 'Payload inválido' }, 400);

        const estimate = estimatePropertyValuation(parsed.data);
        if (!estimate) {
            return c.json({ ok: true, estimate: null, message: 'Todavía no hay suficientes propiedades parecidas publicadas en tu zona para estimar un precio.' });
        }
        return c.json({ ok: true, estimate });
    });

    app.post('/valuations/vehicles/estimate', async (c) => {
        try {
            await refreshVehicleValuationFeeds();
        } catch {
            // best-effort refresh; no bloquear la estimación
        }

        const payload = await c.req.json().catch(() => null);
        const parsed = vehicleValuationRequestSchema.safeParse(payload);
        if (!parsed.success) return c.json({ ok: false, error: 'Payload inválido' }, 400);

        const estimate = estimateVehicleValuation(parsed.data);
        if (!estimate) {
            return c.json({ ok: true, estimate: null, message: 'Todavía no hay suficientes vehículos parecidos publicados en tu región para estimar un precio.' });
        }
        return c.json({ ok: true, estimate });
    });

    // Get current UF value from Mindicador API
    app.get('/uf-value', async (c) => {
        try {
            const latestUF = await getLatestUf();
            lastKnownUf = latestUF;
            return c.json({
                ok: true,
                ufValue: latestUF.valor,
                date: latestUF.fecha,
                source: 'mindicador.cl',
                fallback: UF_FALLBACK,
            });
        } catch (error) {
            logger.error('Error fetching UF:', error);
            // Return fallback value if API fails
            return c.json({
                ok: true,
                ufValue: lastKnownUf?.valor ?? UF_FALLBACK,
                date: lastKnownUf?.fecha ?? new Date().toISOString(),
                source: 'fallback',
                fallback: true,
                error: 'Using fallback value'
            });
        }
    });

    return app;
}
