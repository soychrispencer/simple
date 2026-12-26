'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { IconArrowLeft, IconArrowRight, IconArmchair, IconCheck, IconPaperBag, IconShoppingBag, IconToolsKitchen2 } from '@tabler/icons-react';
import { MediaImage } from '@simple/ui/content';
import { Suggestions } from '@/components/guest/suggestions';
import { money, ProductPrice } from '@/components/public-menu/menu-browser';
import { SheetFrame } from '@/components/public-menu/sheet-frame';
import { CartLines, errorsByLine } from '@/components/table-order/cart-parts';
import { OrderProductSheet } from '@/components/table-order/order-product-sheet';
import { useOrderCart } from '@/components/table-order/use-order-cart';
import { TableQr } from '@/components/tables/table-qr';
import { kioskApi, type PublicKiosk } from '@/lib/growth-api';
import { LanguageProvider, LANGUAGE_NAME, useLanguage, useLocalizedMenu, useT } from '@/lib/i18n';
import type { PublicMenuProduct } from '@/lib/public-menu';
import { restoPublicApi, type PublicOrder } from '@/lib/resto-api';

const REFRESH_MS = 60_000;
/** Sin tocar la pantalla: primero pregunta y después vuelve al inicio. */
const IDLE_MS = 60_000;
const WARNING_SECONDS = 15;
const DONE_SECONDS = 25;
const PAYMENT_POLL_MS = 4_000;
const SIDES = ['counter', 'takeaway'] as const;

/** Trae la carta y la mantiene al día. Si se corta la red, sigue con la última. */
export function KioskScreen({ token }: { token: string }) {
    const [data, setData] = useState<PublicKiosk | null>(null);
    const [error, setError] = useState<{ message: string; final: boolean } | null>(null);
    const load = useCallback(async () => {
        const result = await kioskApi.open(token);
        if (result.ok) setData(result.data);
        setError(result.ok ? null : { message: result.error.message, final: result.error.status === 404 });
    }, [token]);
    useEffect(() => {
        void load();
        const timer = setInterval(() => void load(), REFRESH_MS);
        return () => clearInterval(timer);
    }, [load]);
    // La pantalla del local no debe apagarse. No todos los navegadores lo permiten.
    useEffect(() => {
        const keepAwake = () => { if (document.visibilityState === 'visible') void navigator.wakeLock?.request('screen').catch(() => undefined); };
        keepAwake();
        document.addEventListener('visibilitychange', keepAwake);
        return () => document.removeEventListener('visibilitychange', keepAwake);
    }, []);

    if (error?.final || (error && !data)) {
        return (
            <main className="rz-center">
                <h1 className="rz-title">{error.final ? 'Este tótem no está activo' : 'Sin conexión'}</h1>
                <p className="rz-lead">{error.final ? 'Pide ayuda al personal.' : 'Volveremos a intentar en un momento. También puedes pedir en la caja.'}</p>
            </main>
        );
    }
    if (!data) return <main className="rz-center" role="status"><p className="rz-lead">Cargando…</p></main>;
    return <LanguageProvider languages={data.menu.location.languages}><Kiosk token={token} data={data} onRestart={load} /></LanguageProvider>;
}

type Channel = (typeof SIDES)[number];

function Kiosk({ token, data, onRestart }: { token: string; data: PublicKiosk; onRestart: () => void }) {
    const t = useT();
    const { setLanguage, languages, language } = useLanguage();
    const menu = useLocalizedMenu(data.menu);
    const cart = useOrderCart(null, menu, `totem-${token}`);
    const { clear, keyFor } = cart;
    const [channel, setChannel] = useState<Channel | null>(null);
    const [product, setProduct] = useState<PublicMenuProduct | null>(null);
    const [reviewing, setReviewing] = useState(false);
    const [name, setName] = useState('');
    const [sending, setSending] = useState(false);
    const [error, setError] = useState<{ message: string; lines: Record<string, string> } | null>(null);
    const [order, setOrder] = useState<PublicOrder | null>(null);
    const sections = useMemo(() => menu.categories.map((category, index) => ({ ...category, key: category.id ?? `otros-${index}` })).filter((category) => category.products.length > 0), [menu.categories]);
    const [section, setSection] = useState('');
    const current = sections.find((item) => item.key === section) ?? sections[0];
    const gridRef = useRef<HTMLDivElement>(null);

    /** Deja todo como al principio: nada de un cliente queda para el siguiente. */
    const restart = useCallback(() => {
        clear();
        setChannel(null);
        setProduct(null);
        setReviewing(false);
        setName('');
        setError(null);
        setOrder(null);
        setSection('');
        setLanguage('es');
        onRestart();
    }, [clear, onRestart, setLanguage]);

    async function send() {
        if (!channel || sending) return;
        const input = { channel, customerName: name.trim() || null, note: null, expectedSubtotalMinor: cart.estimateMinor, items: cart.lines.map(({ productId, optionIds, quantity, note }) => ({ productId, optionIds, quantity, note })) };
        setSending(true);
        setError(null);
        const result = await kioskApi.order(token, input, keyFor(input));
        setSending(false);
        if (!result.ok) {
            setError({ message: result.error.message, lines: errorsByLine(cart.lines, result.error) });
            onRestart();
            return;
        }
        clear();
        setReviewing(false);
        setOrder(result.data);
    }

    if (order) return <OrderPlaced token={token} order={order} methods={data.payment} onDone={restart} />;

    if (!data.open) {
        return <main className="rz-center"><p className="rz-brand">{menu.location.name}</p><h1 className="rz-title">{t('Ahora estamos cerrados')}</h1><p className="rz-lead">{t('Vuelve en nuestro horario de atención.')}</p></main>;
    }

    if (!channel) {
        return (
            <main className="rz-center rz-start">
                <div className="rm-hero-glow" aria-hidden />
                <span className="rz-mark" aria-hidden><IconToolsKitchen2 size={36} stroke={1.6} /></span>
                <p className="rz-brand">{menu.location.name}</p>
                <h1 className="rz-title">{t('Pide aquí')}</h1>
                <p className="rz-lead">{t('¿Dónde vas a comer?')}</p>
                <div className="rz-sides">
                    <button type="button" className="rz-side" onClick={() => setChannel('counter')}><IconArmchair size={44} stroke={1.5} aria-hidden />{t('Comer aquí')}</button>
                    <button type="button" className="rz-side" onClick={() => setChannel('takeaway')}><IconPaperBag size={44} stroke={1.5} aria-hidden />{t('Para llevar')}</button>
                </div>
                {languages.length > 1 ? (
                    <div className="rz-languages" role="group" aria-label={t('Idioma')}>
                        {languages.map((item) => <button key={item} type="button" aria-pressed={language === item} onClick={() => setLanguage(item)}>{LANGUAGE_NAME[item]}</button>)}
                    </div>
                ) : null}
            </main>
        );
    }

    return (
        <main className="rz-layout">
            <header className="rz-header">
                <button type="button" className="rz-back" onClick={restart}><IconArrowLeft size={22} stroke={2} aria-hidden /> {t('Empezar de nuevo')}</button>
                <p className="truncate font-semibold">{menu.location.name}, {t(channel === 'counter' ? 'Comer aquí' : 'Para llevar')}</p>
            </header>
            <nav className="rz-nav" aria-label={t('Categorías')}>
                {sections.map((item) => (
                    <button key={item.key} type="button" aria-pressed={item.key === current?.key} onClick={() => { setSection(item.key); gridRef.current?.scrollTo({ top: 0 }); }}>{item.name}</button>
                ))}
            </nav>
            <div className="rz-products" ref={gridRef}>
                {current ? (
                    <>
                        <h1 className="rz-section">{current.name}</h1>
                        <ul className="rz-grid">
                            {current.products.map((item) => {
                                const quantity = cart.quantities.get(item.id) ?? 0;
                                return (
                                    <li key={item.id}>
                                        <button type="button" className="rz-product" data-selected={quantity > 0} disabled={!item.available} onClick={() => setProduct(item)}>
                                            <span className="rz-photo">{item.imageUrl ? <MediaImage src={item.imageUrl} alt="" /> : <IconToolsKitchen2 size={36} stroke={1.3} aria-hidden />}</span>
                                            <span className="rz-product-name">{item.name}</span>
                                            {item.description ? <span className="rz-product-text">{item.description}</span> : null}
                                            <span className="rz-product-price">{item.available ? <ProductPrice product={item} /> : t('Agotado hoy')}</span>
                                            {item.available && item.promo ? <span className="rm-tag mx-1.5 mt-2 w-fit">{item.promo}</span> : null}
                                            {quantity > 0 ? <span className="rz-count">{quantity}</span> : null}
                                        </button>
                                    </li>
                                );
                            })}
                        </ul>
                    </>
                ) : <p className="rz-lead">{t('El menú se está preparando')}</p>}
            </div>
            <footer className="rz-footer">
                <button type="button" className="rm-cta rz-cta w-full" disabled={cart.count === 0} onClick={() => setReviewing(true)}>
                    <IconShoppingBag size={26} stroke={1.8} aria-hidden />
                    <span className="flex-1 text-left">{cart.count === 0 ? t('Elige algo para empezar') : t('Ver mi pedido')}</span>
                    {cart.count > 0 ? <span className="tabular-nums">{money(cart.estimateMinor, menu.location.currency)}</span> : null}
                </button>
            </footer>

            {product ? <OrderProductSheet product={product} cartFull={cart.full} onAdd={cart.add} onClose={() => setProduct(null)} /> : null}
            {reviewing ? (
                <SheetFrame label={t('Tu pedido')} onClose={() => setReviewing(false)}>
                    <div className="min-h-0 flex-1 overflow-y-auto px-6 pb-6 pt-6">
                        <h2 className="pr-10 text-2xl font-semibold tracking-tight">{t('Tu pedido')}</h2>
                        <CartLines cart={cart} currency={menu.location.currency} errors={error?.lines ?? {}} onChange={cart.setQuantity} />
                        <Suggestions menu={menu} cart={cart} />
                        <label className="mt-7 block border-t border-border pt-6">
                            <span className="text-sm font-semibold">{t('Tu nombre, para llamarte (opcional)')}</span>
                            <input className="form-input mt-2 h-14 text-lg" value={name} maxLength={60} autoComplete="off" onChange={(event) => setName(event.target.value)} />
                        </label>
                        {error ? <p role="alert" className="mt-4 text-base font-medium text-(--color-error)">{error.message}</p> : null}
                    </div>
                    <div className="rm-sheet-footer">
                        <button type="button" className="rm-cta rz-cta w-full" disabled={sending || cart.count === 0 || cart.lines.some((line) => !line.available)} onClick={() => void send()}>
                            <span className="flex-1 text-left">{sending ? t('Enviando…') : t('Hacer el pedido')}</span>
                            <span className="tabular-nums">{money(cart.estimateMinor, menu.location.currency)}</span>
                            <IconArrowRight size={22} stroke={2} aria-hidden />
                        </button>
                    </div>
                </SheetFrame>
            ) : null}
            <IdleGuard onExpire={restart} />
        </main>
    );
}

/** Nadie toca la pantalla: avisa y, si nadie responde, la deja lista para el siguiente. */
function IdleGuard({ onExpire }: { onExpire: () => void }) {
    const t = useT();
    const [left, setLeft] = useState<number | null>(null);
    const last = useRef(0);
    useEffect(() => {
        const touch = () => { last.current = Date.now(); setLeft(null); };
        touch();
        const events = ['pointerdown', 'keydown', 'scroll'] as const;
        events.forEach((event) => document.addEventListener(event, touch, { capture: true, passive: true }));
        const timer = setInterval(() => {
            const over = Date.now() - last.current - IDLE_MS;
            if (over < 0) return;
            const remaining = WARNING_SECONDS - Math.floor(over / 1000);
            if (remaining <= 0) onExpire();
            else setLeft(remaining);
        }, 500);
        return () => {
            events.forEach((event) => document.removeEventListener(event, touch, { capture: true }));
            clearInterval(timer);
        };
    }, [onExpire]);
    if (left === null) return null;
    return (
        <div className="rz-idle" role="alertdialog" aria-label={t('¿Sigues ahí?')}>
            <p className="rz-title">{t('¿Sigues ahí?')}</p>
            <p className="rz-lead">{t('Tu pedido se borrará en {n} segundos.', { n: left })}</p>
            <button type="button" className="rm-cta rz-cta">{t('Seguir pidiendo')}</button>
        </div>
    );
}

const newGuestKey = () => Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) => byte.toString(16).padStart(2, '0')).join('');

function OrderPlaced({ token, order: placed, methods, onDone }: { token: string; order: PublicOrder; methods: PublicKiosk['payment']; onDone: () => void }) {
    const t = useT();
    const [order, setOrder] = useState(placed);
    const [checkoutUrl, setCheckoutUrl] = useState<string | null>(null);
    const [atTerminal, setAtTerminal] = useState(false);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [left, setLeft] = useState(DONE_SECONDS);
    const { trackingToken } = placed;
    const paid = order.payment?.status === 'paid';
    /** Mientras paga con su teléfono hay más tiempo antes de volver al inicio. */
    const waiting = (checkoutUrl !== null || atTerminal) && !paid;
    useEffect(() => {
        setLeft(waiting ? 180 : DONE_SECONDS);
        const timer = setInterval(() => setLeft((value) => value - 1), 1000);
        return () => clearInterval(timer);
    }, [waiting]);
    useEffect(() => { if (left <= 0) onDone(); }, [left, onDone]);
    useEffect(() => {
        if (!waiting) return;
        const timer = setInterval(() => void restoPublicApi.syncPayment(trackingToken).then((result) => { if (result.ok) setOrder(result.data); }), PAYMENT_POLL_MS);
        return () => clearInterval(timer);
    }, [trackingToken, waiting]);
    async function pay() {
        setBusy(true);
        setError(null);
        // Identificador nuevo por pedido: esta pantalla no es el teléfono de nadie.
        const result = await restoPublicApi.paymentLink(trackingToken, { guestKey: newGuestKey(), split: null, tipMinor: 0 });
        setBusy(false);
        if (!result.ok) return setError(result.error.message);
        setOrder(result.data.order);
        setCheckoutUrl(result.data.checkoutUrl);
    }
    async function payByCard() {
        setBusy(true);
        setError(null);
        const result = await kioskApi.payByCard(token, trackingToken);
        setBusy(false);
        if (!result.ok) return setError(result.error.message);
        setOrder(result.data);
        setAtTerminal(true);
    }
    return (
        <main className="rz-center">
            <span className="rz-mark" data-tone="success" aria-hidden><IconCheck size={36} stroke={2.2} /></span>
            <p className="rz-lead">{paid ? t('Pago recibido') : t('Pedido enviado')}{order.customerName ? `, ${order.customerName}` : ''}</p>
            <p className="rz-number">#{order.number}</p>
            {waiting && checkoutUrl === null ? <p className="rz-lead">{t('Paga {amount} en la terminal que está a tu lado.', { amount: money(order.totalMinor, order.currency) })}</p> : waiting ? (
                <>
                    <p className="rz-lead">{t('Escanea para pagar {amount} con Mercado Pago', { amount: money(order.totalMinor, order.currency) })}</p>
                    <div className="rz-qr"><TableQr value={checkoutUrl ?? ''} label={t('Código para pagar')} /></div>
                </>
            ) : <p className="rz-lead">{paid ? t('Te llamaremos cuando esté listo.') : t('Paga {amount} en la caja con este número.', { amount: money(order.totalMinor, order.currency) })}</p>}
            {error ? <p role="alert" className="rz-lead">{error}</p> : null}
            <div className="rz-actions">
                {methods.card && !waiting && !paid ? <button type="button" className="rm-cta rz-cta" disabled={busy} onClick={() => void payByCard()}>{busy ? t('Un momento…') : t('Pagar con tarjeta')}</button> : null}
                {methods.qr && !waiting && !paid ? <button type="button" className={methods.card ? 'rz-back' : 'rm-cta rz-cta'} disabled={busy} onClick={() => void pay()}>{busy ? t('Un momento…') : t('Pagar aquí con mi teléfono')}</button> : null}
                <button type="button" className="rz-back" onClick={onDone}>{waiting ? t('Pagar en la caja') : t('Listo')} ({Math.max(0, left)})</button>
            </div>
        </main>
    );
}
