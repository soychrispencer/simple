'use client';

import { useState, type FormEvent, type ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import { IconAlertTriangle, IconArrowLeft, IconClock, IconMapPin } from '@tabler/icons-react';
import { MenuBrowser, money } from '@/components/public-menu/menu-browser';
import { SheetFrame } from '@/components/public-menu/sheet-frame';
import { CartBar, CartLines, errorsByLine, LastOrderBanner } from '@/components/table-order/cart-parts';
import { OrderProductSheet } from '@/components/table-order/order-product-sheet';
import { useOrderCart } from '@/components/table-order/use-order-cart';
import type { PublicMenu } from '@/lib/public-menu';
import { restoPublicApi, type DeliveryQuote, type DeliveryRecipient, type RestoApiError } from '@/lib/resto-api';

type Step = 'cart' | 'address' | 'confirm';
type Field = keyof DeliveryRecipient;
type Form = Record<Field, string>;

const EMPTY: Form = { name: '', phone: '', street: '', unit: '', city: '', notes: '' };

const toRecipient = (form: Form): DeliveryRecipient => ({
    name: form.name.trim(),
    phone: form.phone.trim(),
    street: form.street.trim(),
    unit: form.unit.trim() || null,
    city: form.city.trim(),
    notes: form.notes.trim() || null,
});

/** Carta con pedido a domicilio: productos → dirección → costo del despacho → confirmar. */
export function DeliveryOrder({ menu }: { menu: PublicMenu }) {
    const router = useRouter();
    const cart = useOrderCart(null, menu);
    const [step, setStep] = useState<Step | null>(null);
    const [form, setForm] = useState<Form>(EMPTY);
    const [note, setNote] = useState('');
    const [quote, setQuote] = useState<DeliveryQuote | null>(null);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
    const [lineErrors, setLineErrors] = useState<Record<string, string>>({});
    const { currency, slug, pricesIncludeTax } = menu.location;
    const blocked = cart.lines.some((line) => !line.available);

    const go = (next: Step | null) => {
        setError(null);
        setStep(next);
    };

    function changeQuantity(id: string, quantity: number) {
        setError(null);
        setLineErrors({});
        cart.setQuantity(id, quantity);
        if (quantity <= 0 && cart.lines.length === 1) go(null);
    }

    function update(field: Field, value: string) {
        setForm((current) => ({ ...current, [field]: value }));
        setFieldErrors((current) => ({ ...current, [field]: '' }));
        // El costo depende de la dirección: con otra, hay que calcularlo de nuevo.
        setQuote(null);
    }

    async function requestQuote(): Promise<DeliveryQuote | null> {
        const result = await restoPublicApi.quoteDelivery(slug, toRecipient(form));
        if (result.ok) {
            setQuote(result.data);
            return result.data;
        }
        setQuote(null);
        setFieldErrors(result.error.details?.fieldErrors ?? {});
        setError(result.error.message);
        setStep('address');
        return null;
    }

    async function submitAddress(event: FormEvent) {
        event.preventDefault();
        if (busy) return;
        if (quote && new Date(quote.expiresAt).getTime() > Date.now()) return go('confirm');
        setBusy(true);
        setError(null);
        setFieldErrors({});
        if (await requestQuote()) setStep('confirm');
        setBusy(false);
    }

    function handlePlaceError(failure: RestoApiError) {
        const byLine = errorsByLine(cart.lines, failure);
        setLineErrors(byLine);
        const productProblem = Object.keys(byLine).length > 0 || Array.isArray(failure.details?.unavailableProductIds);
        if (productProblem) {
            setStep('cart');
            router.refresh();
        }
        setError(Object.keys(byLine).length > 0 ? 'Revisa los productos marcados.' : failure.message);
    }

    async function confirm(event: FormEvent) {
        event.preventDefault();
        if (busy || blocked || !quote || cart.lines.length === 0) return;
        setBusy(true);
        setError(null);
        const body = {
            quoteId: quote.quoteId,
            items: cart.lines.map(({ productId, quantity, optionIds, note: lineNote }) => ({ productId, quantity, optionIds, note: lineNote })),
            note: note.trim() || null,
        };
        const result = await restoPublicApi.placeDeliveryOrder(slug, body, cart.keyFor(body));
        if (result.ok) {
            cart.complete(result.data);
            // Se mantiene "enviando" hasta que carga el seguimiento.
            router.push(`/${slug}/pedido/${result.data.trackingToken}`);
            return;
        }
        if (result.error.details?.reason === 'quote_expired') {
            const previous = quote.feeMinor;
            const fresh = await requestQuote();
            if (fresh) {
                setError(fresh.feeMinor === previous
                    ? 'Pasó un rato y volvimos a calcular el despacho. El costo es el mismo: confirma para enviar.'
                    : `El despacho ahora cuesta ${money(fresh.feeMinor, currency)}. Confirma si estás de acuerdo.`);
            }
        } else handlePlaceError(result.error);
        setBusy(false);
    }

    const alert = error ? (
        <p role="alert" className="flex items-start gap-2 text-sm font-medium text-(--color-error)">
            <IconAlertTriangle size={18} stroke={1.8} className="shrink-0" aria-hidden /> {error}
        </p>
    ) : null;
    const field = (name: Field, label: string, props: React.InputHTMLAttributes<HTMLInputElement>, optional = false) => (
        <label className="block">
            <span className="text-sm font-semibold">{label} {optional ? <span className="font-normal text-fg-muted">(opcional)</span> : null}</span>
            <input className="form-input mt-2" value={form[name]} onChange={(event) => update(name, event.target.value)} aria-invalid={Boolean(fieldErrors[name])} disabled={busy} required={!optional} {...props} />
            {fieldErrors[name] ? <span className="mt-1.5 block text-sm font-medium text-(--color-error)">{fieldErrors[name]}</span> : null}
        </label>
    );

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
            <CartBar cart={cart} currency={currency} onOpen={() => go('cart')} />

            {step ? (
                <SheetFrame label="Tu pedido a domicilio" onClose={() => (busy ? undefined : go(null))}>
                    {step === 'cart' ? (
                        <SheetForm
                            title="Tu pedido"
                            onSubmit={(event) => { event.preventDefault(); go('address'); }}
                            footer={(
                                <>
                                    {alert}
                                    <Row label={`Productos${pricesIncludeTax ? '' : ', sin impuestos'}`} value={money(cart.estimateMinor, currency)} strong />
                                    <button type="submit" className="rm-cta w-full justify-center" disabled={blocked}>Elegir dirección</button>
                                </>
                            )}
                        >
                            <CartLines cart={cart} currency={currency} errors={lineErrors} onChange={changeQuantity} />
                        </SheetForm>
                    ) : step === 'address' ? (
                        <SheetForm
                            title="¿Dónde lo llevamos?"
                            onBack={busy ? undefined : () => go('cart')}
                            onSubmit={submitAddress}
                            footer={(
                                <>
                                    {alert}
                                    <button type="submit" className="rm-cta w-full justify-center" disabled={busy} aria-busy={busy}>{busy ? 'Calculando…' : 'Calcular despacho'}</button>
                                    <p className="text-center text-xs text-fg-muted">Verás el costo antes de confirmar.</p>
                                </>
                            )}
                        >
                            <div className="mt-6 grid gap-4">
                                {field('street', 'Calle y número', { maxLength: 160, autoComplete: 'address-line1', placeholder: 'Ej.: Los Leones 200' })}
                                <div className="grid grid-cols-2 items-end gap-3">
                                    {field('unit', 'Depto', { maxLength: 60, autoComplete: 'address-line2' }, true)}
                                    {field('city', 'Comuna o ciudad', { maxLength: 80, autoComplete: 'address-level2' })}
                                </div>
                                {field('notes', 'Indicaciones', { maxLength: 280, placeholder: 'Ej.: dejar en conserjería' }, true)}
                                <div className="mt-2 grid gap-4 border-t border-border pt-6">
                                    {field('name', 'Tu nombre', { maxLength: 60, autoComplete: 'name' })}
                                    {field('phone', 'Tu teléfono', { maxLength: 30, type: 'tel', autoComplete: 'tel' })}
                                    <p className="-mt-2 text-[13px] text-fg-muted">El repartidor te llama ahí si no te encuentra.</p>
                                </div>
                            </div>
                        </SheetForm>
                    ) : (
                        <SheetForm
                            title="Confirma tu pedido"
                            onBack={busy ? undefined : () => go('address')}
                            onSubmit={confirm}
                            footer={(
                                <>
                                    {alert}
                                    <button type="submit" className="rm-cta w-full justify-center" disabled={busy || blocked || !quote} aria-busy={busy}>{busy ? 'Enviando…' : 'Confirmar pedido'}</button>
                                </>
                            )}
                        >
                            <div className="rm-place mt-6">
                                <IconMapPin size={20} stroke={1.8} aria-hidden className="mt-0.5 shrink-0" />
                                <div className="min-w-0 flex-1">
                                    <p className="text-[15px] font-semibold">{[form.street, form.unit].filter((part) => part.trim()).join(', ')}</p>
                                    <p className="text-sm text-fg-secondary">{form.city} · {form.name}</p>
                                </div>
                                <button type="button" className="h-9 text-sm font-semibold underline underline-offset-4" disabled={busy} onClick={() => go('address')}>Cambiar</button>
                            </div>
                            {quote?.etaMinutes ? (
                                <p className="mt-4 flex items-center gap-2 text-sm text-fg-secondary">
                                    <IconClock size={18} stroke={1.8} aria-hidden /> Reparto de unos {quote.etaMinutes} min, más la preparación.
                                </p>
                            ) : null}
                            <label className="mt-6 block">
                                <span className="text-sm font-semibold">Nota para el local <span className="font-normal text-fg-muted">(opcional)</span></span>
                                <textarea className="form-input mt-2 min-h-20 resize-none py-3" value={note} onChange={(event) => setNote(event.target.value)} maxLength={280} disabled={busy} placeholder="Ej.: sin cubiertos" />
                            </label>
                            {quote ? (
                                <div className="mt-6 grid gap-2 border-t border-border pt-5">
                                    <Row label={`Productos (${cart.count})`} value={money(cart.estimateMinor, currency)} />
                                    <Row label="Despacho" value={money(quote.feeMinor, currency)} />
                                    <Row label={pricesIncludeTax ? 'Total' : 'Total, sin impuestos'} value={money(cart.estimateMinor + quote.feeMinor, currency)} strong />
                                </div>
                            ) : null}
                        </SheetForm>
                    )}
                </SheetFrame>
            ) : null}
        </>
    );
}

function SheetForm({ title, onBack, onSubmit, footer, children }: { title: string; onBack?: () => void; onSubmit: (event: FormEvent) => void; footer: ReactNode; children: ReactNode }) {
    return (
        <form onSubmit={onSubmit} className="flex min-h-0 flex-1 flex-col">
            <div className="min-h-0 flex-1 overflow-y-auto px-6 pb-6 pt-7">
                {onBack ? (
                    <button type="button" onClick={onBack} className="-ml-1 mb-2 inline-flex h-9 items-center gap-1.5 text-sm font-medium text-fg-secondary">
                        <IconArrowLeft size={18} stroke={1.8} aria-hidden /> Volver
                    </button>
                ) : null}
                <h2 className="pr-12 font-display text-2xl font-semibold tracking-tight">{title}</h2>
                {children}
            </div>
            <div className="rm-sheet-footer flex-col items-stretch!">{footer}</div>
        </form>
    );
}

function Row({ label, value, strong = false }: { label: string; value: string; strong?: boolean }) {
    return (
        <div className="flex items-baseline justify-between gap-4">
            <span className={strong ? 'text-sm font-semibold' : 'text-sm text-fg-secondary'}>{label}</span>
            <span className={strong ? 'text-lg font-semibold tabular-nums' : 'text-sm tabular-nums'}>{value}</span>
        </div>
    );
}
