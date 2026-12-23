/**
 * Compra completa contra la base local. Mercado Pago y los correos están simulados.
 * Se ejecuta solo a pedido: TIENDAS_DB_TESTS=true npx vitest run order-lifecycle.db
 */
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { eq } from 'drizzle-orm';

const mails = vi.hoisted(() => ({
    sendTiendaFavoriteAlertEmail: vi.fn(),
    sendTiendaMercadoPagoReconnectEmail: vi.fn(),
    sendTiendaOrderChatEmail: vi.fn(),
    sendTiendaOrderCreatedEmails: vi.fn(),
    sendTiendaOrderExpiredEmailToBuyer: vi.fn(),
    sendTiendaOrderStatusEmailToBuyer: vi.fn(),
    sendTiendaReactivatedOrderEmailToSeller: vi.fn(),
    sendTiendaRefundRequiredEmails: vi.fn(),
    sendTiendaTransferProofEmail: vi.fn(),
}));
vi.mock('../../lib/tiendas-email.js', () => mails);

const enabled = process.env.TIENDAS_DB_TESTS === 'true';

describe.skipIf(!enabled)('compra completa en SimpleTiendas (base local)', () => {
    const tag = randomUUID().slice(0, 8);
    const ids = { seller: randomUUID(), buyer: randomUUID(), account: randomUUID(), store: randomUUID(), product: randomUUID(), variant: randomUUID(), variantProduct: randomUUID(), coupon: randomUUID() };
    let dbm: typeof import('../../db/index.js');
    let t: typeof import('../../db/schema/index.js');
    let svc: typeof import('./service.js');
    let life: typeof import('./order-lifecycle.js');
    let payments: Record<string, Record<string, unknown>> = {};
    let preference: 'ok' | 'error' = 'ok';
    let search: 'ok' | 'error' = 'ok';
    let refresh: 'ok' | 'error' = 'ok';
    const calls: Array<{ url: string; body: any; auth: string | null }> = [];

    beforeAll(async () => {
        vi.stubGlobal('fetch', vi.fn(async (input: any, init?: RequestInit) => {
            const url = String(input);
            calls.push({ url, body: init?.body ? JSON.parse(String(init.body)) : null, auth: new Headers(init?.headers).get('authorization') });
            const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
            if (url.endsWith('/checkout/preferences')) return preference === 'ok' ? json({ id: 'pref', init_point: 'https://mp.test/pagar', sandbox_init_point: 'https://mp.test/pagar' }) : json({ message: 'caído' }, 500);
            if (url.endsWith('/oauth/token')) return refresh === 'ok' ? json({ access_token: 'token-nuevo', refresh_token: 'refresh-nuevo', expires_in: 15_552_000 }) : json({}, 400);
            if (url.includes('/v1/payments/search')) {
                const ref = new URL(url).searchParams.get('external_reference');
                return search === 'ok' ? json({ results: Object.values(payments).filter((p) => p.external_reference === ref) }) : json({}, 500);
            }
            const id = url.split('/v1/payments/')[1];
            if (id && payments[id]) return json(payments[id]);
            throw new Error(`Llamada externa no prevista: ${url}`);
        }));
        dbm = await import('../../db/index.js');
        if (!/@(localhost|127\.0\.0\.1)[:/]/.test(process.env.DATABASE_URL ?? '')) throw new Error('Solo se permite la base local.');
        vi.stubEnv('MP_OPERATOR_APP_ID', 'app-prueba');
        vi.stubEnv('MP_OPERATOR_APP_SECRET', 'secreto-prueba');
        t = await import('../../db/schema/index.js');
        svc = await import('./service.js');
        life = await import('./order-lifecycle.js');
        const { db } = dbm;
        await db.insert(t.users).values([
            { id: ids.seller, email: `vendedor-${tag}@prueba.test`, name: 'Vendedor' },
            { id: ids.buyer, email: `comprador-${tag}@prueba.test`, name: 'Comprador' },
        ]);
        await db.insert(t.accounts).values({ id: ids.account, name: `Prueba ${tag}`, ownerUserId: ids.seller });
        await db.insert(t.tiendaStores).values({ id: ids.store, accountId: ids.account, slug: `prueba-${tag}`, displayName: 'Tienda prueba', isVerified: true, acceptsBankTransfer: true, bankTransferDetails: { bankName: 'Banco', accountType: 'Vista', accountNumber: '123', holderName: 'V', holderTaxId: '1-9' } } as any);
        await db.insert(t.tiendaProducts).values([
            { id: ids.product, storeId: ids.store, accountId: ids.account, slug: `p-${tag}`, title: 'Taza', priceClp: 10_000, stock: 5 },
            { id: ids.variantProduct, storeId: ids.store, accountId: ids.account, slug: `v-${tag}`, title: 'Polera', priceClp: 10_000, stock: 5, hasVariants: true },
        ]);
        await db.insert(t.tiendaProductVariants).values({ id: ids.variant, productId: ids.variantProduct, title: 'M', stock: 5 });
        await db.insert(t.tiendaCoupons).values({ id: ids.coupon, storeId: ids.store, code: 'DIEZ', discountValue: 10 });
    });

    afterAll(async () => {
        if (!dbm) return;
        const { db } = dbm;
        await db.delete(t.tiendaOrders).where(eq(t.tiendaOrders.storeId, ids.store));
        await db.delete(t.tiendaStores).where(eq(t.tiendaStores.id, ids.store));
        await db.delete(t.accounts).where(eq(t.accounts.id, ids.account));
        await db.delete(t.users).where(eq(t.users.id, ids.buyer));
        await db.delete(t.users).where(eq(t.users.id, ids.seller));
        vi.unstubAllGlobals();
        vi.unstubAllEnvs();
        await dbm.pgClient.end();
    });

    beforeEach(async () => {
        vi.clearAllMocks();
        payments = {};
        preference = 'ok'; search = 'ok'; refresh = 'ok';
        calls.length = 0;
        const { db } = dbm;
        await db.delete(t.tiendaOrders).where(eq(t.tiendaOrders.storeId, ids.store));
        await db.update(t.tiendaProducts).set({ stock: 5, salesCount: 0 }).where(eq(t.tiendaProducts.storeId, ids.store));
        await db.update(t.tiendaProductVariants).set({ stock: 5 }).where(eq(t.tiendaProductVariants.id, ids.variant));
        await db.update(t.tiendaCoupons).set({ usedCount: 0, discountValue: 10 }).where(eq(t.tiendaCoupons.id, ids.coupon));
        await setToken(100);
    });

    const setToken = (days: number) => dbm.db.update(t.tiendaStores).set({ mpAccessToken: 'token-viejo', mpRefreshToken: 'refresh-viejo', mpTokenExpiresAt: new Date(Date.now() + days * 86_400_000) }).where(eq(t.tiendaStores.id, ids.store));
    const buy = (extra: Record<string, unknown> = {}) => svc.createTiendaOrder({ buyer: { id: ids.buyer }, storeId: ids.store, items: [{ productId: ids.product, quantity: 2 }], paymentMethod: 'mercadopago', deliveryMethod: 'pickup', couponCode: 'DIEZ', ...extra } as any);
    const orderRow = async (id: string) => (await dbm.db.select().from(t.tiendaOrders).where(eq(t.tiendaOrders.id, id)))[0]!;
    const stock = async () => (await dbm.db.select().from(t.tiendaProducts).where(eq(t.tiendaProducts.id, ids.product)))[0]!.stock;
    const couponUses = async () => (await dbm.db.select().from(t.tiendaCoupons).where(eq(t.tiendaCoupons.id, ids.coupon)))[0]!.usedCount;
    const age = (id: string, hours: number) => dbm.db.update(t.tiendaOrders).set({ createdAt: new Date(Date.now() - hours * 3_600_000) }).where(eq(t.tiendaOrders.id, id));
    // Limitado a los pedidos de esta prueba: ningún otro pedido local debe estar pendiente.
    const sweep = () => life.releaseExpiredTiendaOrders();
    const pay = (orderId: string, status = 'approved', amount = 18_000) => { payments['77'] = { id: 77, status, external_reference: orderId, transaction_amount: amount }; };
    const notify = (orderNumber: string) => svc.handleTiendaMercadoPagoWebhook({ orderNumber, paymentId: '77' });
    const sellerAction = (id: string, action: any) => svc.updateSellerOrderStatus(ids.account, ids.seller, id, { action });

    it('compra, paga, despacha y entrega', async () => {
        const order = await buy();
        expect(order.mpCheckoutUrl).toBe('https://mp.test/pagar');
        const pref = calls.find((c) => c.url.endsWith('/preferences'))!;
        expect(pref.auth).toBe('Bearer token-viejo');
        expect(Date.parse(pref.body.expiration_date_to) - Date.parse(order.createdAt)).toBe(3_600_000);
        expect(await stock()).toBe(3);
        pay(order.id);
        expect(await notify(order.orderNumber)).toEqual({ ok: true, updated: true });
        expect(await notify(order.orderNumber)).toEqual({ ok: true, updated: false });
        expect(await orderRow(order.id)).toMatchObject({ status: 'paid', paymentStatus: 'approved', mpPaymentId: '77' });
        await age(order.id, 100);
        await sweep();
        expect(await stock()).toBe(3);
        await sellerAction(order.id, 'mark_preparing');
        await sellerAction(order.id, 'mark_ready_pickup');
        expect((await svc.confirmBuyerOrderDelivery(ids.buyer, order.id)).status).toBe('delivered');
    });

    it('libera stock y cupón una sola vez si nadie paga', async () => {
        const order = await buy();
        await sweep();
        expect(await stock()).toBe(3);
        await age(order.id, 2);
        await Promise.all([sweep(), sweep()]);
        expect(await orderRow(order.id)).toMatchObject({ status: 'cancelled', paymentStatus: 'expired' });
        expect([await stock(), await couponUses()]).toEqual([5, 0]);
        expect(mails.sendTiendaOrderExpiredEmailToBuyer).toHaveBeenCalledTimes(1);
    });

    it('libera también las variantes', async () => {
        const order = await buy({ items: [{ productId: ids.variantProduct, variantId: ids.variant, quantity: 2 }] });
        const variantStock = async () => (await dbm.db.select().from(t.tiendaProductVariants).where(eq(t.tiendaProductVariants.id, ids.variant)))[0]!.stock;
        expect(await variantStock()).toBe(3);
        await age(order.id, 2);
        await sweep();
        expect(await variantStock()).toBe(5);
    });

    it('antes de vencer detecta un pago cuyo aviso se perdió', async () => {
        const order = await buy();
        pay(order.id);
        await age(order.id, 2);
        await sweep();
        expect(await orderRow(order.id)).toMatchObject({ status: 'paid', paymentStatus: 'approved' });
        expect(await stock()).toBe(3);
    });

    it('espera si Mercado Pago no responde o el pago está en proceso', async () => {
        const order = await buy();
        await age(order.id, 2);
        search = 'error';
        await sweep();
        expect((await orderRow(order.id)).status).toBe('pending_payment');
        search = 'ok';
        pay(order.id, 'pending');
        await sweep();
        expect((await orderRow(order.id)).status).toBe('pending_payment');
    });

    it('vence transferencias sin informar a las 48 h, pero no las informadas', async () => {
        const silent = await buy({ paymentMethod: 'bank_transfer' });
        const informed = await buy({ paymentMethod: 'bank_transfer' });
        await svc.submitOrderTransferProof({ buyerUserId: ids.buyer, orderId: informed.id, transferReference: '1' });
        await age(silent.id, 47);
        await age(informed.id, 100);
        await sweep();
        expect((await orderRow(silent.id)).status).toBe('pending_payment');
        await age(silent.id, 49);
        await sweep();
        expect((await orderRow(silent.id)).status).toBe('cancelled');
        expect((await orderRow(informed.id)).status).toBe('awaiting_transfer_review');
        await expect(svc.submitOrderTransferProof({ buyerUserId: ids.buyer, orderId: silent.id, transferReference: '1' })).rejects.toMatchObject({ status: 409 });
        await expect(sellerAction(silent.id, 'approve_transfer')).rejects.toMatchObject({ status: 409 });
    });

    it('reactiva un pedido vencido que se paga tarde si queda stock', async () => {
        const order = await buy();
        await age(order.id, 2);
        await sweep();
        pay(order.id);
        await notify(order.orderNumber);
        expect(await orderRow(order.id)).toMatchObject({ status: 'paid', paymentStatus: 'approved', cancelledAt: null });
        expect([await stock(), await couponUses()]).toEqual([3, 1]);
        expect(mails.sendTiendaReactivatedOrderEmailToSeller).toHaveBeenCalledTimes(1);
    });

    it('pide devolver si se paga tarde y ya no hay stock, y registra la devolución', async () => {
        const order = await buy();
        await age(order.id, 2);
        await sweep();
        await dbm.db.update(t.tiendaProducts).set({ stock: 1 }).where(eq(t.tiendaProducts.id, ids.product));
        pay(order.id);
        await notify(order.orderNumber);
        await notify(order.orderNumber);
        expect(await orderRow(order.id)).toMatchObject({ status: 'cancelled', paymentStatus: 'refund_required' });
        expect([await stock(), await couponUses()]).toEqual([1, 0]);
        expect(mails.sendTiendaRefundRequiredEmails).toHaveBeenCalledTimes(1);
        const notices = await svc.listTiendaUserNotifications(ids.seller, ids.account);
        expect(notices.some((n) => n.title.startsWith('Debes devolver el pago'))).toBe(true);
        pay(order.id, 'refunded');
        await notify(order.orderNumber);
        expect(await orderRow(order.id)).toMatchObject({ status: 'refunded', paymentStatus: 'refunded' });
    });

    it('no reactiva lo que canceló la tienda: pide devolver', async () => {
        const order = await buy();
        await sellerAction(order.id, 'cancel');
        await expect(sellerAction(order.id, 'cancel')).rejects.toMatchObject({ status: 409 });
        expect(await stock()).toBe(5);
        pay(order.id);
        await notify(order.orderNumber);
        expect(await orderRow(order.id)).toMatchObject({ status: 'cancelled', paymentStatus: 'refund_required' });
        expect(await stock()).toBe(5);
    });

    it('pide devolver cuando la tienda cancela un pedido ya pagado', async () => {
        const order = await buy();
        pay(order.id);
        await notify(order.orderNumber);
        expect((await sellerAction(order.id, 'cancel')).paymentStatus).toBe('refund_required');
        expect(mails.sendTiendaRefundRequiredEmails).toHaveBeenCalledTimes(1);
    });

    it('ignora pagos ajenos o por menos dinero', async () => {
        const order = await buy();
        pay(order.id, 'approved', 100);
        expect((await notify(order.orderNumber)).updated).toBe(false);
        pay(randomUUID());
        expect((await notify(order.orderNumber)).ok).toBe(false);
        expect((await orderRow(order.id)).status).toBe('pending_payment');
    });

    it('si falla el cobro no deja pedido, ni stock retenido, ni correos', async () => {
        preference = 'error';
        await expect(buy()).rejects.toMatchObject({ code: 'MP_CHECKOUT_FAILED', status: 502 });
        expect(await dbm.db.select().from(t.tiendaOrders).where(eq(t.tiendaOrders.storeId, ids.store))).toHaveLength(0);
        expect([await stock(), await couponUses()]).toEqual([5, 0]);
        expect(mails.sendTiendaOrderCreatedEmails).not.toHaveBeenCalled();
    });

    it('un cupón del 100% deja el pedido pagado sin pasar por Mercado Pago', async () => {
        await dbm.db.update(t.tiendaCoupons).set({ discountValue: 100 }).where(eq(t.tiendaCoupons.id, ids.coupon));
        expect(await buy()).toMatchObject({ status: 'paid', paymentStatus: 'approved', totalClp: 0 });
        expect(calls).toHaveLength(0);
    });

    it('renueva una sola vez aunque haya compras simultáneas, y usa el token nuevo', async () => {
        await setToken(10);
        await Promise.all([buy(), buy()]);
        expect(calls.filter((c) => c.url.endsWith('/oauth/token'))).toHaveLength(1);
        expect(calls.filter((c) => c.url.endsWith('/preferences')).map((c) => c.auth)).toEqual(['Bearer token-nuevo', 'Bearer token-nuevo']);
        const [store] = await dbm.db.select().from(t.tiendaStores).where(eq(t.tiendaStores.id, ids.store));
        expect(store).toMatchObject({ mpAccessToken: 'token-nuevo', mpRefreshToken: 'refresh-nuevo' });
        expect(store!.mpTokenExpiresAt!.getTime()).toBeGreaterThan(Date.now() + 170 * 86_400_000);
    });

    it('si no puede renovar sigue cobrando hasta vencer; vencida, no ofrece Mercado Pago', async () => {
        refresh = 'error';
        await setToken(10);
        expect((await buy()).status).toBe('pending_payment');
        await setToken(-1);
        await expect(buy()).rejects.toMatchObject({ code: 'STORE_MP_DISABLED' });
    });
});
