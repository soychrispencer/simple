'use client';

import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { MenuBrowser, money } from '@/components/public-menu/menu-browser';
import { SheetFrame } from '@/components/public-menu/sheet-frame';
import { CartBar, CartLines, errorsByLine, LastOrderBanner } from '@/components/table-order/cart-parts';
import { OrderProductSheet } from '@/components/table-order/order-product-sheet';
import { useOrderCart } from '@/components/table-order/use-order-cart';
import { useLanguage, useLocalizedMenu, type Language } from '@/lib/i18n';
import type { PublicMenu } from '@/lib/public-menu';
import { restoPublicApi, type PickupSlots } from '@/lib/resto-api';
import { SheetAlert, SheetForm, SheetRow } from './sheet-form';
import { CouponField, useCoupon } from './coupon-field';
import { Suggestions } from './suggestions';

const LOCALE: Record<Language, string> = { es: 'es-CL', en: 'en-GB', pt: 'pt-BR' };

/** Carta con pedido para retirar: productos → cuándo y quién → confirmar. */
export function PickupOrder({ menu: original }: { menu: PublicMenu }) {
    const menu = useLocalizedMenu(original);
    const { t, language } = useLanguage();
    const router = useRouter();
    const cart = useOrderCart(null, menu);
    const [step, setStep] = useState<'cart' | 'details' | null>(null);
    const [options, setOptions] = useState<PickupSlots | null>(null);
    const [scheduledFor, setScheduledFor] = useState<string | null>(null);
    const [name, setName] = useState('');
    const [phone, setPhone] = useState('');
    const [note, setNote] = useState('');
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
    const [lineErrors, setLineErrors] = useState<Record<string, string>>({});
    const { currency, slug, pricesIncludeTax, timezone } = menu.location;
    const coupon = useCoupon(slug, cart.estimateMinor);
    const blocked = cart.lines.some((line) => !line.available);

    async function loadSlots() {
        const result = await restoPublicApi.pickupSlots(slug);
        if (!result.ok) return setError(result.error.message);
        setOptions(result.data);
        // La hora elegida pudo pasar mientras se llenaban los datos.
        setScheduledFor((current) => (current && result.data.slots.includes(current) ? current : result.data.asap ? null : result.data.slots[0] ?? null));
    }
    useEffect(() => {
        if (step === 'details') void loadSlots();
    }, [step]);

    /** Horas agrupadas por día, en la zona horaria del local. */
    const days = useMemo(() => {
        const dayKey = new Intl.DateTimeFormat('en-CA', { timeZone: timezone });
        const today = dayKey.format(new Date());
        const tomorrow = dayKey.format(new Date(Date.now() + 86_400_000));
        const label = new Intl.DateTimeFormat(LOCALE[language], { timeZone: timezone, weekday: 'long', day: 'numeric' });
        const grouped = new Map<string, { label: string; slots: string[] }>();
        for (const slot of options?.slots ?? []) {
            const key = dayKey.format(new Date(slot));
            const entry = grouped.get(key) ?? { label: key === today ? t('Hoy') : key === tomorrow ? t('Mañana') : label.format(new Date(slot)), slots: [] };
            entry.slots.push(slot);
            grouped.set(key, entry);
        }
        return [...grouped.values()];
    }, [language, options, t, timezone]);
    const time = useMemo(() => new Intl.DateTimeFormat(LOCALE[language], { timeZone: timezone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }), [language, timezone]);
    const day = days.find((item) => scheduledFor && item.slots.includes(scheduledFor)) ?? days[0];
    const canSend = Boolean(options && (options.asap || scheduledFor));

    const go = (next: typeof step) => {
        setError(null);
        setStep(next);
    };

    function changeQuantity(id: string, quantity: number) {
        setError(null);
        setLineErrors({});
        cart.setQuantity(id, quantity);
        if (quantity <= 0 && cart.lines.length === 1) go(null);
    }

    async function send(event: FormEvent) {
        event.preventDefault();
        if (busy || blocked || !canSend || cart.lines.length === 0) return;
        setBusy(true);
        setError(null);
        setFieldErrors({});
        const body = {
            items: cart.lines.map(({ productId, quantity, optionIds, note: lineNote }) => ({ productId, quantity, optionIds, note: lineNote })),
            name: name.trim(),
            phone: phone.trim(),
            scheduledFor,
            note: note.trim() || null,
            expectedSubtotalMinor: cart.estimateMinor,
            ...(coupon.code ? { couponCode: coupon.code } : {}),
        };
        const result = await restoPublicApi.placePickupOrder(slug, body, cart.keyFor(body));
        if (result.ok) {
            cart.complete(result.data);
            router.push(`/${slug}/pedido/${result.data.trackingToken}`);
            return;
        }
        setBusy(false);
        const byLine = errorsByLine(cart.lines, result.error);
        setLineErrors(byLine);
        setFieldErrors(result.error.details?.fieldErrors ?? {});
        const { reason, unavailableProductIds } = result.error.details ?? {};
        if (Object.keys(byLine).length > 0 || Array.isArray(unavailableProductIds) || reason === 'price_changed') {
            setStep('cart');
            router.refresh();
        } else if (reason === 'slot_unavailable' || reason === 'closed') await loadSlots();
        setError(Object.keys(byLine).length > 0 ? t('Revisa los productos marcados.') : result.error.message);
    }

    return (
        <>
            <LastOrderBanner slug={slug} order={cart.lastOrder} />
            <MenuBrowser menu={menu} quantities={cart.quantities} renderSheet={(product, close) => <OrderProductSheet key={product.id} product={product} cartFull={cart.full} onAdd={cart.add} onClose={close} />} />
            <CartBar cart={cart} currency={currency} onOpen={() => go('cart')} />

            {step ? (
                <SheetFrame label={t('Tu pedido')} onClose={() => (busy ? undefined : go(null))}>
                    {step === 'cart' ? (
                        <SheetForm
                            title={t('Tu pedido')}
                            subtitle={t('Retirar en el local')}
                            onSubmit={(event) => { event.preventDefault(); go('details'); }}
                            footer={(
                                <>
                                    <SheetAlert>{error}</SheetAlert>
                                    <SheetRow label={t(pricesIncludeTax ? 'Total estimado' : 'Total estimado, sin impuestos')} value={money(cart.estimateMinor - coupon.discountMinor, currency)} strong />
                                    <button type="submit" className="rm-cta w-full justify-center" disabled={blocked}>{t('Continuar')}</button>
                                </>
                            )}
                        >
                            <CartLines cart={cart} currency={currency} errors={lineErrors} onChange={changeQuantity} />
                            <Suggestions menu={menu} cart={cart} />
                            {menu.location.coupons ? <CouponField coupon={coupon} currency={currency} /> : null}
                        </SheetForm>
                    ) : (
                        <SheetForm
                            title={t('¿Cuándo lo retiras?')}
                            onBack={busy ? undefined : () => go('cart')}
                            onSubmit={send}
                            footer={(
                                <>
                                    <SheetAlert>{error}</SheetAlert>
                                    <SheetRow label={t(pricesIncludeTax ? 'Total estimado' : 'Total estimado, sin impuestos')} value={money(cart.estimateMinor - coupon.discountMinor, currency)} strong />
                                    <button type="submit" className="rm-cta w-full justify-center" disabled={busy || blocked || !canSend} aria-busy={busy}>{t(busy ? 'Enviando…' : 'Confirmar pedido')}</button>
                                    <p className="text-center text-xs text-fg-muted">{t('Podrás pagar en línea o en el local.')}</p>
                                </>
                            )}
                        >
                            <fieldset className="mt-5" disabled={busy || !options}>
                                <legend className="sr-only">{t('¿Cuándo lo retiras?')}</legend>
                                <div className="rm-options overflow-hidden rounded-2xl">
                                    {!options || options.asap ? (
                                        <label className="rm-option" data-checked={scheduledFor === null}>
                                            <input type="radio" name="when" checked={scheduledFor === null} onChange={() => setScheduledFor(null)} />
                                            <span className="flex-1">{t('Lo antes posible')}</span>
                                            {options ? <span className="text-sm text-fg-secondary">{t('Listo en unos {n} min', { n: options.prepMinutes })}</span> : null}
                                        </label>
                                    ) : null}
                                    {days.length > 0 ? (
                                        <label className="rm-option" data-checked={scheduledFor !== null}>
                                            <input type="radio" name="when" checked={scheduledFor !== null} onChange={() => setScheduledFor(days[0].slots[0])} />
                                            <span className="flex-1">{t('Elegir hora')}</span>
                                        </label>
                                    ) : null}
                                </div>
                                {options && !options.asap ? <p className="mt-3 text-sm text-fg-secondary">{t('El local está cerrado: elige una hora.')}</p> : null}
                                {scheduledFor && day ? (
                                    <div className="mt-4 grid grid-cols-2 gap-3">
                                        <label className="block">
                                            <span className="text-sm font-semibold">{t('Día')}</span>
                                            <select className="form-input mt-2 capitalize" value={days.indexOf(day)} onChange={(event) => setScheduledFor(days[Number(event.target.value)].slots[0])}>
                                                {days.map((item, index) => <option key={item.label} value={index}>{item.label}</option>)}
                                            </select>
                                        </label>
                                        <label className="block">
                                            <span className="text-sm font-semibold">{t('Hora')}</span>
                                            <select className="form-input mt-2 tabular-nums" value={scheduledFor} onChange={(event) => setScheduledFor(event.target.value)}>
                                                {day.slots.map((slot) => <option key={slot} value={slot}>{time.format(new Date(slot))}</option>)}
                                            </select>
                                        </label>
                                    </div>
                                ) : null}
                            </fieldset>
                            <div className="mt-6 grid gap-4 border-t border-border pt-6">
                                <GuestField label={t('Tu nombre')} error={fieldErrors.name}><input className="form-input mt-2" value={name} onChange={(event) => setName(event.target.value)} minLength={2} maxLength={60} autoComplete="name" required disabled={busy} /></GuestField>
                                <GuestField label={t('Tu teléfono')} error={fieldErrors.phone} hint={t('El local te avisa ahí si pasa algo con tu pedido.')}><input className="form-input mt-2" type="tel" value={phone} onChange={(event) => setPhone(event.target.value)} minLength={6} maxLength={30} autoComplete="tel" required disabled={busy} aria-invalid={Boolean(fieldErrors.phone)} /></GuestField>
                                <GuestField label={<>{t('Nota para el local')} <span className="font-normal text-fg-muted">({t('opcional')})</span></>}><textarea className="form-input mt-2 min-h-20 resize-none py-3" value={note} onChange={(event) => setNote(event.target.value)} maxLength={280} disabled={busy} /></GuestField>
                            </div>
                        </SheetForm>
                    )}
                </SheetFrame>
            ) : null}
        </>
    );
}

function GuestField({ label, error, hint, children }: { label: React.ReactNode; error?: string; hint?: string; children: React.ReactNode }) {
    return (
        <label className="block">
            <span className="text-sm font-semibold">{label}</span>
            {children}
            {error ? <span className="mt-1.5 block text-sm font-medium text-(--color-error)">{error}</span> : hint ? <span className="mt-1.5 block text-[13px] text-fg-muted">{hint}</span> : null}
        </label>
    );
}
