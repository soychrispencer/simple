import { INSIGHT_PERIODS } from '@simple/utils';
import { tiendaInsights } from './insights.js';
import { logger } from '@simple/logger';
import { parseLimit, parsePosition } from '../../lib/query-params.js';
import { Hono, type Context } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { z } from 'zod';
import { canManageAccountRole } from '../accounts/permissions.js';
import { optimizeImageForStorage } from '../media/image-optimize.js';
import { getStorageProvider } from '../../storage-providers/index.js';
import {
    exportTiendaCustomersCsv,
    exportTiendaPaymentsCsv,
    getTiendaFinance,
    listTiendaCustomerOrders,
    listTiendaCustomers,
    TIENDA_CUSTOMER_SORTS,
    TIENDA_FINANCE_PERIODS,
} from './seller-people-money.js';
import {
    answerSellerQuestion,
    askProductQuestion,
    boostSellerProduct,
    confirmBuyerOrderDelivery,
    confirmTiendaSubscriptionOrder,
    createAntiFraudReport,
    createOrderVerifiedReview,
    createSellerCollection,
    createSellerCoupon,
    createSellerProduct,
    createTiendaOrder,
    createTiendaSubscriptionCheckout,
    deleteSellerCollection,
    deleteSellerCoupon,
    ensureDefaultTiendaStore,
    generateSellerProductAiDraft,
    getBuyerOrderDetail,
    getPublicTiendaProductBySlug,
    getPublicTiendaStoreBySlug,
    getSellerAnalytics,
    getSellerBoostQuota,
    getSellerProductForEdit,
    getSellerStoreWorkspace,
    getTiendasHomeSnapshot,
    handleTiendaMercadoPagoWebhook,
    handleTiendaSubscriptionWebhook,
    importSellerProductsCsv,
    listAdminTiendasOverview,
    listBuyerFavorites,
    listBuyerOrders,
    listPublicCategories,
    listPublicFeaturedStores,
    listSellerCollections,
    listSellerCoupons,
    listSellerOrders,
    listSellerProducts,
    listSellerQuestions,
    listSellerReviews,
    listTiendaOrderMessages,
    listTiendaUserNotifications,
    moderateAdminTiendaStore,
    quoteTiendaCheckout,
    replySellerReview,
    resolveAdminTiendaReport,
    resolveEffectiveTiendaPlan,
    searchPublicTiendaProducts,
    sendTiendaOrderMessage,
    submitOrderTransferProof,
    suggestPublicTiendas,
    toggleFavoriteProduct,
    updateSellerOrderBillingDocument,
    updateSellerOrderStatus,
    updateSellerProduct,
    updateSellerStoreProfile,
    quickUpdateSellerProduct,
} from './service.js';
import { TIENDA_PLAN_CATALOG, TiendaDomainError } from './utils.js';

export type TiendasRouterDeps = {
    authUser: (c: Context) => Promise<{ id: string; email?: string; name?: string; role?: string } | null>;
    requireVerifiedSession: (c: Context, next: () => Promise<void>) => Promise<Response | void>;
    getAccountMembershipFromDb: (
        userId: string,
        accountId?: string,
    ) => Promise<{ accountId: string; role: string } | null>;
};

export type AdminTiendasRouterDeps = {
    authUser: (c: Context) => Promise<{ id: string; role?: string } | null>;
    isAdminRole: (role: any) => boolean;
};

function csvResponse(file: { filename: string; csv: string }) {
    return new Response(file.csv, {
        headers: {
            'Content-Type': 'text/csv; charset=utf-8',
            'Content-Disposition': `attachment; filename="${file.filename}"`,
            'Cache-Control': 'no-store',
        },
    });
}

function handleTiendasError(c: Context, error: unknown) {
    if (error instanceof TiendaDomainError) {
        return c.json({ ok: false, code: error.code, error: error.message }, error.status as 400);
    }
    logger.error('[simpletiendas]', error);
    return c.json({ ok: false, error: 'Ocurrió un error inesperado en SimpleTiendas.' }, 500);
}

const cartItemSchema = z.object({
    productId: z.string().uuid(),
    variantId: z.string().uuid().nullable().optional(),
    quantity: z.number().int().min(1).max(99),
});

const productWriteSchema = z.object({
    title: z.string().trim().min(3).max(200),
    description: z.string().trim().max(10_000).optional(),
    categoryId: z.string().uuid().nullable().optional(),
    collectionId: z.string().uuid().nullable().optional(),
    condition: z.enum(['new', 'used', 'refurbished']).optional(),
    status: z.enum(['draft', 'active', 'paused', 'archived']).optional(),
    priceClp: z.number().int().min(0).max(100_000_000),
    compareAtPriceClp: z.number().int().min(0).max(100_000_000).nullable().optional(),
    stock: z.number().int().min(0).max(100_000),
    sku: z.string().trim().max(80).nullable().optional(),
    images: z.array(z.string().trim().min(1).max(500)).max(20).optional(),
    videoUrl: z.string().trim().max(500).nullable().optional(),
    attributes: z.record(z.string(), z.string()).optional(),
    variants: z
        .array(
            z.object({
                id: z.string().uuid().optional(),
                title: z.string().trim().min(1).max(140),
                options: z.record(z.string(), z.string()).optional(),
                sku: z.string().trim().max(80).nullable().optional(),
                priceClp: z.number().int().min(0).max(100_000_000).nullable().optional(),
                stock: z.number().int().min(0).max(100_000),
                imageUrl: z.string().trim().max(500).nullable().optional(),
                isActive: z.boolean().optional(),
            }),
        )
        .max(50)
        .optional(),
});

// ─────────────────────────────────────────────────────────────────────────────
// Public Marketplace Router (/api/public/tiendas)
// ─────────────────────────────────────────────────────────────────────────────

export function createPublicTiendasRouter() {
    const app = new Hono();

    app.get('/home', async (c) => {
        try {
            const snapshot = await getTiendasHomeSnapshot();
            return c.json({ ok: true, ...snapshot });
        } catch (error) {
            return handleTiendasError(c, error);
        }
    });

    app.get('/categories', async (c) => {
        try {
            const categories = await listPublicCategories();
            return c.json({ ok: true, categories });
        } catch (error) {
            return handleTiendasError(c, error);
        }
    });

    app.get('/plans', (c) => {
        return c.json({
            ok: true,
            plans: Object.values(TIENDA_PLAN_CATALOG),
        });
    });

    app.get('/suggest', async (c) => {
        try {
            const suggestions = await suggestPublicTiendas(c.req.query('q') || '');
            return c.json({ ok: true, ...suggestions });
        } catch (error) {
            return handleTiendasError(c, error);
        }
    });

    app.get('/products', async (c) => {
        try {
            const minPriceRaw = c.req.query('minPrice');
            const maxPriceRaw = c.req.query('maxPrice');
            const sortRaw = c.req.query('sort');
            const sort =
                sortRaw === 'price_asc' || sortRaw === 'price_desc' || sortRaw === 'popular' || sortRaw === 'discount'
                    ? sortRaw
                    : 'newest';

            const result = await searchPublicTiendaProducts({
                q: c.req.query('q'),
                categorySlug: c.req.query('category'),
                storeSlug: c.req.query('store'),
                collectionId: c.req.query('collectionId'),
                condition: c.req.query('condition'),
                minPrice: minPriceRaw ? Number(minPriceRaw) : undefined,
                maxPrice: maxPriceRaw ? Number(maxPriceRaw) : undefined,
                verifiedOnly: c.req.query('verified') === 'true',
                pickupOnly: c.req.query('pickup') === 'true',
                freeShippingOnly: c.req.query('freeShipping') === 'true',
                dealsOnly: c.req.query('deals') === 'true',
                regionId: c.req.query('regionId'),
                sort,
                page: parsePosition(c.req.query('page'), 1),
                pageSize: parseLimit(c.req.query('pageSize'), 24, 48),
            });
            return c.json({ ok: true, ...result });
        } catch (error) {
            return handleTiendasError(c, error);
        }
    });

    app.get('/products/:slug', async (c) => {
        try {
            const product = await getPublicTiendaProductBySlug(c.req.param('slug'));
            if (!product) return c.json({ ok: false, error: 'Producto no encontrado.' }, 404);
            return c.json({ ok: true, product });
        } catch (error) {
            return handleTiendasError(c, error);
        }
    });

    app.get('/stores', async (c) => {
        try {
            const stores = await listPublicFeaturedStores(36);
            return c.json({ ok: true, stores });
        } catch (error) {
            return handleTiendasError(c, error);
        }
    });

    app.get('/stores/:slug', async (c) => {
        try {
            const data = await getPublicTiendaStoreBySlug(c.req.param('slug'));
            if (!data) return c.json({ ok: false, error: 'Tienda no encontrada.' }, 404);
            return c.json({ ok: true, ...data });
        } catch (error) {
            return handleTiendasError(c, error);
        }
    });

    // Mercado Pago direct-to-seller webhook
    app.post('/webhooks/mercadopago', async (c) => {
        try {
            const body = (await c.req.json().catch(() => null)) as Record<string, unknown> | null;
            const dataObj = body?.data && typeof body.data === 'object' ? (body.data as Record<string, unknown>) : null;
            const paymentId =
                c.req.query('data.id')
                ?? c.req.query('id')
                ?? (dataObj?.id ? String(dataObj.id) : null);
            const orderNumber = c.req.query('order');
            const result = await handleTiendaMercadoPagoWebhook({ orderNumber, paymentId });
            return c.json(result);
        } catch (error) {
            return handleTiendasError(c, error);
        }
    });

    // Mercado Pago platform billing webhook (Pro / Negocios subscriptions)
    app.post('/webhooks/mercadopago-billing', async (c) => {
        try {
            const body = (await c.req.json().catch(() => null)) as Record<string, unknown> | null;
            const dataObj = body?.data && typeof body.data === 'object' ? (body.data as Record<string, unknown>) : null;
            const paymentId =
                c.req.query('data.id')
                ?? c.req.query('id')
                ?? (dataObj?.id ? String(dataObj.id) : null);
            const externalReference =
                c.req.query('external_reference')
                ?? c.req.query('orderId')
                ?? (typeof body?.external_reference === 'string' ? body.external_reference : null);
            const result = await handleTiendaSubscriptionWebhook({ externalReference, paymentId });
            return c.json(result, result.ok ? 200 : 400);
        } catch (error) {
            return handleTiendasError(c, error);
        }
    });

    return app;
}

// ─────────────────────────────────────────────────────────────────────────────
// Authenticated Buyer & Seller Router (/api/tiendas) — MANDATORY VERIFIED LOGIN
// ─────────────────────────────────────────────────────────────────────────────

export function createTiendasRouter(deps: TiendasRouterDeps) {
    const app = new Hono();

    // Seguridad antifraude: toda operación de compra, pregunta, reseña, favorito, reporte y panel exige sesión verificada.
    app.use('/*', deps.requireVerifiedSession);

    async function requireUserAndWorkspace(c: Context, requireManageRole = false) {
        const user = await deps.authUser(c);
        if (!user) throw new TiendaDomainError('Debes iniciar sesión.', 'AUTH_REQUIRED', 401);
        const requestedAccountId = c.req.header('x-simple-account-id')?.trim() || undefined;
        const membership = await deps.getAccountMembershipFromDb(user.id, requestedAccountId);
        if (!membership) {
            throw new TiendaDomainError('No encontramos un espacio activo para tu cuenta.', 'WORKSPACE_REQUIRED', 403);
        }
        if (requireManageRole && !canManageAccountRole(membership.role)) {
            throw new TiendaDomainError('Solo propietarios o administradores del espacio pueden realizar esta acción.', 'FORBIDDEN_ROLE', 403);
        }
        return { user, accountId: membership.accountId, role: membership.role };
    }

    app.get('/notifications', async (c) => {
        try {
            const user = await deps.authUser(c);
            if (!user) return c.json({ ok: true, notifications: [] });
            const requestedAccountId = c.req.header('x-simple-account-id')?.trim() || undefined;
            const membership = await deps.getAccountMembershipFromDb(user.id, requestedAccountId);
            const notifications = await listTiendaUserNotifications(user.id, membership?.accountId ?? null);
            return c.json({ ok: true, notifications });
        } catch (error) {
            return handleTiendasError(c, error);
        }
    });

    // Subida de imágenes (fotos de producto, logo/portada de tienda o comprobante de transferencia)
    app.post('/media/upload', bodyLimit({ maxSize: 8 * 1024 * 1024 }), async (c) => {
        try {
            const user = await deps.authUser(c);
            if (!user) return c.json({ ok: false, error: 'No autenticado.' }, 401);
            const form = await c.req.formData();
            const file = form.get('file');
            if (!(file instanceof File) || !file.type.startsWith('image/')) {
                return c.json({ ok: false, error: 'Adjunta una imagen válida (JPG, PNG o WebP).' }, 400);
            }
            const purposeRaw = String(form.get('purpose') || 'cover');
            const purpose = purposeRaw === 'logo' ? 'logo' : 'cover';
            const inputBuffer = Buffer.from(await file.arrayBuffer());
            const optimized = await optimizeImageForStorage(inputBuffer, purpose, file.name);
            const uploaded = await getStorageProvider().upload({
                file: optimized.buffer,
                fileName: optimized.fileName,
                mimeType: optimized.mimeType,
                fileType: 'image',
                userId: user.id,
            });
            return c.json({ ok: true, url: uploaded.publicUrl, fileId: uploaded.fileId });
        } catch (error) {
            return handleTiendasError(c, error);
        }
    });

    // ── Buyer Endpoints (Authenticated & Verified!) ──────────────────────────

    app.post('/checkout/quote', async (c) => {
        try {
            const schema = z.object({
                storeId: z.string().uuid(),
                items: z.array(cartItemSchema).min(1).max(30),
                deliveryMethod: z.enum(['shipping', 'pickup']),
                buyerRegionId: z.string().trim().max(60).nullable().optional(),
                buyerRegionName: z.string().trim().max(120).nullable().optional(),
                couponCode: z.string().trim().max(40).nullable().optional(),
            });
            const parsed = schema.safeParse(await c.req.json().catch(() => null));
            if (!parsed.success) return c.json({ ok: false, error: 'Datos de cotización inválidos.' }, 400);
            const quote = await quoteTiendaCheckout(parsed.data);
            return c.json({
                ok: true,
                quote: {
                    subtotalClp: quote.subtotalClp,
                    discountClp: quote.discountClp,
                    shippingCostClp: quote.shippingCostClp,
                    platformFeeClp: 0,
                    totalClp: quote.totalClp,
                    couponCode: quote.appliedCoupon?.code ?? null,
                    lines: quote.lines,
                },
            });
        } catch (error) {
            return handleTiendasError(c, error);
        }
    });

    app.post('/orders', async (c) => {
        try {
            const user = await deps.authUser(c);
            if (!user) return c.json({ ok: false, error: 'Debes iniciar sesión para comprar.' }, 401);
            const membership = await deps.getAccountMembershipFromDb(user.id);

            const schema = z.object({
                storeId: z.string().uuid(),
                items: z.array(cartItemSchema).min(1).max(30),
                paymentMethod: z.enum(['mercadopago', 'bank_transfer', 'cash_on_pickup']),
                deliveryMethod: z.enum(['shipping', 'pickup']),
                shippingAddress: z
                    .object({
                        recipientName: z.string().trim().min(2).max(140),
                        recipientPhone: z.string().trim().min(6).max(40),
                        regionId: z.string().trim().max(60).nullable().optional(),
                        regionName: z.string().trim().min(2).max(120),
                        communeId: z.string().trim().max(60).nullable().optional(),
                        communeName: z.string().trim().min(2).max(120),
                        addressLine1: z.string().trim().min(3).max(220),
                        addressLine2: z.string().trim().max(160).nullable().optional(),
                        reference: z.string().trim().max(220).nullable().optional(),
                    })
                    .nullable()
                    .optional(),
                buyerPhone: z.string().trim().max(40).nullable().optional(),
                buyerTaxId: z.string().trim().max(24).nullable().optional(),
                billingDocument: z
                    .object({
                        type: z.enum(['boleta', 'factura']),
                        taxId: z.string().trim().max(24).nullable().optional(),
                        legalName: z.string().trim().max(180).nullable().optional(),
                        giro: z.string().trim().max(180).nullable().optional(),
                    })
                    .nullable()
                    .optional(),
                couponCode: z.string().trim().max(40).nullable().optional(),
                buyerNotes: z.string().trim().max(600).nullable().optional(),
            });

            const parsed = schema.safeParse(await c.req.json().catch(() => null));
            if (!parsed.success) return c.json({ ok: false, error: 'Revisa los datos de entrega y pago.' }, 400);

            const order = await createTiendaOrder({
                buyer: user,
                buyerAccountId: membership?.accountId ?? null,
                ...parsed.data,
            });
            return c.json({ ok: true, order });
        } catch (error) {
            return handleTiendasError(c, error);
        }
    });

    app.get('/orders/:orderId/messages', async (c) => {
        try {
            const user = await deps.authUser(c);
            if (!user) return c.json({ ok: false, error: 'No autenticado.' }, 401);
            const requestedAccountId = c.req.header('x-simple-account-id')?.trim() || undefined;
            const membership = await deps.getAccountMembershipFromDb(user.id, requestedAccountId);
            const messages = await listTiendaOrderMessages(user.id, membership?.accountId ?? null, c.req.param('orderId'));
            return c.json({ ok: true, messages });
        } catch (error) {
            return handleTiendasError(c, error);
        }
    });

    app.post('/orders/:orderId/messages', async (c) => {
        try {
            const user = await deps.authUser(c);
            if (!user) return c.json({ ok: false, error: 'No autenticado.' }, 401);
            const requestedAccountId = c.req.header('x-simple-account-id')?.trim() || undefined;
            const membership = await deps.getAccountMembershipFromDb(user.id, requestedAccountId);
            const schema = z.object({ body: z.string().trim().min(1).max(1500) });
            const parsed = schema.safeParse(await c.req.json().catch(() => null));
            if (!parsed.success) return c.json({ ok: false, error: 'Escribe un mensaje válido.' }, 400);
            const message = await sendTiendaOrderMessage(
                user.id,
                membership?.accountId ?? null,
                c.req.param('orderId'),
                parsed.data.body,
            );
            return c.json({ ok: true, message });
        } catch (error) {
            return handleTiendasError(c, error);
        }
    });

    app.get('/my-orders', async (c) => {
        try {
            const user = await deps.authUser(c);
            if (!user) return c.json({ ok: false, error: 'No autenticado.' }, 401);
            const orders = await listBuyerOrders(user.id);
            return c.json({ ok: true, orders });
        } catch (error) {
            return handleTiendasError(c, error);
        }
    });

    app.get('/my-orders/:orderId', async (c) => {
        try {
            const user = await deps.authUser(c);
            if (!user) return c.json({ ok: false, error: 'No autenticado.' }, 401);
            const order = await getBuyerOrderDetail(user.id, c.req.param('orderId'));
            if (!order) return c.json({ ok: false, error: 'Pedido no encontrado.' }, 404);
            return c.json({ ok: true, order });
        } catch (error) {
            return handleTiendasError(c, error);
        }
    });

    app.post('/my-orders/:orderId/transfer-proof', async (c) => {
        try {
            const user = await deps.authUser(c);
            if (!user) return c.json({ ok: false, error: 'No autenticado.' }, 401);
            const schema = z.object({
                transferReference: z.string().trim().min(2).max(140),
                transferReceiptUrl: z.string().trim().max(500).nullable().optional(),
            });
            const parsed = schema.safeParse(await c.req.json().catch(() => null));
            if (!parsed.success) return c.json({ ok: false, error: 'Ingresa el número de comprobante o referencia.' }, 400);
            const order = await submitOrderTransferProof({
                buyerUserId: user.id,
                orderId: c.req.param('orderId'),
                ...parsed.data,
            });
            return c.json({ ok: true, order });
        } catch (error) {
            return handleTiendasError(c, error);
        }
    });

    app.post('/my-orders/:orderId/confirm-delivery', async (c) => {
        try {
            const user = await deps.authUser(c);
            if (!user) return c.json({ ok: false, error: 'No autenticado.' }, 401);
            const order = await confirmBuyerOrderDelivery(user.id, c.req.param('orderId'));
            return c.json({ ok: true, order });
        } catch (error) {
            return handleTiendasError(c, error);
        }
    });

    app.post('/my-orders/:orderId/review', async (c) => {
        try {
            const user = await deps.authUser(c);
            if (!user) return c.json({ ok: false, error: 'No autenticado.' }, 401);
            const schema = z.object({
                rating: z.number().int().min(1).max(5),
                comment: z.string().trim().max(1000).nullable().optional(),
            });
            const parsed = schema.safeParse(await c.req.json().catch(() => null));
            if (!parsed.success) return c.json({ ok: false, error: 'Selecciona una calificación de 1 a 5 estrellas.' }, 400);
            const review = await createOrderVerifiedReview({
                buyerUserId: user.id,
                orderId: c.req.param('orderId'),
                ...parsed.data,
            });
            return c.json({ ok: true, review });
        } catch (error) {
            return handleTiendasError(c, error);
        }
    });

    app.post('/products/:productId/questions', async (c) => {
        try {
            const user = await deps.authUser(c);
            if (!user) return c.json({ ok: false, error: 'No autenticado.' }, 401);
            const schema = z.object({ question: z.string().trim().min(4).max(500) });
            const parsed = schema.safeParse(await c.req.json().catch(() => null));
            if (!parsed.success) return c.json({ ok: false, error: 'Escribe una pregunta válida.' }, 400);
            const question = await askProductQuestion(user.id, c.req.param('productId'), parsed.data.question);
            return c.json({ ok: true, question });
        } catch (error) {
            return handleTiendasError(c, error);
        }
    });

    app.get('/favorites', async (c) => {
        try {
            const user = await deps.authUser(c);
            if (!user) return c.json({ ok: false, error: 'No autenticado.' }, 401);
            const items = await listBuyerFavorites(user.id);
            return c.json({ ok: true, items });
        } catch (error) {
            return handleTiendasError(c, error);
        }
    });

    app.post('/favorites/:productId/toggle', async (c) => {
        try {
            const user = await deps.authUser(c);
            if (!user) return c.json({ ok: false, error: 'No autenticado.' }, 401);
            const res = await toggleFavoriteProduct(user.id, c.req.param('productId'));
            return c.json({ ok: true, ...res });
        } catch (error) {
            return handleTiendasError(c, error);
        }
    });

    app.post('/reports', async (c) => {
        try {
            const user = await deps.authUser(c);
            if (!user) return c.json({ ok: false, error: 'No autenticado.' }, 401);
            const schema = z.object({
                targetType: z.enum(['product', 'store', 'order']),
                storeId: z.string().uuid().nullable().optional(),
                productId: z.string().uuid().nullable().optional(),
                orderId: z.string().uuid().nullable().optional(),
                reason: z.string().trim().min(3).max(80),
                details: z.string().trim().max(1500).nullable().optional(),
            });
            const parsed = schema.safeParse(await c.req.json().catch(() => null));
            if (!parsed.success) return c.json({ ok: false, error: 'Completa el motivo del reporte.' }, 400);
            const report = await createAntiFraudReport({
                reporterUserId: user.id,
                ...parsed.data,
            });
            return c.json({ ok: true, report });
        } catch (error) {
            return handleTiendasError(c, error);
        }
    });

    // ── Seller Panel Endpoints (/api/tiendas/panel/*) ────────────────────────

    app.get('/panel/overview', async (c) => {
        try {
            const { user, accountId } = await requireUserAndWorkspace(c);
            const overview = await getSellerAnalytics(accountId, user.id);
            return c.json({ ok: true, ...overview });
        } catch (error) {
            return handleTiendasError(c, error);
        }
    });

    app.get('/panel/insights', async (c) => {
        try {
            const { user, accountId } = await requireUserAndWorkspace(c);
            const period = z.enum(INSIGHT_PERIODS).catch('month').parse(c.req.query('period'));
            const store = await ensureDefaultTiendaStore(accountId, user.id);
            return c.json({ ok: true, insights: await tiendaInsights(store.id, period) });
        } catch (error) {
            return handleTiendasError(c, error);
        }
    });

    app.get('/panel/customers', async (c) => {
        try {
            const { user, accountId } = await requireUserAndWorkspace(c);
            const query = z.object({ q: z.string().trim().max(120).optional(), sort: z.enum(TIENDA_CUSTOMER_SORTS).catch('recent') }).safeParse(c.req.query());
            if (!query.success) return c.json({ ok: false, error: 'Búsqueda inválida.' }, 400);
            const store = await ensureDefaultTiendaStore(accountId, user.id);
            return c.json({ ok: true, ...await listTiendaCustomers(store.id, query.data) });
        } catch (error) {
            return handleTiendasError(c, error);
        }
    });

    app.get('/panel/customers/export', async (c) => {
        try {
            const { user, accountId } = await requireUserAndWorkspace(c);
            const store = await ensureDefaultTiendaStore(accountId, user.id);
            return csvResponse(await exportTiendaCustomersCsv(store.id));
        } catch (error) {
            return handleTiendasError(c, error);
        }
    });

    app.get('/panel/customers/:customerId/orders', async (c) => {
        try {
            const { user, accountId } = await requireUserAndWorkspace(c);
            const customerId = z.string().uuid().safeParse(c.req.param('customerId'));
            if (!customerId.success) return c.json({ ok: false, error: 'Cliente no encontrado.' }, 404);
            const store = await ensureDefaultTiendaStore(accountId, user.id);
            return c.json({ ok: true, orders: await listTiendaCustomerOrders(store.id, customerId.data) });
        } catch (error) {
            return handleTiendasError(c, error);
        }
    });

    app.get('/panel/finance', async (c) => {
        try {
            const { user, accountId } = await requireUserAndWorkspace(c);
            const period = z.enum(TIENDA_FINANCE_PERIODS).catch('month').parse(c.req.query('period'));
            const store = await ensureDefaultTiendaStore(accountId, user.id);
            return c.json({ ok: true, ...await getTiendaFinance(store.id, period) });
        } catch (error) {
            return handleTiendasError(c, error);
        }
    });

    app.get('/panel/finance/export', async (c) => {
        try {
            const { user, accountId } = await requireUserAndWorkspace(c);
            const period = z.enum(TIENDA_FINANCE_PERIODS).catch('month').parse(c.req.query('period'));
            const store = await ensureDefaultTiendaStore(accountId, user.id);
            return csvResponse(await exportTiendaPaymentsCsv(store.id, period));
        } catch (error) {
            return handleTiendasError(c, error);
        }
    });

    app.get('/panel/store', async (c) => {
        try {
            const { user, accountId } = await requireUserAndWorkspace(c);
            const data = await getSellerStoreWorkspace(accountId, user.id);
            return c.json({ ok: true, ...data });
        } catch (error) {
            return handleTiendasError(c, error);
        }
    });

    app.put('/panel/store', async (c) => {
        try {
            const { user, accountId } = await requireUserAndWorkspace(c, true);
            const schema = z.object({
                displayName: z.string().trim().min(2).max(160),
                slug: z.string().trim().min(2).max(100).optional(),
                bio: z.string().trim().max(1500).nullable().optional(),
                logoUrl: z.string().trim().max(500).nullable().optional(),
                bannerUrl: z.string().trim().max(500).nullable().optional(),
                contactEmail: z.string().trim().max(255).nullable().optional(),
                contactPhone: z.string().trim().max(40).nullable().optional(),
                whatsapp: z.string().trim().max(40).nullable().optional(),
                legalName: z.string().trim().max(200).nullable().optional(),
                taxId: z.string().trim().max(24).nullable().optional(),
                communeId: z.string().trim().max(60).nullable().optional(),
                communeName: z.string().trim().max(120).nullable().optional(),
                regionId: z.string().trim().max(60).nullable().optional(),
                regionName: z.string().trim().max(120).nullable().optional(),
                isPublished: z.boolean().optional(),
                acceptsBankTransfer: z.boolean().optional(),
                bankTransferDetails: z
                    .object({
                        bankName: z.string().trim().min(2).max(80),
                        accountType: z.string().trim().min(2).max(60),
                        accountNumber: z.string().trim().min(3).max(60),
                        holderName: z.string().trim().min(2).max(160),
                        holderTaxId: z.string().trim().min(5).max(24),
                        notificationEmail: z.string().trim().max(255).nullable().optional(),
                        instructions: z.string().trim().max(500).nullable().optional(),
                    })
                    .nullable()
                    .optional(),
                acceptsCashOnPickup: z.boolean().optional(),
                shippingConfig: z
                    .object({
                        pickupEnabled: z.boolean().optional(),
                        pickupAddressLabel: z.string().trim().max(220).nullable().optional(),
                        pickupCommuneName: z.string().trim().max(120).nullable().optional(),
                        pickupRegionName: z.string().trim().max(120).nullable().optional(),
                        pickupInstructions: z.string().trim().max(400).nullable().optional(),
                        shippingEnabled: z.boolean().optional(),
                        localRateClp: z.number().int().min(0).max(500_000).optional(),
                        nationalRateClp: z.number().int().min(0).max(500_000).optional(),
                        freeShippingOverClp: z.number().int().min(0).max(5_000_000).nullable().optional(),
                        estimatedDaysLabel: z.string().trim().max(80).nullable().optional(),
                    })
                    .optional(),
                requestVerification: z.boolean().optional(),
            });
            const parsed = schema.safeParse(await c.req.json().catch(() => null));
            if (!parsed.success) return c.json({ ok: false, error: 'Revisa los datos de configuración de tu tienda.' }, 400);
            await updateSellerStoreProfile(accountId, user.id, parsed.data);
            const refreshed = await getSellerStoreWorkspace(accountId, user.id);
            return c.json({ ok: true, ...refreshed });
        } catch (error) {
            return handleTiendasError(c, error);
        }
    });

    app.post('/panel/ai-assist', async (c) => {
        try {
            await requireUserAndWorkspace(c);
            const schema = z.object({
                title: z.string().trim().min(3).max(200),
                condition: z.enum(['new', 'used', 'refurbished']).optional(),
                notes: z.string().trim().max(400).nullable().optional(),
            });
            const parsed = schema.safeParse(await c.req.json().catch(() => null));
            if (!parsed.success) return c.json({ ok: false, error: 'Escribe primero un nombre o idea del producto.' }, 400);
            const draft = await generateSellerProductAiDraft(parsed.data);
            return c.json({ ok: true, draft });
        } catch (error) {
            return handleTiendasError(c, error);
        }
    });

    app.patch('/panel/orders/:orderId/billing', async (c) => {
        try {
            const { user, accountId } = await requireUserAndWorkspace(c);
            const schema = z.object({
                folio: z.string().trim().max(60).nullable().optional(),
                documentUrl: z.string().trim().max(500).nullable().optional(),
            });
            const parsed = schema.safeParse(await c.req.json().catch(() => null));
            if (!parsed.success) return c.json({ ok: false, error: 'Datos tributarios inválidos.' }, 400);
            const order = await updateSellerOrderBillingDocument(
                accountId,
                user.id,
                c.req.param('orderId'),
                parsed.data,
            );
            return c.json({ ok: true, order });
        } catch (error) {
            return handleTiendasError(c, error);
        }
    });

    app.get('/panel/products', async (c) => {
        try {
            const { user, accountId } = await requireUserAndWorkspace(c);
            const [items, boostQuota] = await Promise.all([
                listSellerProducts(accountId, user.id),
                getSellerBoostQuota(accountId, user.id),
            ]);
            return c.json({ ok: true, items, boostQuota });
        } catch (error) {
            return handleTiendasError(c, error);
        }
    });

    app.post('/panel/products/:productId/boost', async (c) => {
        try {
            const { user, accountId } = await requireUserAndWorkspace(c);
            const result = await boostSellerProduct(accountId, user.id, c.req.param('productId'));
            return c.json({ ok: true, ...result });
        } catch (error) {
            return handleTiendasError(c, error);
        }
    });

    app.get('/panel/collections', async (c) => {
        try {
            const { user, accountId } = await requireUserAndWorkspace(c);
            const collections = await listSellerCollections(accountId, user.id);
            return c.json({ ok: true, collections });
        } catch (error) {
            return handleTiendasError(c, error);
        }
    });

    app.post('/panel/collections', async (c) => {
        try {
            const { user, accountId } = await requireUserAndWorkspace(c);
            const schema = z.object({
                name: z.string().trim().min(2).max(120),
                description: z.string().trim().max(400).nullable().optional(),
            });
            const parsed = schema.safeParse(await c.req.json().catch(() => null));
            if (!parsed.success) return c.json({ ok: false, error: 'Ingresa un nombre válido.' }, 400);
            const collection = await createSellerCollection(accountId, user.id, parsed.data);
            return c.json({ ok: true, collection });
        } catch (error) {
            return handleTiendasError(c, error);
        }
    });

    app.delete('/panel/collections/:collectionId', async (c) => {
        try {
            const { user, accountId } = await requireUserAndWorkspace(c);
            await deleteSellerCollection(accountId, user.id, c.req.param('collectionId'));
            return c.json({ ok: true });
        } catch (error) {
            return handleTiendasError(c, error);
        }
    });

    app.get('/panel/reviews', async (c) => {
        try {
            const { user, accountId } = await requireUserAndWorkspace(c);
            const reviews = await listSellerReviews(accountId, user.id);
            return c.json({ ok: true, reviews });
        } catch (error) {
            return handleTiendasError(c, error);
        }
    });

    app.post('/panel/reviews/:reviewId/reply', async (c) => {
        try {
            const { user, accountId } = await requireUserAndWorkspace(c);
            const schema = z.object({ reply: z.string().trim().min(2).max(1000) });
            const parsed = schema.safeParse(await c.req.json().catch(() => null));
            if (!parsed.success) return c.json({ ok: false, error: 'Escribe una respuesta válida.' }, 400);
            const review = await replySellerReview(accountId, user.id, c.req.param('reviewId'), parsed.data.reply);
            return c.json({ ok: true, review });
        } catch (error) {
            return handleTiendasError(c, error);
        }
    });

    app.post('/panel/products', async (c) => {
        try {
            const { user, accountId } = await requireUserAndWorkspace(c);
            const parsed = productWriteSchema.safeParse(await c.req.json().catch(() => null));
            if (!parsed.success) return c.json({ ok: false, error: 'Revisa título, precio y stock del producto.' }, 400);
            const product = await createSellerProduct(accountId, user.id, parsed.data);
            return c.json({ ok: true, product });
        } catch (error) {
            return handleTiendasError(c, error);
        }
    });

    app.get('/panel/products/:productId', async (c) => {
        try {
            const { user, accountId } = await requireUserAndWorkspace(c);
            const product = await getSellerProductForEdit(accountId, user.id, c.req.param('productId'));
            return c.json({ ok: true, product });
        } catch (error) {
            return handleTiendasError(c, error);
        }
    });

    app.put('/panel/products/:productId', async (c) => {
        try {
            const { user, accountId } = await requireUserAndWorkspace(c);
            const parsed = productWriteSchema.safeParse(await c.req.json().catch(() => null));
            if (!parsed.success) return c.json({ ok: false, error: 'Datos de producto inválidos.' }, 400);
            const product = await updateSellerProduct(accountId, user.id, c.req.param('productId'), parsed.data);
            return c.json({ ok: true, product });
        } catch (error) {
            return handleTiendasError(c, error);
        }
    });

    app.patch('/panel/products/:productId/quick-edit', async (c) => {
        try {
            const { user, accountId } = await requireUserAndWorkspace(c);
            const schema = z.object({
                priceClp: z.number().int().min(0).max(100_000_000).optional(),
                stock: z.number().int().min(0).max(100_000).optional(),
                status: z.enum(['draft', 'active', 'paused', 'archived']).optional(),
            });
            const parsed = schema.safeParse(await c.req.json().catch(() => null));
            if (!parsed.success) return c.json({ ok: false, error: 'Valores inválidos.' }, 400);
            const product = await quickUpdateSellerProduct(accountId, user.id, c.req.param('productId'), parsed.data);
            return c.json({ ok: true, product });
        } catch (error) {
            return handleTiendasError(c, error);
        }
    });

    app.post('/panel/products/import-csv', async (c) => {
        try {
            const { user, accountId } = await requireUserAndWorkspace(c, true);
            const schema = z.object({
                csvText: z.string().min(10).max(500_000),
                priceAdjustmentPct: z.number().min(-40).max(40).optional(),
                dryRun: z.boolean().optional(),
            });
            const parsed = schema.safeParse(await c.req.json().catch(() => null));
            if (!parsed.success) return c.json({ ok: false, error: 'Adjunta un contenido CSV válido.' }, 400);
            const result = await importSellerProductsCsv(accountId, user.id, parsed.data.csvText, {
                priceAdjustmentPct: parsed.data.priceAdjustmentPct,
                dryRun: parsed.data.dryRun,
            });
            return c.json({ ok: true, ...result });
        } catch (error) {
            return handleTiendasError(c, error);
        }
    });

    app.get('/panel/orders', async (c) => {
        try {
            const { user, accountId } = await requireUserAndWorkspace(c);
            const orders = await listSellerOrders(accountId, user.id, c.req.query('status'));
            return c.json({ ok: true, orders });
        } catch (error) {
            return handleTiendasError(c, error);
        }
    });

    app.patch('/panel/orders/:orderId/status', async (c) => {
        try {
            const { user, accountId } = await requireUserAndWorkspace(c);
            const schema = z.object({
                action: z.enum([
                    'approve_transfer',
                    'mark_preparing',
                    'mark_shipped',
                    'mark_ready_pickup',
                    'mark_delivered',
                    'cancel',
                ]),
                courierName: z.string().trim().max(80).nullable().optional(),
                trackingCode: z.string().trim().max(120).nullable().optional(),
                trackingUrl: z.string().trim().max(500).nullable().optional(),
                sellerNotes: z.string().trim().max(600).nullable().optional(),
            });
            const parsed = schema.safeParse(await c.req.json().catch(() => null));
            if (!parsed.success) return c.json({ ok: false, error: 'Acción de pedido inválida.' }, 400);
            const order = await updateSellerOrderStatus(accountId, user.id, c.req.param('orderId'), parsed.data);
            return c.json({ ok: true, order });
        } catch (error) {
            return handleTiendasError(c, error);
        }
    });

    app.get('/panel/coupons', async (c) => {
        try {
            const { user, accountId } = await requireUserAndWorkspace(c);
            const coupons = await listSellerCoupons(accountId, user.id);
            return c.json({ ok: true, coupons });
        } catch (error) {
            return handleTiendasError(c, error);
        }
    });

    app.post('/panel/coupons', async (c) => {
        try {
            const { user, accountId } = await requireUserAndWorkspace(c, true);
            const schema = z.object({
                code: z.string().trim().min(3).max(40),
                discountType: z.enum(['percent', 'fixed']),
                discountValue: z.number().int().min(1).max(5_000_000),
                minOrderClp: z.number().int().min(0).max(50_000_000).optional(),
                maxUses: z.number().int().min(1).max(100_000).nullable().optional(),
            });
            const parsed = schema.safeParse(await c.req.json().catch(() => null));
            if (!parsed.success) return c.json({ ok: false, error: 'Datos de cupón inválidos.' }, 400);
            const coupon = await createSellerCoupon(accountId, user.id, parsed.data);
            return c.json({ ok: true, coupon });
        } catch (error) {
            return handleTiendasError(c, error);
        }
    });

    app.delete('/panel/coupons/:couponId', async (c) => {
        try {
            const { user, accountId } = await requireUserAndWorkspace(c, true);
            await deleteSellerCoupon(accountId, user.id, c.req.param('couponId'));
            return c.json({ ok: true });
        } catch (error) {
            return handleTiendasError(c, error);
        }
    });

    app.get('/panel/questions', async (c) => {
        try {
            const { user, accountId } = await requireUserAndWorkspace(c);
            const questions = await listSellerQuestions(accountId, user.id);
            return c.json({ ok: true, questions });
        } catch (error) {
            return handleTiendasError(c, error);
        }
    });

    app.post('/panel/questions/:questionId/answer', async (c) => {
        try {
            const { user, accountId } = await requireUserAndWorkspace(c);
            const schema = z.object({ answer: z.string().trim().min(2).max(1000) });
            const parsed = schema.safeParse(await c.req.json().catch(() => null));
            if (!parsed.success) return c.json({ ok: false, error: 'Escribe una respuesta válida.' }, 400);
            const updated = await answerSellerQuestion(accountId, user.id, c.req.param('questionId'), parsed.data.answer);
            return c.json({ ok: true, question: updated });
        } catch (error) {
            return handleTiendasError(c, error);
        }
    });

    app.get('/panel/billing', async (c) => {
        try {
            const { accountId } = await requireUserAndWorkspace(c);
            const currentPlan = await resolveEffectiveTiendaPlan(accountId);
            return c.json({
                ok: true,
                currentPlan,
                plans: Object.values(TIENDA_PLAN_CATALOG),
            });
        } catch (error) {
            return handleTiendasError(c, error);
        }
    });

    app.post('/panel/billing/checkout', async (c) => {
        try {
            const { user, accountId } = await requireUserAndWorkspace(c, true);
            const schema = z.object({
                planId: z.enum(['pro', 'enterprise']),
            });
            const parsed = schema.safeParse(await c.req.json().catch(() => null));
            if (!parsed.success) return c.json({ ok: false, error: 'Selecciona un plan válido.' }, 400);
            const result = await createTiendaSubscriptionCheckout({
                user,
                accountId,
                planId: parsed.data.planId,
            });
            return c.json({ ok: true, ...result });
        } catch (error) {
            return handleTiendasError(c, error);
        }
    });

    app.post('/panel/billing/confirm', async (c) => {
        try {
            const { accountId } = await requireUserAndWorkspace(c, true);
            const schema = z.object({
                orderId: z.string().uuid(),
                paymentId: z.string().trim().max(120).nullable().optional(),
            });
            const parsed = schema.safeParse(await c.req.json().catch(() => null));
            if (!parsed.success) return c.json({ ok: false, error: 'Referencia de suscripción inválida.' }, 400);
            const result = await confirmTiendaSubscriptionOrder({
                accountId,
                orderId: parsed.data.orderId,
                paymentId: parsed.data.paymentId ?? null,
            });
            return c.json(result);
        } catch (error) {
            return handleTiendasError(c, error);
        }
    });

    return app;
}

// ─────────────────────────────────────────────────────────────────────────────
// SimpleAdmin Moderation & Anti-Fraud Router (/api/admin/tiendas)
// ─────────────────────────────────────────────────────────────────────────────

export function createAdminTiendasRouter(deps: AdminTiendasRouterDeps) {
    const app = new Hono();

    app.use('/*', async (c, next) => {
        const user = await deps.authUser(c);
        if (!user || !deps.isAdminRole(user.role)) {
            return c.json({ ok: false, error: 'Acceso restringido a administración.' }, 403);
        }
        await next();
    });

    app.get('/overview', async (c) => {
        try {
            const data = await listAdminTiendasOverview();
            return c.json({ ok: true, ...data });
        } catch (error) {
            return handleTiendasError(c, error);
        }
    });

    app.patch('/stores/:storeId', async (c) => {
        try {
            const schema = z.object({
                isVerified: z.boolean().optional(),
                verificationStatus: z.enum(['none', 'pending', 'verified', 'rejected']).optional(),
                isSuspended: z.boolean().optional(),
                suspendedReason: z.string().trim().max(500).nullable().optional(),
            });
            const parsed = schema.safeParse(await c.req.json().catch(() => null));
            if (!parsed.success) return c.json({ ok: false, error: 'Datos inválidos.' }, 400);
            const updated = await moderateAdminTiendaStore(c.req.param('storeId'), parsed.data);
            return c.json({ ok: true, store: updated });
        } catch (error) {
            return handleTiendasError(c, error);
        }
    });

    app.patch('/reports/:reportId', async (c) => {
        try {
            const user = await deps.authUser(c);
            const schema = z.object({
                status: z.enum(['resolved', 'dismissed']),
                resolutionNotes: z.string().trim().max(1000).nullable().optional(),
            });
            const parsed = schema.safeParse(await c.req.json().catch(() => null));
            if (!parsed.success) return c.json({ ok: false, error: 'Datos inválidos.' }, 400);
            const updated = await resolveAdminTiendaReport(c.req.param('reportId'), user!.id, parsed.data);
            return c.json({ ok: true, report: updated });
        } catch (error) {
            return handleTiendasError(c, error);
        }
    });

    return app;
}
