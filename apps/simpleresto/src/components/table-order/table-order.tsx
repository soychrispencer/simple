'use client';

import { useState, type FormEvent } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { IconAlertTriangle, IconArrowRight, IconReceipt2 } from '@tabler/icons-react';
import { MenuBrowser, money } from '@/components/public-menu/menu-browser';
import { SheetFrame } from '@/components/public-menu/sheet-frame';
import type { PublicMenu } from '@/lib/public-menu';
import { restoPublicApi, type PlaceTableOrderInput } from '@/lib/resto-api';
import { OrderProductSheet } from './order-product-sheet';
import { QuantityStepper } from './quantity-stepper';
import { useTableCart } from './use-table-cart';

/** Carta con pedido desde la mesa. Los montos que se ven aquí son estimados. */
export function TableOrder({ tableToken, tableName, menu }: { tableToken: string; tableName: string; menu: PublicMenu }) {
    const router = useRouter();
    const cart = useTableCart(tableToken, menu);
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
        const fieldErrors = result.error.details?.fieldErrors ?? {};
        const byLine: Record<string, string> = {};
        cart.lines.forEach((line, index) => {
            const key = Object.keys(fieldErrors).find((field) => field === `items.${index}` || field.startsWith(`items.${index}.`));
            if (key) byLine[line.id] = fieldErrors[key];
        });
        setLineErrors(byLine);
        setError(Object.keys(byLine).length > 0 ? 'Revisa los productos marcados.' : result.error.message);
        // La carta cambió mientras elegía: se trae la versión actual para marcar lo agotado.
        if (result.error.status === 409 || result.error.status === 404 || Object.keys(byLine).length > 0) router.refresh();
    }

    return (
        <>
            {cart.lastOrder ? (
                <div className="mx-auto w-full max-w-5xl px-5 pt-4 sm:px-8">
                    <Link href={`/${slug}/pedido/${cart.lastOrder.trackingToken}`} className="rm-last-order">
                        <IconReceipt2 size={18} stroke={1.8} aria-hidden />
                        <span className="flex-1">Tu pedido #{cart.lastOrder.number} ya está enviado</span>
                        <span className="inline-flex items-center gap-1 font-semibold">Ver estado <IconArrowRight size={16} stroke={2} aria-hidden /></span>
                    </Link>
                </div>
            ) : null}

            <MenuBrowser
                menu={menu}
                quantities={cart.quantities}
                renderSheet={(product, close) => (
                    <OrderProductSheet key={product.id} product={product} cartFull={cart.full} onAdd={cart.add} onClose={close} />
                )}
            />

            {cart.count > 0 ? (
                <>
                    <div className="h-24" aria-hidden />
                    <div className="rm-cart-bar">
                        <button type="button" className="rm-cta mx-auto w-full max-w-lg" onClick={() => setReviewing(true)}>
                            <span className="rm-cta-count">{cart.count}</span>
                            <span className="flex-1 text-left">Ver mi pedido</span>
                            <span className="tabular-nums">{money(cart.estimateMinor, currency)}</span>
                        </button>
                    </div>
                </>
            ) : null}

            {reviewing ? (
                <SheetFrame label="Tu pedido" onClose={() => (sending ? undefined : setReviewing(false))}>
                    <form onSubmit={send} className="flex min-h-0 flex-1 flex-col">
                        <div className="min-h-0 flex-1 overflow-y-auto px-6 pb-6 pt-7">
                            <h2 className="font-display text-2xl font-semibold tracking-tight">Tu pedido</h2>
                            <p className="mt-1 text-sm text-fg-secondary">Va a {tableName}</p>

                            <ul className="mt-5 grid gap-5">
                                {cart.lines.map((line) => (
                                    <li key={line.id}>
                                        <div className="flex items-start justify-between gap-4">
                                            <div className="min-w-0">
                                                <p className="text-[15px] font-semibold">{line.name}</p>
                                                {line.options.length > 0 ? <p className="mt-0.5 text-sm text-fg-secondary">{line.options.join(', ')}</p> : null}
                                                {line.note ? <p className="ro-note mt-0.5 text-sm">{line.note}</p> : null}
                                            </div>
                                            {line.available ? <span className="shrink-0 text-[15px] font-semibold tabular-nums">{money(line.estimateMinor, currency)}</span> : null}
                                        </div>
                                        {line.available ? (
                                            <div className="mt-2">
                                                <QuantityStepper value={line.quantity} min={0} label={line.name} onChange={(quantity) => changeQuantity(line.id, quantity)} />
                                            </div>
                                        ) : (
                                            <p className="mt-2 flex items-center justify-between gap-3 text-sm">
                                                <span className="font-medium text-(--color-error)">Ya no está disponible</span>
                                                <button type="button" className="h-9 font-semibold underline underline-offset-4" onClick={() => changeQuantity(line.id, 0)}>Quitar</button>
                                            </p>
                                        )}
                                        {lineErrors[line.id] ? <p className="mt-2 text-sm font-medium text-(--color-error)">{lineErrors[line.id]}</p> : null}
                                    </li>
                                ))}
                            </ul>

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
