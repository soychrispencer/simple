import { Hono, type Context } from 'hono';
import { and, eq } from 'drizzle-orm';
import { z } from 'zod';
import type { AppUser } from '../../lib/domain-types.js';
import { DomainError, resolveErrorResponse } from '../platform/domain/errors.js';
import { resolveCausationId, resolveCorrelationId, type DomainEventEnvelope } from '../platform/domain/events.js';
import { normalizeIdempotencyKey, runIdempotentCommand } from '../platform/domain/idempotency.js';
import {
    createCategorySchema,
    createProductSchema,
    setAvailabilitySchema,
    setModifiersSchema,
    setOfferSchema,
    updateCategorySchema,
    updateProductSchema,
    versionOnlySchema,
} from './catalog/schemas.js';
import {
    archiveCategoryCommand,
    changeProductStatusCommand,
    createCategoryCommand,
    createProductCommand,
    getLocationCatalog,
    loadCatalogLocation,
    setAvailabilityCommand,
    setModifiersCommand,
    setOfferCommand,
    updateCategoryCommand,
    updateProductCommand,
} from './catalog/service.js';
import { deletePriceRuleCommand, listPriceRules, savePriceRuleCommand, savePriceRuleSchema } from './catalog/price-rules.js';
import { deleteStationCommand, saveStationCommand, saveStationSchema } from './catalog/stations.js';
import { getPublicMenu } from './public/service.js';
import { rateLimit } from '../../lib/rate-limit.js';
import { placeStaffOrderCommand } from './ordering/staff.js';
import { getPublicOrder, getPublicTable, placeTableOrderCommand, PUBLIC_TOKEN_RE } from './ordering/public.js';
import {
    arrangeTablesSchema,
    cancelOrderSchema,
    closeOrderSchema,
    closeTableSchema,
    createTableSchema,
    createTablesBatchSchema,
    discountOrdersSchema,
    moveTableSchema,
    orderVersionSchema,
    placeDeliveryOrderSchema,
    placeStaffOrderSchema,
    placeTableOrderSchema,
    prepSchema,
    tableVersionSchema,
    updateTableSchema,
} from './ordering/schemas.js';
import {
    acceptOrderCommand,
    archiveTableCommand,
    arrangeTablesCommand,
    cancelOrderCommand,
    closeOrderCommand,
    closeTableCommand,
    createTableCommand,
    createTablesBatchCommand,
    discountOrdersCommand,
    fireOrderCommand,
    listOrders,
    listTables,
    loadOrderingLocation,
    markOrderReadyCommand,
    moveTableOrdersCommand,
    recallOrderCommand,
    regenerateTableQrCommand,
    serveOrderCommand,
    updatePrepCommand,
    updateTableCommand,
} from './ordering/service.js';
import {
    ensureCheckoutUrl,
    expireCancelledLinks,
    handleProviderNotification,
    mercadoPagoGateway,
    requestPaymentLinkCommand,
    syncPayment,
    syncPendingLinks,
    type MercadoPagoGateway,
} from './settlement/mercadopago.js';
import {
    capturePaymentSchema,
    cashMovementSchema,
    closeShiftSchema,
    openShiftSchema,
    paymentLinkSchema,
    terminalChargeSchema,
    refundPaymentSchema,
} from './settlement/schemas.js';
import {
    capturePaymentCommand,
    closeShiftCommand,
    getTill,
    listClosedShifts,
    loadSettlementLocation,
    openShiftCommand,
    paymentView,
    recordCashMovementCommand,
    refundPaymentCommand,
} from './settlement/service.js';
import { getUberDirectAccount, setUberDirectWebhookKey } from './delivery/account.js';
import { connectUberDirectSchema, deliveryQuoteSchema, requestDeliverySchema, webhookKeySchema } from './delivery/schemas.js';
import {
    cancelDelivery,
    connectUberDirect,
    deliveryOrderView,
    disconnectUberDirect,
    getDeliveryConnection,
    handleUberDirectNotification,
    loadDeliveryLocation,
    placeDeliveryOrderCommand,
    quotePublicDelivery,
    requestDelivery,
    refreshStaleDelivery,
    syncDelivery,
} from './delivery/service.js';
import { getGuestBill, loadGuestAccount, requestGuestPaymentCommand } from './guest/bill.js';
import { attendCallsCommand, callFromTableCommand, openCalls } from './guest/calls.js';
import { pushPublicKey, removeDevice, saveDevice } from './guest/devices.js';
import { getPickupSlots, placePickupOrderCommand } from './guest/pickup.js';
import { guestPaymentSchema, placePickupOrderSchema, pushDeviceSchema, pushEndpointSchema, tableCallSchema } from './guest/schemas.js';
import { connectFiscal, disconnectFiscal, getFiscalConnection, updateFiscalSettings } from './fiscal/account.js';
import { listFiscalIssues, requestReceiptCommand, retryDocumentCommand } from './fiscal/documents.js';
import { emailReceipt, getPublicReceipt, getReceiptPdf, type SendReceiptMail } from './fiscal/public.js';
import { connectFiscalSchema, fiscalRetrySchema, fiscalSettingsSchema, receiptEmailSchema } from './fiscal/schemas.js';
import { openFacturaGateway, type OpenFacturaGateway } from '../openfactura/client.js';
import { uberDirectGateway, type UberDirectGateway } from '../uber-direct/service.js';
import { parseUberDirectNotification, verifyUberDirectSignature } from '../uber-direct/webhook-handler.js';
import { restoPayments } from '../../db/schema/resto.js';
import { verifyMercadoPagoWebhookSignature } from '../mercadopago/service.js';
import { getRestoPlan, type LoadRestoSubscription } from './billing/service.js';
import { getMonthInsights } from './reports/month.js';
import { getSalesReport, localDate, reportRangeSchema } from './reports/service.js';
import { subscribeLocationEvents } from './reactions/realtime.js';
import { registerInventoryRoutes } from './inventory/routes.js';
import { registerCustomerRoutes } from './customers/routes.js';
import { registerFinanceRoutes } from './finance/routes.js';
import { registerMessagingRoutes } from './messaging/routes.js';
import { whatsappGateway, type WhatsappGateway } from './messaging/whatsapp.js';
import { defaultRestoAi, type RestoAi } from './ai/runs.js';
import { registerAiRoutes } from './ai/routes.js';
import { activateTerminal, cancelTerminalCharge, handlePointNotification, listTerminals } from './settlement/point.js';
import { channelGateways, type ChannelGateways } from './channels/accounts.js';
import { registerChannelRoutes } from './channels/routes.js';
import { registerOpenRoutes } from './open/routes.js';
import { lateOrderNote } from './ordering/late.js';
import { registerTeamRoutes } from './team/routes.js';
import { approvalActor, clearPinCommand, getApprovals, pinSchema, setPinCommand } from './team/approvals.js';
import { registerKioskRoutes } from './kiosk/routes.js';
import { RESTO_FLAGS } from './shared/flags.js';
import { commandContext, correlationOf, parseBody, parseUuid, readJson, requireIdempotencyKey, uuidSchema, type RestoRouteKit } from './shared/http.js';
import { RESTO_PERMISSIONS } from './shared/permissions.js';
import { createLocationSchema, setCapabilitySchema, updateLocationSettingsSchema } from './tenant/schemas.js';
import {
    createLocationCommand,
    listLocations,
    loadLocationForActor,
    requirePermission,
    resolveRestoActor,
    setLocationCapabilityCommand,
    toLocationDto,
    updateLocationSettingsCommand,
    type RestoActor,
} from './tenant/service.js';

export type RestoRouterDeps = {
    db: any;
    authUser: (c: Context) => Promise<AppUser | null>;
    /** Avisado tras cada commit con eventos para publicar sin esperar el intervalo. */
    onEventsCommitted?: () => void;
    /** Solo para pruebas; por defecto, la integración del Core. */
    mercadoPago?: MercadoPagoGateway;
    /** Solo para pruebas; por defecto, la API real de Uber Direct. */
    uberDirect?: UberDirectGateway;
    /** Solo para pruebas; por defecto, la API real de OpenFactura. */
    openFactura?: OpenFacturaGateway;
    /** Solo para pruebas; por defecto, la API real de WhatsApp. */
    whatsapp?: WhatsappGateway;
    channels?: ChannelGateways;
    /** Correo del Core. Sin él, no se ofrece enviar boletas por correo. */
    sendMail?: SendReceiptMail;
    /** Solo para pruebas; por defecto, la IA del Core si está configurada. `null` la apaga. */
    ai?: RestoAi | null;
    /** Suscripción del negocio en el Core. */
    loadSubscription: LoadRestoSubscription;
};

const terminalIdSchema = z.object({ terminalId: z.string().trim().min(1).max(80) });

export function createRestoRouter(deps: RestoRouterDeps) {
    const app = new Hono();
    const gateway = deps.mercadoPago ?? mercadoPagoGateway;
    const uber = deps.uberDirect ?? uberDirectGateway;
    const fiscal = deps.openFactura ?? openFacturaGateway;

    app.use('*', async (c, next) => {
        const correlationId = resolveCorrelationId(c.req.header('x-correlation-id'));
        c.set('correlationId' as never, correlationId as never);
        c.header('X-Correlation-Id', correlationId);
        await next();
    });

    app.onError((error, c) => {
        const { status, body } = resolveErrorResponse(error);
        if (status >= 500) console.error('[resto] error no controlado', error);
        return c.json(body, status as 400);
    });

    async function requireUser(c: Context): Promise<AppUser> {
        const user = await deps.authUser(c);
        if (!user) throw new DomainError('unauthenticated', 'Inicia sesión para continuar.');
        return user;
    }

    /** Tras el commit: publica los eventos y vence en Mercado Pago los enlaces anulados. */
    function afterCommit(events: Array<{ type: string; aggregateId: string }>): void {
        if (events.length === 0) return;
        deps.onEventsCommitted?.();
        const cancelled = events.filter((event) => event.type === 'payment.link_cancelled').map((event) => event.aggregateId);
        if (cancelled.length > 0) void expireCancelledLinks(deps.db, gateway, cancelled);
    }

    /** Ejecuta un command con idempotencia opcional y actor bloqueado en la transacción. */
    async function runCommand<T>(
        c: Context,
        input: { scope: string; request: unknown; status?: number },
        execute: (tx: any, actor: RestoActor) => Promise<{ value: T; events: DomainEventEnvelope[] }>,
    ) {
        const outcome = await executeCommand(c, input, execute);
        return c.json(outcome.body, outcome.status as 200);
    }

    async function executeCommand<T>(
        c: Context,
        input: { scope: string; request: unknown; status?: number },
        execute: (tx: any, actor: RestoActor) => Promise<{ value: T; events: DomainEventEnvelope[] }>,
    ) {
        const user = await requireUser(c);
        const key = normalizeIdempotencyKey(c.req.header('idempotency-key'));
        const pin = c.req.header('x-approval-pin');
        const approve = pin ? await approvalActor(deps.db, await resolveRestoActor(deps.db, user.id), pin) : null;
        let events: DomainEventEnvelope[] = [];
        const outcome = await runIdempotentCommand(deps.db, {
            scope: `resto:${user.id}:${input.scope}`,
            key,
            request: input.request,
        }, async (tx) => {
            const own = await resolveRestoActor(tx, user.id, { lock: true });
            const result = await execute(tx, approve ? approve(own) : own);
            events = result.events;
            return { status: input.status ?? 200, body: { ok: true as const, data: result.value } };
        });
        afterCommit(events);
        if (outcome.replayed) c.header('Idempotent-Replayed', 'true');
        return outcome;
    }

    const ai = deps.ai === undefined ? defaultRestoAi() : deps.ai;
    const kit: RestoRouteKit = {
        db: deps.db,
        readActor: async (c) => resolveRestoActor(deps.db, (await requireUser(c)).id),
        runCommand,
        afterCommit,
    };
    registerInventoryRoutes(app, kit, ai);
    registerAiRoutes(app, kit, ai);
    registerTeamRoutes(app, kit, deps.loadSubscription);
    registerKioskRoutes(app, kit, gateway);
    registerOpenRoutes(app, kit);
    registerChannelRoutes(app, kit, deps.channels ?? channelGateways);
    registerCustomerRoutes(app, kit, deps.sendMail);
    registerFinanceRoutes(app, kit);
    registerMessagingRoutes(app, kit, deps.whatsapp ?? whatsappGateway);

    // ── Público (sin sesión) ──────────────────────────────────────────────────

    const slugParam = z.string().trim().toLowerCase().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/).max(60);

    app.get('/public/menus/:slug', async (c) => {
        const slug = slugParam.safeParse(c.req.param('slug'));
        if (!slug.success) throw new DomainError('not_found', 'No encontramos este menú.');
        const menu = await getPublicMenu(deps.db, slug.data);
        c.header('Cache-Control', 'public, max-age=30, stale-while-revalidate=60');
        return c.json({ ok: true, data: menu });
    });

    const publicBase = (c: Context) => ({
        correlationId: c.get('correlationId' as never) as string,
        causationId: resolveCausationId(c.req.header('x-causation-id')),
    });

    // Mesa por QR (Fase 3). Sin sesión: el token del QR es la credencial.
    const tokenParam = (value: string | undefined, message: string) => {
        if (!value || !PUBLIC_TOKEN_RE.test(value)) throw new DomainError('not_found', message);
        return value;
    };

    app.get('/public/tables/:token', async (c) => {
        const token = tokenParam(c.req.param('token'), 'Este código QR no está activo. Pide ayuda al personal.');
        c.header('Cache-Control', 'no-store');
        return c.json({ ok: true, data: await getPublicTable(deps.db, token) });
    });

    // Holgado a propósito: todo el salón comparte la IP del WiFi del local.
    // El freno por mesa es MAX_PENDING_ORDERS_PER_TABLE.
    app.post('/public/tables/:token/orders', rateLimit({ name: 'resto-table-order', limit: 40, windowMs: 60_000 }), async (c) => {
        const token = tokenParam(c.req.param('token'), 'Este código QR no está activo. Pide ayuda al personal.');
        const key = normalizeIdempotencyKey(c.req.header('idempotency-key'));
        if (!key) throw new DomainError('validation', 'Falta Idempotency-Key.');
        const input = parseBody(placeTableOrderSchema, await readJson(c));
        let emitted = 0;
        const outcome = await runIdempotentCommand(deps.db, {
            scope: `resto:public:${token}:PlaceTableOrder`,
            key,
            request: input,
        }, async (tx) => {
            const result = await placeTableOrderCommand(tx, token, input, {
                correlationId: c.get('correlationId' as never) as string,
                causationId: resolveCausationId(c.req.header('x-causation-id')),
            });
            emitted = result.events.length;
            return { status: 201, body: { ok: true as const, data: result.value } };
        });
        if (emitted > 0) deps.onEventsCommitted?.();
        if (outcome.replayed) c.header('Idempotent-Replayed', 'true');
        return c.json(outcome.body, outcome.status as 201);
    });

    app.get('/public/orders/:trackingToken', async (c) => {
        const token = tokenParam(c.req.param('trackingToken'), 'No encontramos este pedido.');
        c.header('Cache-Control', 'no-store');
        const order = await getPublicOrder(deps.db, token);
        if (order.delivery) {
            // Sin esperar a Uber: si hay novedades, aparecen en la siguiente consulta del cliente.
            void refreshStaleDelivery(deps.db, uber, token, publicBase(c).correlationId).then(afterCommit)
                .catch((error: unknown) => console.warn('[resto] no se pudo releer un reparto en Uber Direct', error));
        }
        return c.json({ ok: true, data: order });
    });

    // Delivery (Fase 6). Cada cotización consulta a Uber con la cuenta del local, que tiene un límite de consultas.
    app.post('/public/menus/:slug/delivery/quote', rateLimit({ name: 'resto-delivery-quote', limit: 10, windowMs: 60_000 }), async (c) => {
        const slug = slugParam.safeParse(c.req.param('slug'));
        if (!slug.success) throw new DomainError('not_found', 'No encontramos este menú.');
        const input = parseBody(deliveryQuoteSchema, await readJson(c));
        c.header('Cache-Control', 'no-store');
        return c.json({ ok: true, data: await quotePublicDelivery(deps.db, uber, slug.data, input) }, 201);
    });

    app.post('/public/menus/:slug/delivery/orders', rateLimit({ name: 'resto-delivery-order', limit: 10, windowMs: 60_000 }), async (c) => {
        const slug = slugParam.safeParse(c.req.param('slug'));
        if (!slug.success) throw new DomainError('not_found', 'No encontramos este menú.');
        requireIdempotencyKey(c);
        const input = parseBody(placeDeliveryOrderSchema, await readJson(c));
        let events: DomainEventEnvelope[] = [];
        const outcome = await runIdempotentCommand(deps.db, {
            // La cotización es única por cliente: dos personas no comparten clave.
            scope: `resto:public:${input.quoteId}:PlaceDeliveryOrder`,
            key: normalizeIdempotencyKey(c.req.header('idempotency-key')),
            request: input,
        }, async (tx) => {
            const result = await placeDeliveryOrderCommand(tx, slug.data, input, publicBase(c));
            events = result.events;
            return { status: 201, body: { ok: true as const, data: result.value } };
        });
        afterCommit(events);
        if (outcome.replayed) c.header('Idempotent-Replayed', 'true');
        return c.json(outcome.body, outcome.status as 201);
    });

    // El teléfono del cliente (Fase 10).
    app.get('/public/orders/:trackingToken/bill', async (c) => {
        const token = tokenParam(c.req.param('trackingToken'), 'No encontramos esta cuenta.');
        const guestKey = c.req.query('guest') ?? null;
        c.header('Cache-Control', 'no-store');
        return c.json({ ok: true, data: await getGuestBill(deps.db, token, guestKey && PUBLIC_TOKEN_RE.test(guestKey) ? guestKey : null) });
    });

    /** Al volver de Mercado Pago: confirma el pago aunque la notificación aún no llegue. */
    app.post('/public/orders/:trackingToken/payment-sync', rateLimit({ name: 'resto-guest-sync', limit: 30, windowMs: 60_000 }), async (c) => {
        const token = tokenParam(c.req.param('trackingToken'), 'No encontramos esta cuenta.');
        const { orders, location } = await loadGuestAccount(deps.db, token);
        afterCommit(await syncPendingLinks(deps.db, gateway, location.id, orders.map((order) => order.id), correlationOf(c)));
        c.header('Cache-Control', 'no-store');
        return c.json({ ok: true, data: await getPublicOrder(deps.db, token) });
    });

    /** El cliente paga su cuenta o su parte. Responde el enlace de Mercado Pago, o el pedido ya pagado. */
    app.post('/public/orders/:trackingToken/payment-link', rateLimit({ name: 'resto-guest-payment', limit: 40, windowMs: 60_000 }), async (c) => {
        const token = tokenParam(c.req.param('trackingToken'), 'No encontramos este pedido.');
        const input = parseBody(guestPaymentSchema, await readJson(c));
        const { orders, location } = await loadGuestAccount(deps.db, token);
        // Si ya pagó y la notificación no llegó, se descubre aquí y no se cobra otra vez.
        afterCommit(await syncPendingLinks(deps.db, gateway, location.id, orders.map((order) => order.id), correlationOf(c)));
        c.header('Cache-Control', 'no-store');
        const current = await getPublicOrder(deps.db, token);
        if (current.payment?.status === 'paid' && !current.tableName) return c.json({ ok: true, data: { checkoutUrl: null, amountMinor: 0, order: current } });
        const result = await deps.db.transaction((tx: any) => requestGuestPaymentCommand(tx, token, input, publicBase(c)));
        afterCommit(result.events);
        await ensureCheckoutUrl(deps.db, gateway, result.value.paymentId);
        const payment = await paymentView(deps.db, result.value.paymentId);
        return c.json({ ok: true, data: { checkoutUrl: payment.checkoutUrl, amountMinor: payment.amountMinor + payment.tipMinor, order: current } }, 201);
    });

    app.post('/public/tables/:token/calls', rateLimit({ name: 'resto-table-call', limit: 20, windowMs: 60_000 }), async (c) => {
        const token = tokenParam(c.req.param('token'), 'Este código QR no está activo. Pide ayuda al personal.');
        const input = parseBody(tableCallSchema, await readJson(c));
        const result = await deps.db.transaction((tx: any) => callFromTableCommand(tx, token, input, publicBase(c)));
        afterCommit(result.events);
        return c.json({ ok: true, data: { kind: result.value.kind, createdAt: result.value.createdAt } }, 201);
    });

    app.get('/public/menus/:slug/pickup/slots', async (c) => {
        const slug = slugParam.safeParse(c.req.param('slug'));
        if (!slug.success) throw new DomainError('not_found', 'No encontramos este menú.');
        c.header('Cache-Control', 'no-store');
        return c.json({ ok: true, data: await getPickupSlots(deps.db, slug.data) });
    });

    app.post('/public/menus/:slug/pickup/orders', rateLimit({ name: 'resto-pickup-order', limit: 10, windowMs: 60_000 }), async (c) => {
        const slug = slugParam.safeParse(c.req.param('slug'));
        if (!slug.success) throw new DomainError('not_found', 'No encontramos este menú.');
        requireIdempotencyKey(c);
        const input = parseBody(placePickupOrderSchema, await readJson(c));
        let events: DomainEventEnvelope[] = [];
        const outcome = await runIdempotentCommand(deps.db, {
            scope: `resto:public:${slug.data}:PlacePickupOrder`,
            key: normalizeIdempotencyKey(c.req.header('idempotency-key')),
            request: input,
        }, async (tx) => {
            const result = await placePickupOrderCommand(tx, slug.data, input, publicBase(c));
            events = result.events;
            return { status: 201, body: { ok: true as const, data: result.value } };
        });
        afterCommit(events);
        if (outcome.replayed) c.header('Idempotent-Replayed', 'true');
        return c.json(outcome.body, outcome.status as 201);
    });

    /** Aviso de Uber Direct, firmado con la clave que Uber le dio al negocio. */
    app.post('/public/uber-direct/webhook/:accountId', async (c) => {
        const accountId = uuidSchema.safeParse(c.req.param('accountId'));
        const account = accountId.success ? await getUberDirectAccount(deps.db, accountId.data) : null;
        const rawBody = await c.req.text();
        const signature = c.req.header('x-uber-signature') ?? c.req.header('x-postmates-signature');
        if (!account?.webhookSigningKey || !verifyUberDirectSignature(rawBody, signature, account.webhookSigningKey)) {
            throw new DomainError('unauthenticated', 'Firma de webhook inválida o ausente.');
        }
        const notification = parseUberDirectNotification(rawBody);
        // Si falla la lectura responde 500 y Uber reintenta.
        if (notification) afterCommit(await handleUberDirectNotification(deps.db, uber, account, notification, publicBase(c).correlationId));
        return c.json({ ok: true });
    });

    // ── Lecturas ──────────────────────────────────────────────────────────────

    app.get('/context', async (c) => {
        const user = await requireUser(c);
        const actor = await resolveRestoActor(deps.db, user.id);
        const locations = (await listLocations(deps.db, actor)).map(toLocationDto);
        return c.json({
            ok: true,
            data: {
                user: { id: user.id, name: user.name, email: user.email },
                business: { id: actor.businessId, name: actor.businessName, isPersonal: actor.isPersonalBusiness },
                role: actor.role,
                permissions: actor.permissions,
                /** Alguien puede autorizar con su clave lo que esta persona no puede hacer sola. */
                approvals: (await getApprovals(deps.db, actor)).people.length > 0,
                locations,
                catalog: { permissions: RESTO_PERMISSIONS, flags: RESTO_FLAGS },
            },
        });
    });

    // Clave para autorizar: es de cada persona que administra, no del local.
    app.get('/approvals', async (c) => {
        c.header('Cache-Control', 'no-store');
        return c.json({ ok: true, data: await getApprovals(deps.db, await kit.readActor(c)) });
    });
    // Sin idempotencia a propósito: su registro guardaría una huella de la clave.
    app.put('/approvals', rateLimit({ name: 'resto-approval-pin', limit: 10, windowMs: 60_000 }), async (c) => {
        const { pin } = parseBody(pinSchema, await readJson(c));
        const actor = await kit.readActor(c);
        await deps.db.transaction((tx: any) => setPinCommand(tx, actor, pin));
        return c.json({ ok: true, data: await getApprovals(deps.db, actor) });
    });
    app.delete('/approvals', async (c) => {
        const actor = await kit.readActor(c);
        await clearPinCommand(deps.db, actor);
        return c.json({ ok: true, data: await getApprovals(deps.db, actor) });
    });

    app.get('/plan', async (c) => {
        const user = await requireUser(c);
        const actor = await resolveRestoActor(deps.db, user.id);
        c.header('Cache-Control', 'no-store');
        return c.json({ ok: true, data: await getRestoPlan(actor, deps.loadSubscription) });
    });

    app.get('/locations', async (c) => {
        const user = await requireUser(c);
        const actor = await resolveRestoActor(deps.db, user.id);
        const rows = await listLocations(deps.db, actor);
        return c.json({ ok: true, data: rows.map(toLocationDto) });
    });

    app.get('/locations/:locationId', async (c) => {
        const user = await requireUser(c);
        const actor = await resolveRestoActor(deps.db, user.id);
        const row = await loadLocationForActor(deps.db, actor, parseUuid(c.req.param('locationId'), 'Local'));
        return c.json({ ok: true, data: toLocationDto(row) });
    });

    // ── Commands (Tenant) ─────────────────────────────────────────────────────

    app.post('/locations', async (c) => {
        const raw = await readJson(c);
        const input = parseBody(createLocationSchema, raw);
        return runCommand(c, { scope: 'CreateLocation', request: input, status: 201 }, (tx, actor) =>
            createLocationCommand(tx, actor, commandContext(c, actor, null), input));
    });

    app.patch('/locations/:locationId/settings', async (c) => {
        const locationId = parseUuid(c.req.param('locationId'), 'Local');
        const input = parseBody(updateLocationSettingsSchema, await readJson(c));
        return runCommand(c, { scope: `UpdateLocationSettings:${locationId}`, request: input }, (tx, actor) =>
            updateLocationSettingsCommand(tx, actor, commandContext(c, actor, locationId), locationId, input));
    });

    app.post('/locations/:locationId/capabilities', async (c) => {
        const locationId = parseUuid(c.req.param('locationId'), 'Local');
        const input = parseBody(setCapabilitySchema, await readJson(c));
        return runCommand(c, { scope: `SetCapability:${locationId}`, request: input }, (tx, actor) =>
            setLocationCapabilityCommand(tx, actor, commandContext(c, actor, locationId), locationId, input));
    });

    // ── Catalog (T3) ──────────────────────────────────────────────────────────
    // Datos a nivel Business; se opera desde un local, que define moneda,
    // precio y disponibilidad, y cuyo flag `catalog` habilita el módulo.

    app.get('/locations/:locationId/catalog', async (c) => {
        const user = await requireUser(c);
        const actor = await resolveRestoActor(deps.db, user.id);
        const location = await loadCatalogLocation(deps.db, actor, parseUuid(c.req.param('locationId'), 'Local'));
        return c.json({ ok: true, data: await getLocationCatalog(deps.db, actor, location) });
    });

    app.post('/locations/:locationId/categories', async (c) => {
        const locationId = parseUuid(c.req.param('locationId'), 'Local');
        const input = parseBody(createCategorySchema, await readJson(c));
        return runCommand(c, { scope: `CreateCategory:${locationId}`, request: input, status: 201 }, async (tx, actor) => {
            const location = await loadCatalogLocation(tx, actor, locationId);
            return createCategoryCommand(tx, actor, commandContext(c, actor, locationId), location, input);
        });
    });

    app.patch('/locations/:locationId/categories/:categoryId', async (c) => {
        const locationId = parseUuid(c.req.param('locationId'), 'Local');
        const categoryId = parseUuid(c.req.param('categoryId'), 'Categoría');
        const input = parseBody(updateCategorySchema, await readJson(c));
        return runCommand(c, { scope: `UpdateCategory:${categoryId}`, request: input }, async (tx, actor) => {
            const location = await loadCatalogLocation(tx, actor, locationId);
            return updateCategoryCommand(tx, actor, commandContext(c, actor, locationId), location, categoryId, input);
        });
    });

    app.post('/locations/:locationId/categories/:categoryId/archive', async (c) => {
        const locationId = parseUuid(c.req.param('locationId'), 'Local');
        const categoryId = parseUuid(c.req.param('categoryId'), 'Categoría');
        const input = parseBody(versionOnlySchema, await readJson(c));
        return runCommand(c, { scope: `ArchiveCategory:${categoryId}`, request: input }, async (tx, actor) => {
            const location = await loadCatalogLocation(tx, actor, locationId);
            return archiveCategoryCommand(tx, actor, commandContext(c, actor, locationId), location, categoryId, input);
        });
    });

    /** Estaciones y precios por horario: crear, cambiar (con `:id`) y borrar responden la lista completa. */
    const catalogCommand = <T,>(method: string, path: string, scope: string, schema: z.ZodType<T>, run: (tx: any, actor: RestoActor, context: ReturnType<typeof commandContext>, location: Awaited<ReturnType<typeof loadCatalogLocation>>, id: string | null, input: T) => Promise<{ value: unknown; events: DomainEventEnvelope[] }>) =>
        app.on(method, `/locations/:locationId/${path}`, async (c) => {
            const locationId = parseUuid(c.req.param('locationId'), 'Local');
            const id = path.includes(':id') ? parseUuid(c.req.param('id'), 'Registro') : null;
            const input = parseBody(schema, method === 'DELETE' ? {} : await readJson(c));
            return runCommand(c, { scope: `${scope}:${id ?? locationId}`, request: input }, async (tx, actor) =>
                run(tx, actor, commandContext(c, actor, locationId), await loadCatalogLocation(tx, actor, locationId), id, input));
        });
    catalogCommand('POST', 'stations', 'CreateStation', saveStationSchema, saveStationCommand);
    catalogCommand('PATCH', 'stations/:id', 'UpdateStation', saveStationSchema, saveStationCommand);
    catalogCommand('DELETE', 'stations/:id', 'DeleteStation', z.object({}), (tx, actor, context, location, id) => deleteStationCommand(tx, actor, context, location, id!));
    catalogCommand('POST', 'price-rules', 'CreatePriceRule', savePriceRuleSchema, savePriceRuleCommand);
    catalogCommand('PUT', 'price-rules/:id', 'UpdatePriceRule', savePriceRuleSchema, savePriceRuleCommand);
    catalogCommand('DELETE', 'price-rules/:id', 'DeletePriceRule', z.object({}), (tx, actor, context, location, id) => deletePriceRuleCommand(tx, actor, context, location, id!));

    app.get('/locations/:locationId/price-rules', async (c) => {
        const user = await requireUser(c);
        const actor = await resolveRestoActor(deps.db, user.id);
        const location = await loadCatalogLocation(deps.db, actor, parseUuid(c.req.param('locationId'), 'Local'));
        c.header('Cache-Control', 'no-store');
        return c.json({ ok: true, data: await listPriceRules(deps.db, location) });
    });

    app.post('/locations/:locationId/products', async (c) => {
        const locationId = parseUuid(c.req.param('locationId'), 'Local');
        const input = parseBody(createProductSchema, await readJson(c));
        return runCommand(c, { scope: `CreateProduct:${locationId}`, request: input, status: 201 }, async (tx, actor) => {
            const location = await loadCatalogLocation(tx, actor, locationId);
            return createProductCommand(tx, actor, commandContext(c, actor, locationId), location, input);
        });
    });

    app.patch('/locations/:locationId/products/:productId', async (c) => {
        const locationId = parseUuid(c.req.param('locationId'), 'Local');
        const productId = parseUuid(c.req.param('productId'), 'Producto');
        const input = parseBody(updateProductSchema, await readJson(c));
        return runCommand(c, { scope: `UpdateProduct:${productId}`, request: input }, async (tx, actor) => {
            const location = await loadCatalogLocation(tx, actor, locationId);
            return updateProductCommand(tx, actor, commandContext(c, actor, locationId), location, productId, input);
        });
    });

    const statusRoutes = [
        ['publish', 'published', 'PublishProduct'],
        ['unpublish', 'draft', 'UnpublishProduct'],
        ['archive', 'archived', 'ArchiveProduct'],
    ] as const;
    for (const [path, target, scope] of statusRoutes) {
        app.post(`/locations/:locationId/products/:productId/${path}`, async (c) => {
            const locationId = parseUuid(c.req.param('locationId'), 'Local');
            const productId = parseUuid(c.req.param('productId'), 'Producto');
            const input = parseBody(versionOnlySchema, await readJson(c));
            return runCommand(c, { scope: `${scope}:${productId}`, request: input }, async (tx, actor) => {
                const location = await loadCatalogLocation(tx, actor, locationId);
                return changeProductStatusCommand(tx, actor, commandContext(c, actor, locationId), location, productId, target, input);
            });
        });
    }

    app.put('/locations/:locationId/products/:productId/offer', async (c) => {
        const locationId = parseUuid(c.req.param('locationId'), 'Local');
        const productId = parseUuid(c.req.param('productId'), 'Producto');
        const input = parseBody(setOfferSchema, await readJson(c));
        return runCommand(c, { scope: `SetOffer:${productId}:${locationId}`, request: input }, async (tx, actor) => {
            const location = await loadCatalogLocation(tx, actor, locationId);
            return setOfferCommand(tx, actor, commandContext(c, actor, locationId), location, productId, input);
        });
    });

    app.put('/locations/:locationId/products/:productId/availability', async (c) => {
        const locationId = parseUuid(c.req.param('locationId'), 'Local');
        const productId = parseUuid(c.req.param('productId'), 'Producto');
        const input = parseBody(setAvailabilitySchema, await readJson(c));
        return runCommand(c, { scope: `SetAvailability:${productId}:${locationId}`, request: input }, async (tx, actor) => {
            const location = await loadCatalogLocation(tx, actor, locationId);
            return setAvailabilityCommand(tx, actor, commandContext(c, actor, locationId), location, productId, input);
        });
    });

    app.put('/locations/:locationId/products/:productId/modifiers', async (c) => {
        const locationId = parseUuid(c.req.param('locationId'), 'Local');
        const productId = parseUuid(c.req.param('productId'), 'Producto');
        const input = parseBody(setModifiersSchema, await readJson(c));
        return runCommand(c, { scope: `SetModifiers:${productId}`, request: input }, async (tx, actor) => {
            const location = await loadCatalogLocation(tx, actor, locationId);
            return setModifiersCommand(tx, actor, commandContext(c, actor, locationId), location, productId, input);
        });
    });

    // ── Mesas y pedidos (Fase 3) ──────────────────────────────────────────────

    async function readOrderingLocation(c: Context) {
        const user = await requireUser(c);
        const actor = await resolveRestoActor(deps.db, user.id);
        return loadOrderingLocation(deps.db, actor, parseUuid(c.req.param('locationId'), 'Local'));
    }

    app.get('/locations/:locationId/tables', async (c) => {
        const location = await readOrderingLocation(c);
        return c.json({ ok: true, data: await listTables(deps.db, location) });
    });

    app.post('/locations/:locationId/tables', async (c) => {
        const locationId = parseUuid(c.req.param('locationId'), 'Local');
        const input = parseBody(createTableSchema, await readJson(c));
        return runCommand(c, { scope: `CreateTable:${locationId}`, request: input, status: 201 }, async (tx, actor) => {
            const location = await loadOrderingLocation(tx, actor, locationId);
            return createTableCommand(tx, actor, commandContext(c, actor, locationId), location, input);
        });
    });

    app.post('/locations/:locationId/tables/batch', async (c) => {
        const locationId = parseUuid(c.req.param('locationId'), 'Local');
        const input = parseBody(createTablesBatchSchema, await readJson(c));
        return runCommand(c, { scope: `CreateTablesBatch:${locationId}`, request: input, status: 201 }, async (tx, actor) => {
            const location = await loadOrderingLocation(tx, actor, locationId);
            return createTablesBatchCommand(tx, actor, commandContext(c, actor, locationId), location, input);
        });
    });

    app.patch('/locations/:locationId/tables/:tableId', async (c) => {
        const locationId = parseUuid(c.req.param('locationId'), 'Local');
        const tableId = parseUuid(c.req.param('tableId'), 'Mesa');
        const input = parseBody(updateTableSchema, await readJson(c));
        return runCommand(c, { scope: `UpdateTable:${tableId}`, request: input }, async (tx, actor) => {
            const location = await loadOrderingLocation(tx, actor, locationId);
            return updateTableCommand(tx, actor, commandContext(c, actor, locationId), location, tableId, input);
        });
    });

    app.put('/locations/:locationId/floor', async (c) => {
        const locationId = parseUuid(c.req.param('locationId'), 'Local');
        const input = parseBody(arrangeTablesSchema, await readJson(c));
        return runCommand(c, { scope: `ArrangeTables:${locationId}`, request: input }, async (tx, actor) =>
            arrangeTablesCommand(tx, actor, commandContext(c, actor, locationId), await loadOrderingLocation(tx, actor, locationId), input));
    });

    const tableActions = [
        ['archive', 'ArchiveTable', archiveTableCommand],
        ['regenerate-qr', 'RegenerateTableQr', regenerateTableQrCommand],
    ] as const;
    for (const [path, scope, command] of tableActions) {
        app.post(`/locations/:locationId/tables/:tableId/${path}`, async (c) => {
            const locationId = parseUuid(c.req.param('locationId'), 'Local');
            const tableId = parseUuid(c.req.param('tableId'), 'Mesa');
            const input = parseBody(tableVersionSchema, await readJson(c));
            return runCommand(c, { scope: `${scope}:${tableId}`, request: input }, async (tx, actor) => {
                const location = await loadOrderingLocation(tx, actor, locationId);
                return (command as typeof regenerateTableQrCommand)(tx, actor, commandContext(c, actor, locationId), location, tableId, input) as any;
            });
        });
    }

    app.post('/locations/:locationId/tables/:tableId/close', async (c) => {
        const locationId = parseUuid(c.req.param('locationId'), 'Local');
        const tableId = parseUuid(c.req.param('tableId'), 'Mesa');
        const input = parseBody(closeTableSchema, await readJson(c));
        return runCommand(c, { scope: `CloseTable:${tableId}`, request: input }, async (tx, actor) => {
            const location = await loadOrderingLocation(tx, actor, locationId);
            return closeTableCommand(tx, actor, commandContext(c, actor, locationId), location, tableId, input);
        });
    });

    app.post('/locations/:locationId/tables/:tableId/move', async (c) => {
        const locationId = parseUuid(c.req.param('locationId'), 'Local');
        const tableId = parseUuid(c.req.param('tableId'), 'Mesa');
        const input = parseBody(moveTableSchema, await readJson(c));
        return runCommand(c, { scope: `MoveTableOrders:${tableId}`, request: input }, async (tx, actor) => {
            const location = await loadOrderingLocation(tx, actor, locationId);
            return moveTableOrdersCommand(tx, actor, commandContext(c, actor, locationId), location, tableId, input);
        });
    });

    /** Pedido que toma el equipo, en mostrador o en la mesa. */
    app.post('/locations/:locationId/orders', async (c) => {
        const locationId = parseUuid(c.req.param('locationId'), 'Local');
        requireIdempotencyKey(c);
        const input = parseBody(placeStaffOrderSchema, await readJson(c));
        return runCommand(c, { scope: `PlaceStaffOrder:${locationId}`, request: input, status: 201 }, async (tx, actor) => {
            const location = await loadOrderingLocation(tx, actor, locationId, { forUpdate: true });
            // Va en cabecera: el reintento debe ser idéntico al primer envío para no duplicar el pedido.
            const note = lateOrderNote(input.note, c.req.header('x-taken-at'), location.timezone);
            return placeStaffOrderCommand(tx, actor, commandContext(c, actor, locationId), location, { ...input, note });
        });
    });

    app.post('/locations/:locationId/orders/discount', async (c) => {
        const locationId = parseUuid(c.req.param('locationId'), 'Local');
        const input = parseBody(discountOrdersSchema, await readJson(c));
        return runCommand(c, { scope: `DiscountOrders:${locationId}`, request: input }, async (tx, actor) => {
            const location = await loadOrderingLocation(tx, actor, locationId);
            return discountOrdersCommand(tx, actor, commandContext(c, actor, locationId), location, input);
        });
    });

    app.get('/locations/:locationId/orders', async (c) => {
        const location = await readOrderingLocation(c);
        return c.json({ ok: true, data: await listOrders(deps.db, location) });
    });

    const orderActions = [
        ['accept', 'AcceptOrder', orderVersionSchema, acceptOrderCommand],
        ['ready', 'MarkOrderReady', orderVersionSchema, markOrderReadyCommand],
        ['recall', 'RecallOrder', orderVersionSchema, recallOrderCommand],
        ['serve', 'ServeOrder', orderVersionSchema, serveOrderCommand],
        ['close', 'CloseOrder', closeOrderSchema, closeOrderCommand],
        ['cancel', 'CancelOrder', cancelOrderSchema, cancelOrderCommand],
        ['fire', 'FireOrder', z.object({}), fireOrderCommand],
        ['prep', 'UpdatePrep', prepSchema, updatePrepCommand],
    ] as const;
    for (const [path, scope, schema, command] of orderActions) {
        app.post(`/locations/:locationId/orders/:orderId/${path}`, async (c) => {
            const locationId = parseUuid(c.req.param('locationId'), 'Local');
            const orderId = parseUuid(c.req.param('orderId'), 'Pedido');
            const input = parseBody(schema, await readJson(c));
            return runCommand(c, { scope: `${scope}:${orderId}`, request: input }, async (tx, actor) => {
                const location = await loadOrderingLocation(tx, actor, locationId);
                return (command as typeof cancelOrderCommand)(tx, actor, commandContext(c, actor, locationId), location, orderId, input as any);
            });
        });
    }

    // ── Caja y cobros (Fase 5) ────────────────────────────────────────────────

    async function readSettlement(c: Context) {
        const user = await requireUser(c);
        const actor = await resolveRestoActor(deps.db, user.id);
        const location = await loadSettlementLocation(deps.db, actor, parseUuid(c.req.param('locationId'), 'Local'));
        return { actor, location };
    }


    app.get('/locations/:locationId/till', async (c) => {
        const { actor, location } = await readSettlement(c);
        c.header('Cache-Control', 'no-store');
        return c.json({ ok: true, data: await getTill(deps.db, actor, location) });
    });

    app.get('/locations/:locationId/reports/sales', async (c) => {
        const { actor, location } = await readSettlement(c);
        const today = localDate(location.timezone);
        const range = parseBody(reportRangeSchema, { from: c.req.query('from') ?? today, to: c.req.query('to') ?? today });
        c.header('Cache-Control', 'no-store');
        return c.json({ ok: true, data: await getSalesReport(deps.db, actor, location, range) });
    });

    app.get('/locations/:locationId/reports/month', async (c) => {
        const { actor, location } = await readSettlement(c);
        c.header('Cache-Control', 'no-store');
        return c.json({ ok: true, data: await getMonthInsights(deps.db, actor, location) });
    });

    app.get('/locations/:locationId/shifts', async (c) => {
        const { actor, location } = await readSettlement(c);
        return c.json({ ok: true, data: await listClosedShifts(deps.db, actor, location) });
    });

    app.post('/locations/:locationId/shifts/open', async (c) => {
        const locationId = parseUuid(c.req.param('locationId'), 'Local');
        requireIdempotencyKey(c);
        const input = parseBody(openShiftSchema, await readJson(c));
        return runCommand(c, { scope: `OpenShift:${locationId}`, request: input, status: 201 }, async (tx, actor) => {
            const location = await loadSettlementLocation(tx, actor, locationId);
            return openShiftCommand(tx, actor, commandContext(c, actor, locationId), location, input);
        });
    });

    app.post('/locations/:locationId/shifts/:shiftId/close', async (c) => {
        const locationId = parseUuid(c.req.param('locationId'), 'Local');
        const shiftId = parseUuid(c.req.param('shiftId'), 'Turno');
        requireIdempotencyKey(c);
        const input = parseBody(closeShiftSchema, await readJson(c));
        return runCommand(c, { scope: `CloseShift:${shiftId}`, request: input }, async (tx, actor) => {
            const location = await loadSettlementLocation(tx, actor, locationId);
            return closeShiftCommand(tx, actor, commandContext(c, actor, locationId), location, shiftId, input);
        });
    });

    app.post('/locations/:locationId/cash-movements', async (c) => {
        const locationId = parseUuid(c.req.param('locationId'), 'Local');
        requireIdempotencyKey(c);
        const input = parseBody(cashMovementSchema, await readJson(c));
        return runCommand(c, { scope: `RecordCashMovement:${locationId}`, request: input, status: 201 }, async (tx, actor) => {
            const location = await loadSettlementLocation(tx, actor, locationId);
            return recordCashMovementCommand(tx, actor, commandContext(c, actor, locationId), location, input);
        });
    });

    app.post('/locations/:locationId/payments', async (c) => {
        const locationId = parseUuid(c.req.param('locationId'), 'Local');
        requireIdempotencyKey(c);
        const input = parseBody(capturePaymentSchema, await readJson(c));
        const { location: current } = await readSettlement(c);
        // Si alguien acaba de pagar el enlace, el command verá el pedido ya pagado.
        afterCommit(await syncPendingLinks(deps.db, gateway, current.id, input.orderIds, correlationOf(c)));
        return runCommand(c, { scope: `CapturePayment:${locationId}`, request: input, status: 201 }, async (tx, actor) => {
            const location = await loadSettlementLocation(tx, actor, locationId);
            return capturePaymentCommand(tx, actor, commandContext(c, actor, locationId), location, input);
        });
    });

    /** Enlace o QR de Mercado Pago, con la cuenta del restaurante. */
    app.post('/locations/:locationId/payments/link', async (c) => {
        const locationId = parseUuid(c.req.param('locationId'), 'Local');
        requireIdempotencyKey(c);
        const input = parseBody(paymentLinkSchema, await readJson(c));
        const { location: current } = await readSettlement(c);
        afterCommit(await syncPendingLinks(deps.db, gateway, current.id, input.orderIds, correlationOf(c)));
        const outcome = await executeCommand(c, { scope: `RequestPaymentLink:${locationId}`, request: input, status: 201 }, async (tx, actor) => {
            const location = await loadSettlementLocation(tx, actor, locationId);
            return requestPaymentLinkCommand(tx, actor, commandContext(c, actor, locationId), location, input);
        });
        const { paymentId } = outcome.body.data;
        await ensureCheckoutUrl(deps.db, gateway, paymentId);
        return c.json({ ok: true, data: await paymentView(deps.db, paymentId) }, 201);
    });

    /** Terminales Point de la cuenta conectada. */
    app.get('/locations/:locationId/point/terminals', async (c) => {
        const { actor, location } = await readSettlement(c);
        requirePermission(actor, 'payments:capture');
        c.header('Cache-Control', 'no-store');
        return c.json({ ok: true, data: await listTerminals(deps.db, gateway, location.accountId) });
    });
    app.post('/locations/:locationId/point/terminals/activate', async (c) => {
        const { actor, location } = await readSettlement(c);
        requirePermission(actor, 'location:manage');
        const { terminalId } = parseBody(terminalIdSchema, await readJson(c));
        return c.json({ ok: true, data: await activateTerminal(deps.db, gateway, location.accountId, terminalId) });
    });
    app.post('/locations/:locationId/payments/terminal', async (c) => {
        const locationId = parseUuid(c.req.param('locationId'), 'Local');
        requireIdempotencyKey(c);
        const input = parseBody(terminalChargeSchema, await readJson(c));
        const { location: current } = await readSettlement(c);
        afterCommit(await syncPendingLinks(deps.db, gateway, current.id, input.orderIds, correlationOf(c)));
        const outcome = await executeCommand(c, { scope: `RequestTerminalPayment:${locationId}`, request: input, status: 201 }, async (tx, actor) => {
            const location = await loadSettlementLocation(tx, actor, locationId);
            return requestPaymentLinkCommand(tx, actor, commandContext(c, actor, locationId), location, input, input.terminalId);
        });
        const { paymentId } = outcome.body.data;
        await ensureCheckoutUrl(deps.db, gateway, paymentId);
        return c.json({ ok: true, data: await paymentView(deps.db, paymentId) }, 201);
    });
    /** Saca el cobro de la terminal. Si sigue pendiente, el cliente ya lo tiene en pantalla. */
    app.post('/locations/:locationId/payments/:paymentId/cancel', async (c) => {
        const { actor, location } = await readSettlement(c);
        requirePermission(actor, 'payments:capture');
        const paymentId = parseUuid(c.req.param('paymentId'), 'Cobro');
        const [payment] = await deps.db.select().from(restoPayments).where(and(eq(restoPayments.id, paymentId), eq(restoPayments.locationId, location.id))).limit(1);
        if (!payment) throw new DomainError('not_found', 'No encontramos ese cobro.');
        if (payment.status === 'pending') afterCommit(await cancelTerminalCharge(deps.db, gateway, payment, correlationOf(c)));
        return c.json({ ok: true, data: await paymentView(deps.db, paymentId) });
    });

    app.post('/locations/:locationId/payments/:paymentId/sync', async (c) => {
        const { actor, location } = await readSettlement(c);
        requirePermission(actor, 'payments:capture');
        const paymentId = parseUuid(c.req.param('paymentId'), 'Cobro');
        const [owned] = await deps.db.select({ id: restoPayments.id }).from(restoPayments)
            .where(and(eq(restoPayments.id, paymentId), eq(restoPayments.locationId, location.id))).limit(1);
        if (!owned) throw new DomainError('not_found', 'No encontramos ese cobro.');
        try {
            afterCommit(await syncPayment(deps.db, gateway, paymentId, correlationOf(c)));
        } catch (error) {
            // La consulta se repite sola; un fallo pasajero no debe interrumpir al cajero.
            console.warn('[resto] no se pudo consultar el cobro en Mercado Pago', paymentId, error);
        }
        return c.json({ ok: true, data: await paymentView(deps.db, paymentId) });
    });

    app.post('/locations/:locationId/payments/:paymentId/refund', async (c) => {
        const locationId = parseUuid(c.req.param('locationId'), 'Local');
        const paymentId = parseUuid(c.req.param('paymentId'), 'Cobro');
        requireIdempotencyKey(c);
        const input = parseBody(refundPaymentSchema, await readJson(c));
        return runCommand(c, { scope: `RefundPayment:${paymentId}`, request: input }, async (tx, actor) => {
            const location = await loadSettlementLocation(tx, actor, locationId);
            return refundPaymentCommand(tx, actor, commandContext(c, actor, locationId), location, paymentId, input);
        });
    });

    // ── Boleta electrónica (Fase 11) ──────────────────────────────────────────

    app.get('/locations/:locationId/fiscal/connection', async (c) => {
        const { actor, location } = await readSettlement(c);
        requirePermission(actor, 'location:manage');
        c.header('Cache-Control', 'no-store');
        return c.json({ ok: true, data: await getFiscalConnection(deps.db, location) });
    });

    app.put('/locations/:locationId/fiscal/connection', async (c) => {
        const { actor, location } = await readSettlement(c);
        await connectFiscal(deps.db, fiscal, actor, location, parseBody(connectFiscalSchema, await readJson(c)));
        return c.json({ ok: true, data: await getFiscalConnection(deps.db, location) });
    });

    app.patch('/locations/:locationId/fiscal/connection', async (c) => {
        const { actor, location } = await readSettlement(c);
        await updateFiscalSettings(deps.db, actor, parseBody(fiscalSettingsSchema, await readJson(c)).autoMethods);
        return c.json({ ok: true, data: await getFiscalConnection(deps.db, location) });
    });

    app.delete('/locations/:locationId/fiscal/connection', async (c) => {
        const { actor, location } = await readSettlement(c);
        await disconnectFiscal(deps.db, actor);
        return c.json({ ok: true, data: await getFiscalConnection(deps.db, location) });
    });

    app.get('/locations/:locationId/fiscal/issues', async (c) => {
        const { actor, location } = await readSettlement(c);
        requirePermission(actor, 'payments:capture');
        return c.json({ ok: true, data: await listFiscalIssues(deps.db, location) });
    });

    // Sin Idempotency-Key: cada cobro admite una sola boleta y lo garantiza la base.
    app.post('/locations/:locationId/payments/:paymentId/receipt', async (c) => {
        const { actor, location } = await readSettlement(c);
        const paymentId = parseUuid(c.req.param('paymentId'), 'Cobro');
        await deps.db.transaction((tx: any) => requestReceiptCommand(tx, actor, location, paymentId));
        return c.json({ ok: true, data: await paymentView(deps.db, paymentId) }, 201);
    });

    app.post('/locations/:locationId/fiscal/documents/:documentId/retry', async (c) => {
        const { actor, location } = await readSettlement(c);
        const documentId = parseUuid(c.req.param('documentId'), 'Documento');
        const { confirmedNotIssued } = parseBody(fiscalRetrySchema, await readJson(c));
        const paymentId = await deps.db.transaction((tx: any) => retryDocumentCommand(tx, actor, location, documentId, confirmedNotIssued));
        return c.json({ ok: true, data: await paymentView(deps.db, paymentId) });
    });

    app.post('/locations/:locationId/payments/:paymentId/receipt/email', rateLimit({ name: 'resto-receipt-email', limit: 20, windowMs: 60_000 }), async (c) => {
        const { actor, location } = await readSettlement(c);
        requirePermission(actor, 'payments:capture');
        const { email } = parseBody(receiptEmailSchema, await readJson(c));
        if (!deps.sendMail) throw new DomainError('precondition_failed', 'El envío de correos no está configurado.');
        await emailReceipt(deps.db, deps.sendMail, location, parseUuid(c.req.param('paymentId'), 'Cobro'), email);
        return c.json({ ok: true, data: { sent: true } });
    });

    app.get('/public/receipts/:token', async (c) => {
        const token = tokenParam(c.req.param('token'), 'No encontramos esta boleta.');
        c.header('Cache-Control', 'no-store');
        return c.json({ ok: true, data: await getPublicReceipt(deps.db, token) });
    });

    app.get('/public/receipts/:token/pdf', rateLimit({ name: 'resto-receipt-pdf', limit: 15, windowMs: 60_000 }), async (c) => {
        const token = tokenParam(c.req.param('token'), 'No encontramos esta boleta.');
        const { pdf, folio } = await getReceiptPdf(deps.db, fiscal, token);
        return new Response(new Uint8Array(pdf), {
            headers: {
                'Content-Type': 'application/pdf',
                'Content-Disposition': `inline; filename="boleta-${folio}.pdf"`,
                'Cache-Control': 'private, max-age=86400',
                'X-Content-Type-Options': 'nosniff',
            },
        });
    });

    // ── Llamados de mesa y avisos al teléfono del equipo (Fase 10) ────────────

    app.get('/locations/:locationId/calls', async (c) => {
        const location = await readOrderingLocation(c);
        c.header('Cache-Control', 'no-store');
        return c.json({ ok: true, data: await openCalls(deps.db, location.id) });
    });

    app.post('/locations/:locationId/tables/:tableId/calls/attend', async (c) => {
        const locationId = parseUuid(c.req.param('locationId'), 'Local');
        const tableId = parseUuid(c.req.param('tableId'), 'Mesa');
        return runCommand(c, { scope: `AttendCalls:${tableId}`, request: {} }, async (tx, actor) => {
            const location = await loadOrderingLocation(tx, actor, locationId);
            return attendCallsCommand(tx, actor, commandContext(c, actor, locationId), location, tableId);
        });
    });

    app.get('/push/key', async (c) => {
        await requireUser(c);
        return c.json({ ok: true, data: { key: pushPublicKey() } });
    });

    app.put('/locations/:locationId/push-devices', async (c) => {
        const user = await requireUser(c);
        const location = await readOrderingLocation(c);
        await saveDevice(deps.db, location.id, user.id, parseBody(pushDeviceSchema, await readJson(c)));
        return c.json({ ok: true, data: { enabled: true } });
    });

    app.delete('/push-devices', async (c) => {
        const user = await requireUser(c);
        await removeDevice(deps.db, user.id, parseBody(pushEndpointSchema, await readJson(c)).endpoint);
        return c.json({ ok: true, data: { enabled: false } });
    });

    // ── Delivery (Fase 6) ─────────────────────────────────────────────────────

    async function readDelivery(c: Context) {
        const user = await requireUser(c);
        const actor = await resolveRestoActor(deps.db, user.id);
        const location = await loadDeliveryLocation(deps.db, actor, parseUuid(c.req.param('locationId'), 'Local'));
        return { actor, location };
    }

    app.get('/locations/:locationId/delivery/connection', async (c) => {
        const { actor } = await readDelivery(c);
        c.header('Cache-Control', 'no-store');
        return c.json({ ok: true, data: await getDeliveryConnection(deps.db, actor) });
    });

    app.put('/locations/:locationId/delivery/connection', async (c) => {
        const { actor } = await readDelivery(c);
        await connectUberDirect(deps.db, uber, actor, parseBody(connectUberDirectSchema, await readJson(c)));
        return c.json({ ok: true, data: await getDeliveryConnection(deps.db, actor) });
    });

    app.put('/locations/:locationId/delivery/connection/webhook-key', async (c) => {
        const { actor } = await readDelivery(c);
        requirePermission(actor, 'location:manage');
        const { webhookSigningKey } = parseBody(webhookKeySchema, await readJson(c));
        await setUberDirectWebhookKey(deps.db, actor.businessId, webhookSigningKey);
        return c.json({ ok: true, data: await getDeliveryConnection(deps.db, actor) });
    });

    app.delete('/locations/:locationId/delivery/connection', async (c) => {
        const { actor } = await readDelivery(c);
        await disconnectUberDirect(deps.db, actor);
        return c.json({ ok: true, data: await getDeliveryConnection(deps.db, actor) });
    });

    // Sin Idempotency-Key: el propio despacho reserva la solicitud y repetirla no pide otro repartidor.
    app.post('/locations/:locationId/orders/:orderId/delivery/request', async (c) => {
        const { actor, location } = await readDelivery(c);
        const orderId = parseUuid(c.req.param('orderId'), 'Pedido');
        const input = parseBody(requestDeliverySchema, await readJson(c));
        afterCommit(await requestDelivery(deps.db, uber, actor, location, orderId, input, correlationOf(c)));
        return c.json({ ok: true, data: await deliveryOrderView(deps.db, orderId) });
    });

    app.post('/locations/:locationId/orders/:orderId/delivery/sync', async (c) => {
        const { actor, location } = await readDelivery(c);
        requirePermission(actor, 'orders:write');
        const orderId = parseUuid(c.req.param('orderId'), 'Pedido');
        try {
            afterCommit(await syncDelivery(deps.db, uber, location, orderId, correlationOf(c)));
        } catch (error) {
            if (error instanceof DomainError) throw error;
            // La consulta se repite sola; un fallo pasajero no debe interrumpir al equipo.
            console.warn('[resto] no se pudo consultar el reparto en Uber Direct', orderId, error);
        }
        return c.json({ ok: true, data: await deliveryOrderView(deps.db, orderId) });
    });

    app.post('/locations/:locationId/orders/:orderId/delivery/cancel', async (c) => {
        const { actor, location } = await readDelivery(c);
        const orderId = parseUuid(c.req.param('orderId'), 'Pedido');
        afterCommit(await cancelDelivery(deps.db, uber, actor, location, orderId, correlationOf(c)));
        return c.json({ ok: true, data: await deliveryOrderView(deps.db, orderId) });
    });

    /** Notificación de Mercado Pago. No se confía en su contenido: solo avisa qué pago volver a leer. */
    app.post('/public/mercadopago/webhook', async (c) => {
        const body = await c.req.json().catch(() => ({})) as { type?: unknown; data?: { id?: unknown; external_reference?: unknown } };
        const topic = String(c.req.query('type') ?? c.req.query('topic') ?? body.type ?? '');
        const providerPaymentId = String(c.req.query('data.id') ?? body.data?.id ?? c.req.query('id') ?? '');
        // Los ids con letras (órdenes de Point) se firman en minúsculas.
        const signed = [...new Set([providerPaymentId, providerPaymentId.toLowerCase()])].some((dataId) => verifyMercadoPagoWebhookSignature({
            xSignature: c.req.header('x-signature'),
            xRequestId: c.req.header('x-request-id'),
            dataId: dataId || null,
        }) !== false);
        if (!signed) throw new DomainError('unauthenticated', 'Firma de webhook inválida o ausente.');
        if ((topic === 'order' || topic === 'orders') && providerPaymentId) {
            afterCommit(await handlePointNotification(deps.db, gateway, providerPaymentId, uuidSchema.safeParse(body.data?.external_reference).data ?? null, correlationOf(c)));
            return c.json({ ok: true });
        }
        const paymentId = uuidSchema.safeParse(c.req.query('payment'));
        if (topic !== 'payment' || !providerPaymentId || !paymentId.success) return c.json({ ok: true });
        // Si falla la lectura responde 500 y Mercado Pago reintenta.
        afterCommit(await handleProviderNotification(deps.db, gateway, { paymentId: paymentId.data, providerPaymentId, correlationId: correlationOf(c) }));
        return c.json({ ok: true });
    });

    /**
     * Tiempo real (ADR-018): SSE con solo metadatos del evento; el panel vuelve a
     * leer por la API con sus permisos. Ping cada 20 s para mantener la conexión.
     */
    app.get('/locations/:locationId/stream', async (c) => {
        const location = await readOrderingLocation(c);
        const encoder = new TextEncoder();
        let cleanup: (() => void) | null = null;
        let timer: ReturnType<typeof setInterval> | null = null;
        const stream = new ReadableStream({
            start(controller) {
                const send = (event: string, data: unknown) => {
                    try {
                        controller.enqueue(encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`));
                    } catch {
                        cleanup?.();
                    }
                };
                send('ready', { locationId: location.id });
                cleanup = subscribeLocationEvents(location.id, (message) => send('domain', message));
                timer = setInterval(() => send('ping', { ts: Date.now() }), 20_000);
            },
            cancel() {
                cleanup?.();
                if (timer) clearInterval(timer);
            },
        });
        return new Response(stream, {
            headers: {
                'Content-Type': 'text/event-stream; charset=utf-8',
                'Cache-Control': 'no-cache, no-transform',
                Connection: 'keep-alive',
                'X-Accel-Buffering': 'no',
            },
        });
    });

    return app;
}
