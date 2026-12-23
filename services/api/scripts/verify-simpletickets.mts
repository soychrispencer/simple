#!/usr/bin/env tsx
/**
 * Recorre SimpleTickets de punta a punta contra la base LOCAL, con una cuenta temporal que se borra al final.
 * No envía correos ni toca Mercado Pago: la pasarela es simulada.
 *
 *   pnpm --filter @simple/api run verify:tickets
 */
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomUUID } from 'node:crypto';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
for (const file of [path.join(root, '.env'), path.join(root, '.env.local')]) {
    if (!existsSync(file)) continue;
    for (const line of readFileSync(file, 'utf8').split(/\r?\n/)) {
        const idx = line.indexOf('=');
        const key = line.slice(0, idx).trim();
        if (idx > 0 && !key.startsWith('#') && !process.env[key]) process.env[key] = line.slice(idx + 1).trim();
    }
}
for (const key of ['SMTP_HOST', 'SMTP_USER', 'SMTP_PASSWORD', 'SMTP_PASS', 'GOOGLE_AI_API_KEY', 'GEMINI_API_KEY']) process.env[key] = '';
if (!['localhost', '127.0.0.1'].includes(new URL(process.env.DATABASE_URL ?? 'http://x').hostname)) {
    console.error('Esta verificación solo corre contra una base local.');
    process.exit(1);
}

const { and, eq, sql } = await import('drizzle-orm');
const { db } = await import('../src/db/index.js');
const { accounts, accountUsers, users } = await import('../src/db/schema.js');
const T = await import('../src/db/schema/tickets.js');
const { createTicketsRouter, createPublicTicketsRouter } = await import('../src/modules/tickets/router.js');
const { createTicketCheckout } = await import('../src/modules/tickets/checkout.js');
const { applyVerifiedPaymentConfirmation } = await import('../src/modules/tickets/payments-webhook.js');
const { refundTicketOrder } = await import('../src/modules/tickets/refunds-and-cancellation.js');
const { releaseExpiredTicketReservations } = await import('../src/modules/tickets/inventory.js');
const { autoNotifyWaitlists } = await import('../src/modules/tickets/seatmaps-and-waitlist.js');
const { processCampaigns, recoverAbandonedOrders } = await import('../src/modules/tickets/campaigns.js');
const { buildUnsubscribeUrl } = await import('../src/modules/tickets/mailer.js');
const { buildAccessPass } = await import('../src/modules/tickets/access-requests.js');
const { buildDynamicQrPayload, buildQrPayload, decryptTicketQrSecret } = await import('../src/modules/tickets/utils.js');

let passed = 0;
const failures: string[] = [];
function check(name: string, ok: unknown, detail?: unknown) {
    if (ok) passed += 1;
    else {
        failures.push(name);
        console.log(`  ✗ ${name}`, detail === undefined ? '' : JSON.stringify(detail)?.slice(0, 400));
    }
}

const refunds: Array<{ amount?: number; idempotencyKey: string }> = [];
const gateway = {
    provider: 'mercadopago',
    createPreference: async () => ({ preferenceId: `pref-${randomUUID()}`, checkoutUrl: 'https://example.test/pago' }),
    refundPaymentTotal: async (input: any) => { refunds.push(input); return { id: `ref-${refunds.length}` }; },
} as any;

const tag = randomUUID().slice(0, 8);
const [user] = await db.insert(users).values({ email: `verifica-${tag}@example.test`, name: 'Verificación', passwordHash: 'x' } as any).returning();
const [account] = await db.insert(accounts).values({ name: `Verificación ${tag}`, type: 'business', ownerUserId: user!.id, slug: `verifica-${tag}` } as any).returning();
await db.insert(accountUsers).values({ accountId: account!.id, userId: user!.id, role: 'owner' } as any);

let sessionUser: typeof user | null = null;
const deps = {
    authUser: async () => sessionUser as any,
    requireVerifiedSession: async (_c: any, next: any) => { await next(); },
    getAccountMembershipFromDb: async () => ({ accountId: account!.id, role: 'owner' }),
};
const panel = createTicketsRouter(deps);
const site = createPublicTicketsRouter(deps);
let ip = 1;
async function call(app: any, method: string, url: string, body?: unknown) {
    const res = await app.request(url, { method, headers: { 'content-type': 'application/json', 'x-forwarded-for': `10.0.${Math.floor(ip / 250)}.${ip++ % 250}` }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
    const type = res.headers.get('content-type') ?? '';
    return { status: res.status, type, data: type.includes('json') ? await res.json() : Buffer.from(await res.arrayBuffer()) } as { status: number; type: string; data: any };
}
const P = async (method: string, url: string, body?: unknown) => { sessionUser = user!; const r = await call(panel, method, url, body); sessionUser = null; return r; };
const W = (method: string, url: string, body?: unknown) => call(site, method, url, body);

const hours = (n: number) => new Date(Date.now() + n * 3_600_000).toISOString();
const buy = (slug: string, payload: any) => createTicketCheckout({
    eventSlug: slug, gateway,
    payload: { buyerName: 'Ana Pérez', buyerEmail: `ana-${tag}@example.test`, acceptTerms: true, idempotencyKey: randomUUID(), items: [], ...payload },
});
const codeOf = async (promise: Promise<unknown>) => promise.then(() => 'OK', (e) => e.code ?? e.message);
const orderRow = async (publicId: string) => (await db.select().from(T.ticketOrders).where(eq(T.ticketOrders.publicId, publicId)))[0]!;
const typeRow = async (id: string) => (await db.select().from(T.ticketTypes).where(eq(T.ticketTypes.id, id)))[0]!;
async function pay(publicId: string) {
    const o = await orderRow(publicId);
    return applyVerifiedPaymentConfirmation({
        orderId: o.id, provider: 'mercadopago', providerPaymentId: `pay-${o.id}`, confirmedVia: 'webhook',
        providerPayload: { status: 'approved', transaction_amount: o.totalAmount, currency_id: 'CLP', external_reference: o.id },
    });
}
const ticketsOf = async (publicId: string) => db.select({ ticket: T.tickets, token: T.ticketTokens }).from(T.tickets)
    .innerJoin(T.ticketTokens, eq(T.ticketTokens.ticketId, T.tickets.id)).where(eq(T.tickets.orderId, (await orderRow(publicId)).id));
const view = async (o: { publicId: string; accessToken: string }) => (await W('GET', `/orders/${o.publicId}?token=${o.accessToken}`)).data.order;
const scan = (eventId: string, qrPayload: string, extra: any = {}) => P('POST', `/events/${eventId}/checkin`, {
    qrPayload, deviceId: 'prueba', idempotencyKey: randomUUID(), scannedAt: new Date().toISOString(), source: 'camera', ...extra,
}).then((r) => r.data.checkin);
const rawQr = (row: Awaited<ReturnType<typeof ticketsOf>>[number]) => decryptTicketQrSecret(row.token.tokenEncrypted!)!;

const baseEvent = (title: string, extra: any = {}) => ({
    title: `${title} ${tag}`, description: 'Prueba', modality: 'in_person', startsAt: hours(240), endsAt: hours(244), timezone: 'America/Santiago',
    venueName: 'Teatro', venueAddress: 'Calle 1', status: 'published', ticketTypes: [{ name: 'General', kind: 'paid', price: 10_000, quantity: 100 }], ...extra,
});
async function makeEvent(title: string, extra: any = {}) {
    const r = await P('POST', '/events', baseEvent(title, extra));
    if (r.status !== 201) throw new Error(`No se creó ${title}: ${JSON.stringify(r.data)}`);
    return r.data.event;
}

async function run() {
    check('publicar pagado sin cobro configurado se rechaza', (await P('POST', '/events', baseEvent('Sin cobro'))).data.code === 'MP_REQUIRED_TO_PUBLISH');
    await P('PATCH', '/organizer', { displayName: `Org ${tag}`, acceptsBankTransfer: true, bankTransferInstructions: 'Cuenta de prueba', metaPixelId: '123456789' });
    await db.update(T.ticketOrganizers).set({ mpAccessToken: 'token-de-prueba', mpUserId: '1' }).where(eq(T.ticketOrganizers.accountId, account!.id));

    // ── Evento completo: etapas, pack, precio libre, adicionales, preguntas, cupón, referido, tarjeta ──
    const ev = await makeEvent('Completo', {
        modality: 'hybrid', onlineAccessMode: 'after_purchase', onlineAccessUrl: 'https://example.test/secreto',
        settings: {
            allowResale: true, referralEnabled: true, referralFriendPercent: 10, referralGoal: 1, referralReward: 'Una bebida', donationsEnabled: true, cashlessEnabled: true, allowReentry: true, maxPerBuyer: 8,
            certificateEnabled: true, questions: [{ id: 'q1', label: '¿Talla?', type: 'select', options: ['S', 'M'], required: true, scope: 'order' }], faqs: [{ id: 'f1', question: '¿Hay estacionamiento disponible?', answer: 'Sí, gratis.' }],
        },
        ticketTypes: [
            { name: 'General', kind: 'paid', price: 10_000, quantity: 100, pricePhases: [{ id: 'p1', name: 'Preventa', price: 6_000, endsAt: null, maxSold: 2 }] },
            { name: 'Mesa', kind: 'paid', price: 40_000, quantity: 5, admitsPerUnit: 4 },
            { name: 'Aporte', kind: 'paid', price: 1_000, quantity: 50, flexiblePrice: true },
            { name: 'Secreta', kind: 'paid', price: 2_000, quantity: 5, visibility: 'code_only' },
            { name: 'Interna', kind: 'paid', price: 0, quantity: 5, visibility: 'hidden' },
        ],
    });
    const [general, mesa, aporte, secreta, interna] = ev.ticketTypes.map((t: any) => t.id);
    const addon = (await P('POST', `/events/${ev.id}/addons`, { name: 'Polera', price: 5_000, stock: 3 })).data.addon;
    const pub = (await W('GET', `/events/${ev.slug}`)).data.event;
    check('la ficha pública muestra la etapa vigente', pub.ticketTypes[0].price === 6_000 && pub.ticketTypes[0].currentPhase?.name === 'Preventa', pub.ticketTypes[0]);
    check('la ficha pública no filtra datos privados', pub.onlineAccessUrl === null && !pub.organizer.mpUserId && !pub.organizer.bankTransferInstructions && pub.ticketsSold === 0 && pub.organizer.metaPixelId === '123456789');
    check('ocultas y con código no se listan', pub.ticketTypes.length === 3);
    check('adicionales visibles', pub.addons?.length === 1);
    check('respuesta obligatoria', await codeOf(buy(ev.slug, { items: [{ ticketTypeId: general, quantity: 1 }] })) === 'ANSWER_REQUIRED');
    const answers = { q1: 'M' };
    check('entrada oculta no se compra', await codeOf(buy(ev.slug, { answers, items: [{ ticketTypeId: interna, quantity: 1 }] })) === 'TICKET_TYPE_UNAVAILABLE');
    check('entrada con código exige código', await codeOf(buy(ev.slug, { answers, items: [{ ticketTypeId: secreta, quantity: 1 }] })) === 'CODE_REQUIRED');
    await P('POST', '/coupons', { eventId: ev.id, code: `VIP${tag}`, discountType: 'percent', discountValue: 50, maxUses: 1 });
    check('el cupón abre la entrada con código', (await W('GET', `/events/${ev.slug}?code=VIP${tag}`)).data.event.ticketTypes.length === 4);

    const quote = (await W('POST', `/events/${ev.slug}/quote`, { items: [{ ticketTypeId: general, quantity: 2 }], addons: [{ addonId: addon.id, quantity: 1 }], couponCode: `VIP${tag}`, donationAmount: 500, giftCardCode: 'NOEXISTE' })).data;
    check('cotización', quote.total === 6_000 + 5_000 + 500 && quote.giftCardError, quote);
    check('precio cambiado detiene la compra', await codeOf(buy(ev.slug, { answers, expectedTotal: 1, items: [{ ticketTypeId: general, quantity: 1 }] })) === 'PRICE_CHANGED');
    check('y no deja reservas', (await typeRow(general)).reservedCount === 0);

    const o1 = await buy(ev.slug, { answers, couponCode: `VIP${tag}`, donationAmount: 500, addons: [{ addonId: addon.id, quantity: 1 }], items: [{ ticketTypeId: general, quantity: 2 }], expectedTotal: 11_500, trafficSource: 'Instagram' });
    check('cupón agotado tras un uso', await codeOf(buy(ev.slug, { answers, buyerEmail: `x-${tag}@example.test`, couponCode: `VIP${tag}`, items: [{ ticketTypeId: general, quantity: 1 }] })) !== 'OK');
    check('pago confirma y emite 2 entradas', (await pay(o1.order.publicId)).issuedCount === 2);
    check('aviso repetido no duplica', (await pay(o1.order.publicId)).issuedCount === 2 && (await ticketsOf(o1.order.publicId)).length === 2);
    const v1 = await view(o1.order);
    check('orden: QR, enlace en línea, referido y adicional', v1.tickets.every((t: any) => t.qrDataUrl) && v1.event.onlineAccessUrl && v1.referral?.friends === 0 && v1.addons[0].quantity === 1 && v1.donationAmount === 500, v1);
    check('orden sin permiso se rechaza', (await W('GET', `/orders/${o1.order.publicId}?token=malo`)).status === 403);
    check('PDF de entrada', (await W('GET', `/orders/${o1.order.publicId}/tickets/${v1.tickets[0].code}/pdf?token=${o1.order.accessToken}`)).data.subarray(0, 4).toString() === '%PDF');
    const afterPhase = (await W('GET', `/events/${ev.slug}`)).data.event.ticketTypes[0];
    check('al agotar la etapa rige el precio final', afterPhase.price === 10_000, afterPhase);

    // Referido y tarjeta de regalo
    const gift = (await P('POST', '/gift-cards', { amount: 4_000, recipientEmail: `g-${tag}@example.test`, sendEmail: true })).data.giftCard;
    check('tu propio código de amigo no sirve', await codeOf(buy(ev.slug, { answers, referralCode: v1.referral.code, items: [{ ticketTypeId: general, quantity: 1 }] })) === 'SELF_REFERRAL');
    const o2 = await buy(ev.slug, { answers, buyerName: 'Beto Soto', buyerEmail: `beto-${tag}@example.test`, referralCode: v1.referral.code, giftCardCode: gift.code.toLowerCase(), items: [{ ticketTypeId: general, quantity: 1 }] });
    const r2 = await orderRow(o2.order.publicId);
    check('amigo 10% y tarjeta', r2.discountAmount === 1_000 && r2.giftCardAmount === 4_000 && r2.totalAmount === 5_000, r2);
    await pay(o2.order.publicId);
    check('premio por invitar', (await view(o1.order)).referral.friends === 1 && (await db.select().from(T.ticketDeliveries).where(and(eq(T.ticketDeliveries.orderId, (await orderRow(o1.order.publicId)).id), eq(T.ticketDeliveries.kind, 'notice')))).length === 1);

    // Pack, precio libre y tope por persona
    const o3 = await buy(ev.slug, { answers, buyerEmail: `caro-${tag}@example.test`, items: [{ ticketTypeId: mesa, quantity: 1 }, { ticketTypeId: aporte, quantity: 1, customPrice: 7_500 }] });
    check('precio libre', (await orderRow(o3.order.publicId)).totalAmount === 47_500);
    check('bajo el mínimo se rechaza', await codeOf(buy(ev.slug, { answers, items: [{ ticketTypeId: aporte, quantity: 1, customPrice: 10 }] })) === 'BELOW_MINIMUM_PRICE');
    await pay(o3.order.publicId);
    check('la mesa entrega 4 entradas', (await ticketsOf(o3.order.publicId)).length === 5);
    check('tope por persona', await codeOf(buy(ev.slug, { answers, items: [{ ticketTypeId: general, quantity: 7 }] })) === 'BUYER_LIMIT');

    // Adicional después de comprar
    const o4 = await buy(ev.slug, { addons: [{ addonId: addon.id, quantity: 1 }], parentOrder: { publicId: o1.order.publicId, token: o1.order.accessToken } });
    await pay(o4.order.publicId);
    check('adicional comprado después aparece en la orden original', (await view(o1.order)).addons.length === 2);
    check('sin stock de adicionales', await codeOf(buy(ev.slug, { answers, buyerEmail: `z-${tag}@example.test`, addons: [{ addonId: addon.id, quantity: 2 }], items: [{ ticketTypeId: general, quantity: 1 }] })) === 'ADDON_OUT_OF_STOCK');

    // Transferencia de entrada y enlace individual
    const [t1, t2] = await ticketsOf(o1.order.publicId);
    const tr = await W('POST', `/orders/${o1.order.publicId}/tickets/${t1!.ticket.publicCode}/transfer?token=${o1.order.accessToken}`, { toName: 'Dani Rojas', toEmail: `dani-${tag}@example.test` });
    check('transferir', tr.status === 200, tr.data);
    const v1b = await view(o1.order);
    const given = v1b.tickets.find((t: any) => t.code === t1!.ticket.publicCode);
    check('quien transfirió ya no ve el QR', given.transferredTo === 'Dani Rojas' && !given.qrDataUrl);
    check('ni puede transferirla otra vez', (await W('POST', `/orders/${o1.order.publicId}/tickets/${t1!.ticket.publicCode}/transfer?token=${o1.order.accessToken}`, { toName: 'Otro', toEmail: 'otro@example.test' })).data.code === 'TICKET_TRANSFERRED');
    const { computeTicketAccessToken } = await import('../src/modules/tickets/utils.js');
    const t1new = (await ticketsOf(o1.order.publicId)).find((t) => t.ticket.id === t1!.ticket.id)!;
    const single = computeTicketAccessToken(t1new.ticket.id, t1new.token.tokenHash);
    check('el receptor abre solo su entrada', (await W('GET', `/tickets/${t1!.ticket.publicCode}?token=${single}`)).data.ticket?.attendeeName === 'Dani Rojas');
    check('enlace individual inválido', (await W('GET', `/tickets/${t1!.ticket.publicCode}?token=malo`)).status === 403);
    check('el QR anterior dejó de servir', (await scan(ev.id, buildQrPayload(rawQr(t1!)))).result === 'invalid');

    // Reventa oficial
    const listed = await W('POST', `/orders/${o2.order.publicId}/tickets/${(await ticketsOf(o2.order.publicId))[0]!.ticket.publicCode}/resale?token=${o2.order.accessToken}`, {});
    check('publicar en reventa a lo pagado', listed.data.price === 9_000, listed.data);
    check('no se puede revender más caro', (await W('POST', `/orders/${o3.order.publicId}/tickets/${(await ticketsOf(o3.order.publicId))[0]!.ticket.publicCode}/resale?token=${o3.order.accessToken}`, { price: 99_000 })).data.code === 'RESALE_PRICE_CAP');
    const o5 = await buy(ev.slug, { resaleListingId: listed.data.id, buyerEmail: `eli-${tag}@example.test` });
    check('nadie más puede tomarla', await codeOf(buy(ev.slug, { resaleListingId: listed.data.id, buyerEmail: `f-${tag}@example.test` })) === 'RESALE_UNAVAILABLE');
    await pay(o5.order.publicId);
    check('la reventa traspasa la entrada', (await ticketsOf(o2.order.publicId))[0]!.ticket.status === 'transferred' && (await ticketsOf(o5.order.publicId)).length === 1);

    // Acceso, reingreso, adicionales y saldo
    const qr2 = buildQrPayload(rawQr(t2!));
    const key = randomUUID();
    const first = await scan(ev.id, qr2, { idempotencyKey: key });
    check('admite e informa adicionales', first.result === 'admitted' && first.addons.length === 2, first);
    check('reintento del mismo escaneo', (await scan(ev.id, qr2, { idempotencyKey: key })).result === 'admitted');
    check('segunda vez ya usada', (await scan(ev.id, qr2)).result === 'already_used');
    check('salida, repetida y reingreso', (await scan(ev.id, qr2, { direction: 'out' })).result === 'checked_out' && (await scan(ev.id, qr2, { direction: 'out' })).result === 'not_inside' && (await scan(ev.id, qr2)).result === 'readmitted');
    const mesaRows = (await ticketsOf(o3.order.publicId));
    const race = await Promise.all(Array.from({ length: 6 }, () => scan(ev.id, buildQrPayload(rawQr(mesaRows[0]!)))));
    check('6 puertas a la vez, un solo ingreso', race.filter((r) => r.result === 'admitted').length === 1, race.map((r) => r.result));
    check('la cámara no acepta el código impreso', (await scan(ev.id, mesaRows[1]!.ticket.publicCode)).result === 'invalid' && (await scan(ev.id, mesaRows[1]!.ticket.publicCode, { source: 'manual' })).result === 'admitted');
    check('entregar adicional una vez', (await P('POST', `/events/${ev.id}/addons/redeem`, { orderAddonId: first.addons[0].id })).status === 200 && (await P('POST', `/events/${ev.id}/addons/redeem`, { orderAddonId: first.addons[0].id })).status === 409);
    const wallet = (kind: string, amount?: number, idempotencyKey: string = randomUUID()) => P('POST', `/events/${ev.id}/cashless`, { qrPayload: qr2, movement: { kind, amount, idempotencyKey, description: 'Bebida' } });
    await wallet('load', 10_000);
    const charges = await Promise.all([wallet('charge', 7_000), wallet('charge', 7_000)]);
    check('dos cobros a la vez no dejan saldo negativo', charges.filter((r) => r.status === 200).length === 1, charges.map((r) => r.data));
    check('devolver saldo', (await wallet('refund')).data.balance === 0);
    const cash = (await P('GET', `/events/${ev.id}/cashless`)).data;
    check('resumen de saldo', cash.loaded === 10_000 && cash.charged === 7_000 && cash.refunded === 3_000 && cash.outstanding === 0, cash);
    const overview = (await P('GET', `/events/${ev.id}/access/overview`)).data;
    check('resumen de acceso', overview.totals.admitted === 3 && overview.totals.inside === 3, overview.totals);

    // Devoluciones
    const soldBefore = (await typeRow(general)).soldCount;
    const o6 = await buy(ev.slug, { answers, buyerEmail: `gus-${tag}@example.test`, items: [{ ticketTypeId: general, quantity: 2 }] });
    await pay(o6.order.publicId);
    const [g1, g2] = await ticketsOf(o6.order.publicId);
    await refundTicketOrder({ order: await orderRow(o6.order.publicId), ticketIds: [g1!.ticket.id], reason: 'Prueba', actorUserId: user!.id, gateway });
    check('devolución parcial', (await orderRow(o6.order.publicId)).status === 'partially_refunded' && refunds.at(-1)?.amount === 10_000 && (await typeRow(general)).soldCount === soldBefore + 1);
    check('la entrada devuelta no entra', (await scan(ev.id, buildQrPayload(rawQr(g1!)))).result === 'void');
    const rr = await W('POST', `/orders/${o6.order.publicId}/refund-request?token=${o6.order.accessToken}`, { reason: 'No puedo ir', ticketCodes: [g2!.ticket.publicCode] });
    check('pedir devolución', rr.status === 200, rr.data);
    check('una sola solicitud abierta', (await W('POST', `/orders/${o6.order.publicId}/refund-request?token=${o6.order.accessToken}`, { reason: 'Otra vez' })).status === 409);
    const [request] = (await P('GET', '/refund-requests')).data.requests;
    const resolved = await P('POST', `/refund-requests/${request.id}/resolve`, { approve: true, asCredit: true });
    check('aprobar como saldo', resolved.data.amount === 10_000 && !resolved.data.manual, resolved.data);
    check('crea la tarjeta de regalo', (await P('GET', '/gift-cards')).data.giftCards.some((g: any) => g.source === 'refund' && g.balance === 10_000));
    check('la orden queda devuelta', (await orderRow(o6.order.publicId)).status === 'refunded');

    // Pedir devolución de lo que queda cuando una entrada ya se usó o se regaló
    const o6b = await buy(ev.slug, { answers, buyerEmail: `rita-${tag}@example.test`, items: [{ ticketTypeId: general, quantity: 3 }] });
    await pay(o6b.order.publicId);
    const [u1, u2, u3] = await ticketsOf(o6b.order.publicId);
    await scan(ev.id, u1!.ticket.publicCode, { source: 'manual' });
    await W('POST', `/orders/${o6b.order.publicId}/tickets/${u2!.ticket.publicCode}/transfer?token=${o6b.order.accessToken}`, { toName: 'Sara Amiga', toEmail: `sara-${tag}@example.test` });
    check('se ofrece devolución por lo vigente', (await view(o6b.order)).actions.refundRequest === true);
    check('no se devuelve una entrada regalada', (await W('POST', `/orders/${o6b.order.publicId}/refund-request?token=${o6b.order.accessToken}`, { reason: 'No puedo ir', ticketCodes: [u2!.ticket.publicCode] })).status === 409);
    await W('POST', `/orders/${o6b.order.publicId}/refund-request?token=${o6b.order.accessToken}`, { reason: 'No puedo ir' });
    const rest = (await P('GET', '/refund-requests')).data.requests.find((r: any) => r.orderPublicId === o6b.order.publicId);
    check('pide solo lo que le queda', rest?.ticketCount === 1 && rest?.amount === 10_000, rest);
    const restDone = await P('POST', `/refund-requests/${rest?.id}/resolve`, { approve: true, asCredit: true });
    check('se aprueba aunque haya una usada', restDone.data.amount === 10_000, restDone.data);
    check('sin entradas vigentes no se ofrece', (await view(o6b.order)).actions.refundRequest === false && (await ticketsOf(o6b.order.publicId)).find((t) => t.ticket.id === u3!.ticket.id)?.ticket.status !== 'valid');

    // Transferencia bancaria, vencimiento y recuperación
    const o7 = await buy(ev.slug, { answers, paymentMethod: 'bank_transfer', buyerEmail: `hugo-${tag}@example.test`, items: [{ ticketTypeId: general, quantity: 1 }] });
    check('transferencia bancaria', (await P('POST', `/sales/${o7.order.publicId}/confirm-transfer`)).status === 200 && (await view(o7.order)).status === 'paid');
    const o8 = await buy(ev.slug, { answers, buyerEmail: `ines-${tag}@example.test`, items: [{ ticketTypeId: general, quantity: 1 }] });
    const reserved = (await typeRow(general)).reservedCount;
    const past = new Date(Date.now() - 40 * 60_000);
    await db.update(T.ticketOrders).set({ expiresAt: past }).where(eq(T.ticketOrders.publicId, o8.order.publicId));
    await db.update(T.ticketInventoryReservations).set({ expiresAt: past }).where(eq(T.ticketInventoryReservations.orderId, (await orderRow(o8.order.publicId)).id));
    await releaseExpiredTicketReservations(50);
    check('al vencer se liberan los cupos', (await orderRow(o8.order.publicId)).status === 'expired' && (await typeRow(general)).reservedCount === reserved - 1);
    await recoverAbandonedOrders();
    await recoverAbandonedOrders();
    check('un solo recordatorio de compra abandonada', (await db.select().from(T.ticketDeliveries).where(and(eq(T.ticketDeliveries.orderId, (await orderRow(o8.order.publicId)).id), eq(T.ticketDeliveries.kind, 'payment_recovery')))).length === 1);
    await pay(o8.order.publicId);
    check('pago tardío con cupo igual emite', (await orderRow(o8.order.publicId)).status === 'paid');

    // Panel de ventas, reportes y embudo
    const sale = (await P('GET', `/sales/${o1.order.publicId}`)).data.order;
    check('detalle de venta', sale.answers?.[0]?.value === 'M' && sale.tickets.length === 2 && sale.addons.length === 2, sale);
    await W('POST', `/events/${ev.slug}/track`, { kind: 'view', source: 'instagram' });
    const funnel = (await P('GET', `/events/${ev.id}/funnel`)).data;
    check('embudo por origen', funnel.views === 1 && funnel.bySource.some((s: any) => s.source === 'instagram' && s.paidOrders === 1), funnel);
    const reports = (await P('GET', '/reports?rangeDays=30')).data;
    const sales = (await P('GET', '/sales')).data;
    check('reportes y ventas cuadran', reports.ok && reports.summary.grossRevenue === sales.summary.paidGross, { r: reports.summary, s: sales.summary });
    check('exportar asistentes', (await P('GET', `/events/${ev.id}/attendees/export`)).type.includes('csv'));

    // ── QR dinámico, liberación diferida, sin conexión y abono ──
    const other = await makeEvent('Segundo día', { settings: { dynamicQr: true } });
    const dyn = await makeEvent('Dinámico', { settings: { dynamicQr: true }, ticketTypes: [{ name: 'Abono', kind: 'free', price: 0, quantity: 10, passEventIds: [other.id] }] });
    const d1 = await buy(dyn.slug, { items: [{ ticketTypeId: dyn.ticketTypes[0].id, quantity: 1 }] });
    const dv = await view(d1.order);
    const [dt] = await ticketsOf(d1.order.publicId);
    check('QR dinámico: sin QR fijo ni PDF', dv.tickets[0].dynamicKey && !dv.tickets[0].qrDataUrl && (await W('GET', `/orders/${d1.order.publicId}/tickets/${dt!.ticket.publicCode}/pdf?token=${d1.order.accessToken}`)).status === 409);
    check('el código fijo no entra', (await scan(dyn.id, buildQrPayload(rawQr(dt!)))).result === 'invalid');
    const capture = buildDynamicQrPayload(dt!.ticket.publicCode, dv.tickets[0].dynamicKey, Date.now() - 5 * 60_000);
    check('una captura antigua no entra', (await scan(dyn.id, capture)).result === 'invalid');
    const live = () => buildDynamicQrPayload(dt!.ticket.publicCode, dv.tickets[0].dynamicKey);
    check('el abono entra al otro evento', (await scan(other.id, live())).result === 'admitted' && (await scan(other.id, live())).result === 'already_used');
    check('y también al propio', (await scan(dyn.id, live())).result === 'admitted');
    check('pero no a uno no incluido', (await scan(ev.id, live())).result === 'wrong_event');
    const manifest = (await P('GET', `/events/${other.id}/access/manifest`)).data;
    check('lista sin conexión incluye abonos', manifest.tickets.length === 1 && manifest.tickets[0].status === 'used' && manifest.tickets[0].dynamicKey, manifest);
    const later = await makeEvent('QR diferido', { settings: { qrReleaseHours: 24 }, ticketTypes: [{ name: 'Libre', kind: 'free', price: 0, quantity: 10 }] });
    const l1 = await buy(later.slug, { items: [{ ticketTypeId: later.ticketTypes[0].id, quantity: 1 }] });
    const lv = await view(l1.order);
    check('QR aún no liberado', lv.qrReleaseAt && !lv.tickets[0].qrDataUrl);

    // ── Cambio de fecha: aviso y devolución fuera de plazo ──
    const strict = await makeEvent('Cambia', { settings: { refundRequestsEnabled: false } });
    const s1 = await buy(strict.slug, { items: [{ ticketTypeId: strict.ticketTypes[0].id, quantity: 1 }] });
    await pay(s1.order.publicId);
    check('sin plazo no se puede pedir devolución', !(await view(s1.order)).actions.refundRequest);
    await P('PATCH', `/events/${strict.id}`, { startsAt: hours(300), endsAt: hours(304) });
    check('si cambia la fecha, sí', (await view(s1.order)).actions.refundRequest);
    const extra = await P('POST', `/events/${strict.id}/dates`, { dates: [{ startsAt: hours(400), endsAt: hours(404) }, { startsAt: hours(500), endsAt: hours(504) }] });
    check('agregar fechas', extra.data.created?.length === 2 && (await W('GET', `/events/${strict.slug}`)).data.event.otherDates.length === 2, extra.data);

    // ── Invitación, aprobación y fila ──
    const priv = await makeEvent('Privado', { visibility: 'invite_only', inviteCode: 'Clave-1', ticketTypes: [{ name: 'Lista', kind: 'free', price: 0, quantity: 10, requiresApproval: true }] });
    const locked = (await W('GET', `/events/${priv.slug}`)).data.event;
    check('evento con invitación se muestra bloqueado', locked.hasInviteCode && locked.ticketTypes.length === 0, locked);
    check('con el código se abre', (await W('GET', `/events/${priv.slug}?code=clave-1`)).data.event.ticketTypes.length === 1);
    const listItems = [{ ticketTypeId: priv.ticketTypes[0].id, quantity: 1 }];
    check('comprar sin código', await codeOf(buy(priv.slug, { items: listItems })) === 'INVITE_REQUIRED');
    check('comprar sin aprobación', await codeOf(buy(priv.slug, { inviteCode: 'CLAVE-1', items: listItems })) === 'APPROVAL_REQUIRED');
    await W('POST', `/events/${priv.slug}/access-request`, { ticketTypeId: priv.ticketTypes[0].id, fullName: 'Juan', email: `juan-${tag}@example.test` });
    const [ar] = (await P('GET', `/events/${priv.id}/access-requests`)).data.requests;
    await P('POST', `/events/${priv.id}/access-requests/resolve`, { ids: [ar.id], approve: true });
    const accessPass = buildAccessPass((await db.select().from(T.ticketAccessRequests).where(eq(T.ticketAccessRequests.id, ar.id)))[0]!);
    check('con pase aprobado, una vez', await codeOf(buy(priv.slug, { inviteCode: 'clave-1', accessPass, items: listItems })) === 'OK' && await codeOf(buy(priv.slug, { inviteCode: 'clave-1', accessPass, items: listItems })) === 'APPROVAL_REQUIRED');
    const busy = await makeEvent('Fila', { settings: { queueEnabled: true, queueMaxActive: 1 }, ticketTypes: [{ name: 'Libre', kind: 'free', price: 0, quantity: 10 }] });
    const q = (token?: string) => W('POST', `/events/${busy.slug}/queue`, { token }).then((r) => r.data);
    const [qa] = [await q()];
    const qb = await q();
    check('fila: uno pasa y otro espera', qa.status === 'admitted' && qb.status === 'waiting' && qb.ahead === 0, { qa, qb });
    check('sin turno no compra', await codeOf(buy(busy.slug, { queueToken: qb.token, items: [{ ticketTypeId: busy.ticketTypes[0].id, quantity: 1 }] })) === 'QUEUE_TURN_REQUIRED');
    check('con turno compra', await codeOf(buy(busy.slug, { queueToken: qa.token, items: [{ ticketTypeId: busy.ticketTypes[0].id, quantity: 1 }] })) === 'OK');
    check('y avanza la fila', (await q(qb.token)).status === 'admitted');

    // ── Butacas, taquilla, cortesías y lista de espera ──
    const seated = await makeEvent('Butacas', { settings: { preventOrphanSeats: true }, ticketTypes: [{ name: 'Platea', kind: 'paid', price: 8_000, quantity: 4 }] });
    await P('PUT', `/events/${seated.id}/seat-map`, { name: 'Sala', sections: [{ id: 'a', name: 'Platea', color: '#0E7490', rows: 1, cols: 4, ticketTypeId: seated.ticketTypes[0].id }] });
    const seats = ((await W('GET', `/events/${seated.slug}`)).data.event.seatMap?.seats ?? []).sort((a: any, b: any) => a.posX - b.posX);
    check('mapa de butacas', seats.length === 4, seats);
    const platea = [{ ticketTypeId: seated.ticketTypes[0].id, quantity: 1 }];
    check('la butaca es obligatoria', await codeOf(buy(seated.slug, { items: platea })) === 'SEAT_COUNT_MISMATCH');
    check('no deja una butaca aislada', await codeOf(buy(seated.slug, { items: platea, seatIds: [seats[1].id] })) !== 'OK');
    const box = await P('POST', `/events/${seated.id}/box-office`, { buyerName: 'Taquilla', paymentMethod: 'cash', items: platea, seatIds: [seats[0].id], idempotencyKey: randomUUID(), admitNow: true });
    check('venta en taquilla con ingreso', box.data.ticketCount === 1 && box.data.total === 8_000 && (await ticketsOf(box.data.publicId))[0]!.ticket.status === 'used', box.data);
    const general0 = seated.ticketTypes[0].id;
    const courtesy = await P('POST', `/events/${strict.id}/courtesies`, { batchKey: randomUUID(), ticketTypeId: strict.ticketTypes[0].id, guests: [{ name: 'Invitada Uno', email: `i1-${tag}@example.test` }, { name: 'Invitado Dos', email: `i2-${tag}@example.test` }] });
    check('cortesías', courtesy.data.created === 2 && courtesy.data.failed.length === 0, courtesy.data);
    const race2 = await Promise.all([1, 2, 3].map((i) => codeOf(buy(seated.slug, { buyerEmail: `r${i}-${tag}@example.test`, items: platea, seatIds: [seats[1].id] }))));
    check('una butaca, un solo comprador', race2.filter((r) => r === 'OK').length === 1, race2);
    await W('POST', `/events/${seated.slug}/waitlist`, { email: `w1-${tag}@example.test`, fullName: 'Espera Uno', quantity: 2, ticketTypeId: general0 });
    await W('POST', `/events/${seated.slug}/waitlist`, { email: `w2-${tag}@example.test`, fullName: 'Espera Dos', quantity: 2, ticketTypeId: general0 });
    await autoNotifyWaitlists();
    const wl = (await P('GET', `/events/${seated.id}/waitlist`)).data.entries;
    check('la lista de espera avisa solo a quienes alcanza', wl.filter((e: any) => e.status === 'notified').length === 1, wl);

    // ── Mensajes, seguir, favoritos, opiniones, certificado ──
    sessionUser = user!;
    const orgSlug = pub.organizer.slug;
    check('seguir y guardar', (await W('POST', `/organizers/${orgSlug}/follow`, { active: true })).data.followers === 1 && (await W('POST', `/events/${ev.slug}/favorite`, { active: true })).data.favorite);
    check('mis favoritos', (await W('GET', '/me/community')).data.favorites.length === 1);
    sessionUser = null;
    check('seguir exige sesión', (await W('POST', `/organizers/${orgSlug}/follow`, { active: true })).status === 401);
    const news = await makeEvent('Novedad');
    await new Promise((r) => setTimeout(r, 400));
    const campaign = await P('POST', '/campaigns', { eventId: ev.id, audience: 'all', subject: 'Información importante', body: 'Las puertas abren a las 19:00.' });
    check('mensaje a asistentes', campaign.data.recipients >= 5, campaign.data);
    while (await processCampaigns(40));
    const campaigns = (await P('GET', '/campaigns')).data.campaigns;
    check('aviso a seguidores por evento nuevo', campaigns.some((c: any) => c.kind === 'new_event' && c.eventTitle === news.title && c.recipients === 1), campaigns);
    check('los mensajes terminan de enviarse', campaigns.every((c: any) => c.status === 'sent'));
    const unsub = new URL(buildUnsubscribeUrl(account!.id, `ana-${tag}@example.test`)).searchParams;
    check('darse de baja', (await W('POST', '/email-preferences', { accountId: unsub.get('a'), email: unsub.get('e'), signature: unsub.get('s'), subscribed: false })).data.subscribed === false);
    check('baja con firma falsa', (await W('POST', '/email-preferences', { accountId: unsub.get('a'), email: 'otro@example.test', signature: unsub.get('s'), subscribed: false })).status === 403);
    check('opinar antes de tiempo', (await W('POST', `/orders/${o1.order.publicId}/review?token=${o1.order.accessToken}`, { rating: 5 })).data.code === 'EVENT_NOT_ENDED');
    await db.update(T.ticketEvents).set({ startsAt: new Date(Date.now() - 7_200_000), endsAt: new Date(Date.now() - 3_600_000) }).where(eq(T.ticketEvents.id, ev.id));
    check('opinar', (await W('POST', `/orders/${o1.order.publicId}/review?token=${o1.order.accessToken}`, { rating: 5, comment: 'Excelente' })).status === 200);
    const rev = (await W('GET', `/organizers/${orgSlug}/reviews`)).data.reviews[0];
    check('responder opinión', rev.authorName === 'Ana P.' && (await P('POST', `/reviews/${rev.id}/reply`, { reply: 'Gracias' })).status === 200);
    check('reputación pública', (await W('GET', `/organizers/${orgSlug}`)).data.organizer.rating?.average === 5);
    const cert = await W('GET', `/orders/${o1.order.publicId}/tickets/${t2!.ticket.publicCode}/certificate?token=${o1.order.accessToken}`);
    check('certificado', cert.status === 200 && cert.data.subarray(0, 4).toString() === '%PDF', cert.data);

    // ── Calendario, preguntas, asistentes de IA ──
    const ics = (await W('GET', `/events/${ev.slug}/calendar.ics`)).data.toString();
    check('calendario', ics.startsWith('BEGIN:VCALENDAR') && ics.split('\r\n').every((l: string) => Buffer.byteLength(l) <= 75));
    check('pregunta frecuente sin IA', (await W('POST', `/events/${ev.slug}/ask`, { question: 'Hay estacionamiento?' })).data.answer === 'Sí, gratis.');
    check('IA sin configurar avisa con claridad', (await P('POST', '/assistant/event-draft', { prompt: 'Tocata' })).status === 503);
    const mcp = (await W('POST', '/mcp', { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'search_events', arguments: { query: tag } } })).data;
    const found = JSON.parse(mcp.result.content[0].text).events;
    check('búsqueda desde asistentes no muestra privados', found.length > 0 && !found.some((e: any) => e.slug === priv.slug), found.map((e: any) => e.slug));
    check('notificación MCP sin respuesta', (await W('POST', '/mcp', { jsonrpc: '2.0', method: 'notifications/initialized' })).status === 202);

    // ── Aislamiento y cancelación ──
    const foreign = (await db.select({ id: T.ticketEvents.id }).from(T.ticketEvents).where(sql`${T.ticketEvents.accountId} <> ${account!.id}`).limit(1))[0];
    if (foreign) check('no se accede a eventos de otra cuenta', (await P('GET', `/events/${foreign.id}/funnel`)).status === 404 && (await P('POST', `/events/${foreign.id}/checkin`, { qrPayload: 'ST-AAAAAAAA', deviceId: 'x1', idempotencyKey: randomUUID(), scannedAt: new Date().toISOString() })).status === 404);
    const { cancelTicketEventWithRefunds } = await import('../src/modules/tickets/refunds-and-cancellation.js');
    const cancelled = await cancelTicketEventWithRefunds({ accountId: account!.id, actorUserId: user!.id, eventId: strict.id, reason: 'Prueba', refundPaidOrders: true, gateway });
    check('cancelar devuelve todo', cancelled.summary.refundsApproved === 1 && cancelled.summary.freeOrdersVoided === 2 && (await view(s1.order)).status === 'refunded', cancelled.summary);
    // ── Pago por un monto distinto al de la orden ──
    const { handleMercadoPagoTicketsWebhook } = await import('../src/modules/tickets/payments-webhook.js');
    process.env.MERCADO_PAGO_WEBHOOK_ALLOW_UNSIGNED = 'true';
    const odd = await makeEvent('Monto distinto', { ticketTypes: [{ name: 'General', kind: 'paid', price: 10_000, quantity: 1 }] });
    const oddType = odd.ticketTypes[0].id;
    const { code: cardCode } = (await P('POST', '/gift-cards', { amount: 3_000 })).data.giftCard;
    const oddOrder: any = (await buy(odd.slug, { items: [{ ticketTypeId: oddType, quantity: 1 }], giftCardCode: cardCode })).order;
    const oddRow = await orderRow(oddOrder.publicId);
    const balance = async () => (await db.select().from(T.ticketGiftCards).where(eq(T.ticketGiftCards.id, oddRow.giftCardId!)))[0]!.balance;
    const notice = (id: number, amount: number, fail = false) => handleMercadoPagoTicketsWebhook({
        orderPublicId: oddOrder.publicId, body: { id, type: 'payment', data: { id: `mp-${tag}-${amount}` } },
        gateway: { verifyPaymentServerToServer: async () => {
            if (fail) throw new Error('Mercado Pago caído');
            return { status: 'approved', transaction_amount: amount, currency_id: 'CLP', external_reference: oddRow.id };
        } } as any,
    });
    const noticeId = Date.now();
    check('un aviso que falla pide reintento', oddRow.totalAmount === 7_000 && (await notice(noticeId, 500, true)).statusCode === 500);
    check('al reintentar, el monto distinto se da por recibido', (await notice(noticeId, 500)).statusCode === 200);
    check('la orden queda en revisión sin entradas', (await orderRow(oddOrder.publicId)).status === 'payment_review' && (await ticketsOf(oddOrder.publicId)).length === 0);
    check('el cupo y la tarjeta quedan libres', (await typeRow(oddType)).reservedCount === 0 && (await balance()) === 3_000);
    await notice(noticeId + 1, 500);
    await releaseExpiredTicketReservations();
    check('repetir el aviso no libera dos veces', (await orderRow(oddOrder.publicId)).status === 'payment_review' && (await typeRow(oddType)).reservedCount === 0 && (await balance()) === 3_000);
    const oddDetail = (await P('GET', `/sales/${oddOrder.publicId}`)).data;
    const oddSale = oddDetail.order ?? oddDetail.sale;
    check('el panel muestra lo recibido y permite devolver', oddSale?.receivedAmount === 500 && oddSale.refundEligibility.allowed, oddDetail);
    const nextBuyer: any = (await buy(odd.slug, { items: [{ ticketTypeId: oddType, quantity: 1 }], buyerEmail: `otro-${tag}@example.test` })).order;
    await pay(nextBuyer.publicId);
    check('otra persona puede comprar ese cupo', (await orderRow(nextBuyer.publicId)).status === 'paid');
    refunds.length = 0;
    const oddRefund = await refundTicketOrder({ order: await orderRow(oddOrder.publicId), reason: 'Monto distinto', actorUserId: user!.id, gateway });
    check('se devuelve lo recibido, no el total', oddRefund.amount === 500 && oddRefund.giftCardAmount === 0 && refunds.length === 1 && refunds[0]!.amount === undefined && (await balance()) === 3_000, { oddRefund, refunds });
    const gone = await makeEvent('Cancelado en revisión');
    const goneOrder: any = (await buy(gone.slug, { items: [{ ticketTypeId: gone.ticketTypes[0].id, quantity: 1 }] })).order;
    const goneRow = await orderRow(goneOrder.publicId);
    await applyVerifiedPaymentConfirmation({
        orderId: goneRow.id, provider: 'mercadopago', providerPaymentId: `corto-${tag}`, confirmedVia: 'webhook',
        providerPayload: { status: 'approved', transaction_amount: 900, currency_id: 'CLP', external_reference: goneRow.id },
    });
    const { cancelTicketEventWithRefunds: cancelEvent } = await import('../src/modules/tickets/refunds-and-cancellation.js');
    const broken = { ...gateway, refundPaymentTotal: async () => { throw new Error('caído'); } };
    const goneCancel = await cancelEvent({ accountId: account!.id, actorUserId: user!.id, eventId: gone.id, reason: 'Prueba', refundPaidOrders: true, gateway: broken });
    check('al cancelar, si falla la devolución sigue en revisión', goneCancel.summary.refundsReview === 1 && (await orderRow(goneOrder.publicId)).status === 'payment_review', goneCancel.summary);
    const goneRefund = await refundTicketOrder({ order: await orderRow(goneOrder.publicId), reason: 'Reintento', actorUserId: user!.id, gateway });
    check('el reintento devuelve lo recibido', goneRefund.amount === 900 && (await orderRow(goneOrder.publicId)).status === 'refunded', goneRefund);
    check('la orden queda devuelta', (await orderRow(oddOrder.publicId)).status === 'refunded' && (await typeRow(oddType)).soldCount === 1);

    const drift = await db.execute(sql`SELECT t.name, t.sold_count, t.reserved_count FROM ticket_types t JOIN ticket_events e ON e.id = t.event_id WHERE e.account_id = ${account!.id} AND (t.sold_count < 0 OR t.reserved_count < 0 OR t.sold_count + t.reserved_count > t.quota)`);
    check('ningún cupo queda negativo ni sobrevendido', ((drift as any).rows ?? drift).length === 0);
}

const started = Date.now();
try {
    await run();
} catch (error) {
    failures.push('ejecución');
    console.error(error);
} finally {
    await new Promise((r) => setTimeout(r, 500));
    // Solo borra lo creado por este script (cuentas temporales con correo verifica-…@example.test).
    await db.delete(T.ticketOrders).where(eq(T.ticketOrders.accountId, account!.id));
    await db.delete(T.ticketEvents).where(eq(T.ticketEvents.accountId, account!.id));
    await db.delete(accountUsers).where(eq(accountUsers.accountId, account!.id));
    await db.delete(accounts).where(eq(accounts.id, account!.id));
    await db.delete(users).where(eq(users.id, user!.id));
}
console.log(`\n${passed} comprobaciones correctas, ${failures.length} con error (${Math.round((Date.now() - started) / 1000)} s)`);
process.exit(failures.length ? 1 : 0);
