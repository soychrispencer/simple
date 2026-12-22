'use client';

import { useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { IconAlertTriangle } from '@tabler/icons-react';
import { MenuBrowser, money } from '@/components/public-menu/menu-browser';
import { SheetFrame } from '@/components/public-menu/sheet-frame';
import type { PublicMenu } from '@/lib/public-menu';
import { restoPublicApi, type PlaceTableOrderInput } from '@/lib/resto-api';
import { OrderProductSheet } from './order-product-sheet';
import { CartBar, CartLines, errorsByLine, LastOrderBanner } from './cart-parts';
import { useOrderCart } from './use-order-cart';

/** Carta con pedido desde la mesa. Los montos que se ven aquí son estimados. */
export function TableOrder({ tableToken, tableName, menu }: { tableToken: string; tableName: string; menu: PublicMenu }) {
    const router = useRouter();
    const cart = useOrderCart(tableToken, menu);
    const [reviewing, setReviewing] = useState(false);
    const [customerName, setCustomerName] = useState('');
    const [note, setNote] = useState('');
    const [sending, setSending] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [lineErrors, setLineErrors] = useState<Record<string, string>>({});
    const { currency, slug } = menu.location;
    const blocked = cart.lines.some((line) => !line.available);

    function changeQuantity(id: string, quantity: number) {
        setError(null);
        setLineErrors({});
        cart.setQuantity(id, quantity);
        if (quantity <= 0 && cart.lines.length === 1) setReviewing(false);
    }

    async function send(event: FormEvent) {
        event.preventDefault();
        if (sending || blocked || cart.lines.length === 0) return;
        setSending(true);
        setError(null);
        setLineErrors({});
        const body: PlaceTableOrderInput = {
            items: cart.lines.map(({ productId, quantity, optionIds, note: lineNote }) => ({ productId, quantity, optionIds, note: lineNote })),
            customerName: customerName.trim() || null,
            note: note.trim() || null,
        };
        const result = await restoPublicApi.placeTableOrder(tableToken, body, cart.keyFor(body));
        if (result.ok) {
            cart.complete(result.data);
            // Se mantiene "enviando" hasta que carga el seguimiento.
            router.push(`/${slug}/pedido/${result.data.trackingToken}`);
            return;
        }
        setSending(false);
        const byLine = errorsByLine(cart.lines, result.error);
        setLineErrors(byLine);
        setError(Object.keys(byLine).length > 0 ? 'Revisa los productos marcados.' : result.error.message);
        // La carta cambió mientras elegía: se trae la versión actual para marcar lo agotado.
        if (result.error.status === 409 || result.error.status === 404 || Object.keys(byLine).length > 0) router.refresh();
    }

    return (
        <>
            <LastOrderBanner slug={slug} order={cart.lastOrder} />

            <MenuBrowser
                menu={menu}
                quantities={cart.quantities}
                renderSheet={(product, close) => (
                    <OrderProductSheet key={product.id} product={product} cartFull={cart.full} onAdd={cart.add} onClose={close} />
                )}
            />

            <CartBar cart={cart} currency={currency} onOpen={() => setReviewing(true)} />

            {reviewing ? (
                <SheetFrame label="Tu pedido" onClose={() => (sending ? undefined : setReviewing(false))}>
                    <form onSubmit={send} className="flex min-h-0 flex-1 flex-col">
                        <div className="min-h-0 flex-1 overflow-y-auto px-6 pb-6 pt-7">
                            <h2 className="font-display text-2xl font-semibold tracking-tight">Tu pedido</h2>
                            <p className="mt-1 text-sm text-fg-secondary">Va a {tableName}</p>

                            <CartLines cart={cart} currency={currency} errors={lineErrors} onChange={changeQuantity} />

                            <div className="mt-7 grid gap-4 border-t border-border pt-6">
                                <label className="block">
                                    <span className="text-sm font-semibold">Tu nombre <span className="font-normal text-fg-muted">(opcional)</span></span>
                                    <input className="form-input mt-2" value={customerName} onChange={(event) => setCustomerName(event.target.value)} maxLength={60} autoComplete="given-name" />
                                </label>
                                <label className="block">
                                    <span className="text-sm font-semibold">Nota del pedido <span className="font-normal text-fg-muted">(opcional)</span></span>
                                    <textarea className="form-input mt-2 min-h-20 resize-none py-3" value={note} onChange={(event) => setNote(event.target.value)} maxLength={280} placeholder="Ej.: traer todo junto" />
                                </label>
                            </div>
                        </div>

                        <div className="rm-sheet-footer flex-col items-stretch!">
                            {error ? (
                                <p role="alert" className="flex items-start gap-2 text-sm font-medium text-(--color-error)">
                                    <IconAlertTriangle size={18} stroke={1.8} className="shrink-0" aria-hidden /> {error}
                                </p>
                            ) : null}
                            <div className="flex items-baseline justify-between">
                                <span className="text-sm text-fg-secondary">
                                    Total estimado{menu.location.pricesIncludeTax ? '' : ', sin impuestos'}
                                </span>
                                <span className="text-lg font-semibold tabular-nums">{money(cart.estimateMinor, currency)}</span>
                            </div>
                            <button type="submit" className="rm-cta w-full justify-center" disabled={sending || blocked} aria-busy={sending}>
                                {sending ? 'Enviando…' : 'Enviar pedido'}
                            </button>
                            <p className="text-center text-xs text-fg-muted">Pagas en el local, como siempre.</p>
                        </div>
                    </form>
                </SheetFrame>
            ) : null}
        </>
    );
}
