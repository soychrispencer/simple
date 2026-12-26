'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { IconReceipt, IconSearch, IconX } from '@tabler/icons-react';
import { MediaImage } from '@simple/ui/content';
import { formatMoney, type CurrencyCode } from '@simple/utils';
import { PanelButton, PanelEmptyState, PanelNotice, PanelPageFrame, SkeletonCard, useToast } from '@simple/ui/panel';
import { useLiveOrders } from '@/components/live-orders-context';
import { useResto } from '@/components/resto-context';
import { errorsByLine } from '@/components/table-order/cart-parts';
import { OrderProductSheet } from '@/components/table-order/order-product-sheet';
import { useOrderCart } from '@/components/table-order/use-order-cart';
import { LeftTag, ProductPrice } from '@/components/public-menu/menu-browser';
import { SheetFrame } from '@/components/public-menu/sheet-frame';
import { CheckoutModal } from '@/components/till/checkout-modal';
import { RestoPageHeader } from '@/components/ui/resto-page-header';
import type { PublicMenu, PublicMenuProduct } from '@/lib/public-menu';
import { createIdempotencyKey, restoCatalogApi, restoOrderingApi, type PlaceStaffOrderInput, type RestoLocation, type RestoOrder } from '@/lib/resto-api';
import { enqueueSale, releaseSale, type QueuedSale } from '@/lib/offline-queue';
import { toStaffMenu } from '@/lib/staff-menu';
import { SaleCart, type SaleDestination } from './sale-cart';
import { SaleDone } from './sale-done';
import { OfflineSale } from './offline-sale';

const normalize = (value: string) => value.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

/** Venta rápida: buscar, tocar, cobrar. También la usa el garzón para sumar a una mesa. */
export function SellScreen() {
    const { activeLocation } = useResto();
    const [menu, setMenu] = useState<PublicMenu | null>(null);
    const [error, setError] = useState<string | null>(null);
    const location = activeLocation;

    const load = useCallback(async () => {
        if (!location) return;
        const result = await restoCatalogApi.get(location.id);
        if (result.ok) {
            setMenu(toStaffMenu(location, result.data));
            setError(null);
        } else setError(result.error.message);
    }, [location]);
    useEffect(() => {
        void load();
        // Los precios por horario cambian solos aunque nadie toque la pantalla.
        const timer = setInterval(() => void load(), 5 * 60_000);
        return () => clearInterval(timer);
    }, [load]);

    if (!location) return null;
    return (
        <PanelPageFrame>
            <RestoPageHeader title="Vender" />
            {menu ? menu.categories.length > 0 ? <SellBoard key={location.id} location={location} menu={menu} onStaleMenu={load} /> : (
                <PanelEmptyState
                    className="mt-8"
                    illustration={<IconReceipt size={28} stroke={1.6} />}
                    title="Tu carta aún no tiene productos a la venta"
                    description="Publica al menos un producto y aparecerá aquí."
                    action={<Link href="/panel/menu" className="rp-cta">Ir a la carta</Link>}
                />
            ) : error ? (
                <div className="mt-8 grid justify-items-start gap-3">
                    <PanelNotice tone="error">{error}</PanelNotice>
                    <PanelButton variant="secondary" onClick={() => void load()}>Reintentar</PanelButton>
                </div>
            ) : <div className="mt-8" role="status"><span className="sr-only">Cargando la carta…</span><SkeletonCard /></div>}
        </PanelPageFrame>
    );
}

function SellBoard({ location, menu, onStaleMenu }: { location: RestoLocation; menu: PublicMenu; onStaleMenu: () => Promise<void> }) {
    const { can, state } = useResto();
    const live = useLiveOrders();
    const { toast } = useToast();
    const cart = useOrderCart(null, menu, 'venta');
    const presetTable = useSearchParams().get('mesa');
    const [destination, setDestination] = useState<SaleDestination>(presetTable ? { channel: 'table', tableId: presetTable } : { channel: 'counter', tableId: null });
    const [customerName, setCustomerName] = useState('');
    const [note, setNote] = useState('');
    const [courses, setCourses] = useState<Record<string, number> | null>(null);
    const [query, setQuery] = useState('');
    const [category, setCategory] = useState<string | null>(null);
    const [sheet, setSheet] = useState<PublicMenuProduct | null>(null);
    const [cartOpen, setCartOpen] = useState(false);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [lineErrors, setLineErrors] = useState<Record<string, string>>({});
    const [placed, setPlaced] = useState<RestoOrder | null>(null);
    const [charging, setCharging] = useState(false);
    const [offline, setOffline] = useState<QueuedSale | null>(null);

    const money = (amountMinor: number) => formatMoney({ amountMinor, currency: location.currency as CurrencyCode });
    const canCharge = location.flags.settlement && can('payments:capture');

    const sections = useMemo(() => {
        const term = normalize(query.trim());
        return menu.categories
            .filter((section) => term || !category || (section.id ?? 'otros') === category)
            .map((section) => ({ ...section, products: term ? section.products.filter((product) => normalize(product.name).includes(term)) : section.products }))
            .filter((section) => section.products.length > 0);
    }, [category, menu.categories, query]);

    function pick(product: PublicMenuProduct) {
        if (!product.available) return;
        setPlaced(null);
        closeOffline();
        if (product.modifierGroups.length > 0) setSheet(product);
        else if (cart.full && !cart.quantities.has(product.id)) toast('El pedido llegó al máximo de productos.', 'error');
        else cart.add({ productId: product.id, optionIds: [], quantity: 1, note: null });
    }

    /** Deja que la venta guardada se envíe. */
    function closeOffline() {
        if (offline) releaseSale(offline.id);
        setOffline(null);
    }

    function keepOffline(body: PlaceStaffOrderInput): boolean {
        if (state.status !== 'ready') return false;
        const { pricesIncludeTax, taxRateBasisPoints } = location.settings;
        const table = live.tables.find((item) => item.id === body.tableId);
        const sale: QueuedSale = {
            id: crypto.randomUUID(), userId: state.context.user.id, locationId: location.id, createdAt: new Date().toISOString(),
            title: table?.name ?? body.customerName ?? (body.channel === 'takeaway' ? 'Para llevar' : 'En el local'),
            lines: cart.lines.map((line) => `${line.quantity} × ${line.name}${line.options.length > 0 ? ` (${line.options.join(', ')})` : ''}${line.note ? `, ${line.note}` : ''}`),
            totalMinor: cart.estimateMinor + (pricesIncludeTax ? 0 : Math.round((cart.estimateMinor * taxRateBasisPoints) / 10_000)),
            order: { body, key: cart.keyFor(body) }, sent: null, payment: null, error: null,
        };
        if (!enqueueSale(sale, true)) return false;
        cart.clear();
        setCustomerName('');
        setNote('');
        setCourses(null);
        setOffline(sale);
        return true;
    }

    async function send(thenCharge: boolean) {
        if (busy || cart.lines.length === 0) return;
        if (destination.channel === 'table' && !destination.tableId) {
            setError('Elige la mesa.');
            return;
        }
        setBusy(true);
        setError(null);
        setLineErrors({});
        const chosen = destination.channel === 'table' && courses ? cart.lines.map((line) => courses[line.id] ?? 1) : [];
        const body = {
            ...destination,
            ...(chosen.some((course) => course > 1) ? { courses: chosen } : {}),
            items: cart.lines.map(({ productId, optionIds, quantity, note: lineNote }) => ({ productId, optionIds, quantity, note: lineNote })),
            customerName: destination.channel === 'table' ? null : customerName.trim() || null,
            note: note.trim() || null,
        };
        const result = await restoOrderingApi.placeOrder(location.id, body, cart.keyFor(body));
        setBusy(false);
        if (!result.ok && result.error.code === 'network' && keepOffline(body)) return;
        if (!result.ok) {
            setLineErrors(errorsByLine(cart.lines, result.error));
            setError(result.error.message);
            void onStaleMenu();
            return;
        }
        cart.complete({ trackingToken: result.data.id, number: result.data.number });
        live.upsertOrder(result.data);
        setCustomerName('');
        setNote('');
        setCourses(null);
        setPlaced(result.data);
        if ('courses' in body) void live.refresh();
        // En el teléfono el resultado vive en la misma hoja del pedido.
        if (thenCharge) setCharging(true);
    }

    const current = placed ? live.orders.find((order) => order.id === placed.id) ?? placed : null;

    async function serve(order: RestoOrder) {
        setBusy(true);
        const result = await restoOrderingApi.serveOrder(location.id, order.id, order.version, createIdempotencyKey('serve-order'));
        setBusy(false);
        if (!result.ok) {
            toast(result.error.message, 'error');
            void live.refresh();
            return;
        }
        live.upsertOrder(result.data);
        toast(`Pedido #${order.number} entregado.`, 'success');
    }

    const reset = () => {
        closeOffline();
        setPlaced(null);
        setCartOpen(false);
    };
    const side = offline ? (
        <OfflineSale sale={offline} location={location} canCharge={canCharge && offline.order?.body.channel !== 'table'} money={money} onNew={reset} />
    ) : current ? (
        <SaleDone order={current} location={location} busy={busy} canCharge={canCharge} money={money} onCharge={() => setCharging(true)} onServe={() => void serve(current)} onNew={reset} />
    ) : (
        <SaleCart
            cart={cart}
            tables={location.settings.capabilities.hasTables ? live.tables : []}
            destination={destination}
            customerName={customerName}
            note={note}
            errors={lineErrors}
            error={error}
            busy={busy}
            canCharge={canCharge}
            money={money}
            onDestination={(next) => { setDestination(next); setError(null); }}
            onCustomerName={setCustomerName}
            onNote={setNote}
            courses={courses}
            onCourses={setCourses}
            onSend={(thenCharge) => void send(thenCharge)}
        />
    );

    return (
        <div className="rs-layout mt-6">
            <div className="min-w-0">
                <div className="rs-search">
                    <IconSearch size={20} stroke={1.8} aria-hidden />
                    <input type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Buscar producto" aria-label="Buscar producto" onKeyDown={(event) => {
                        const only = sections.flatMap((section) => section.products);
                        if (event.key === 'Enter' && query.trim() && only.length === 1) {
                            pick(only[0]);
                            setQuery('');
                        }
                    }} />
                    {query ? <button type="button" onClick={() => setQuery('')} aria-label="Borrar búsqueda"><IconX size={18} stroke={2} /></button> : null}
                </div>
                {menu.categories.length > 1 && !query ? (
                    <div className="rs-categories" role="group" aria-label="Categorías">
                        <button type="button" className="rt-chip" aria-pressed={category === null} onClick={() => setCategory(null)}>Todo</button>
                        {menu.categories.map((section) => {
                            const id = section.id ?? 'otros';
                            return <button key={id} type="button" className="rt-chip" aria-pressed={category === id} onClick={() => setCategory(id)}>{section.name}</button>;
                        })}
                    </div>
                ) : null}
                {sections.length === 0 ? <p className="rp-surface rp-dashed mt-5 px-5 py-8 text-center text-sm text-fg-muted">Nada coincide con “{query}”.</p> : sections.map((section) => (
                    <section key={section.id ?? 'otros'} className="mt-6">
                        <h2 className="mb-3 text-lg font-semibold tracking-tight">{section.name}</h2>
                        <ul className="rs-grid">
                            {section.products.map((product) => {
                                const quantity = cart.quantities.get(product.id) ?? 0;
                                return (
                                    <li key={product.id}>
                                        <button type="button" className="rs-product" data-selected={quantity > 0} disabled={!product.available} onClick={() => pick(product)}>
                                            {product.imageUrl ? <MediaImage src={product.imageUrl} alt="" /> : null}
                                            <span className="rs-product-name">{product.name}</span>
                                            <span className="rs-product-price">{product.available ? <ProductPrice product={product} /> : 'Agotado'}</span>
                                            {product.available && (product.promo || product.left !== null) ? <span className="mt-1.5 flex flex-wrap gap-1">{product.promo ? <span className="rm-tag">{product.promo}</span> : null}<LeftTag product={product} /></span> : null}
                                            {quantity > 0 ? <span className="rs-product-count" aria-label={`${quantity} en el pedido`}>{quantity}</span> : null}
                                        </button>
                                    </li>
                                );
                            })}
                        </ul>
                    </section>
                ))}
            </div>

            <aside className="rs-side" aria-label="Pedido">{side}</aside>

            {cart.count > 0 ? (
                <div className="rs-bar">
                    <button type="button" className="rm-cta w-full" onClick={() => setCartOpen(true)}>
                        <span className="rm-cta-count">{cart.count}</span>
                        <span className="flex-1 text-left">Ver pedido</span>
                        <span className="tabular-nums">{money(cart.estimateMinor)}</span>
                    </button>
                </div>
            ) : null}
            {cartOpen && !charging ? (
                <div className="lg:hidden">
                    <SheetFrame label="Pedido" onClose={current || offline ? reset : () => setCartOpen(false)}>
                        <div className="overflow-y-auto p-5 pt-16">{side}</div>
                    </SheetFrame>
                </div>
            ) : null}

            {sheet ? (
                <OrderProductSheet product={sheet} cartFull={cart.full} onAdd={cart.add} onClose={() => setSheet(null)} />
            ) : null}
            <CheckoutModal open={charging && current !== null} location={location} orders={current ? [current] : []} onClose={() => setCharging(false)} />
        </div>
    );
}
