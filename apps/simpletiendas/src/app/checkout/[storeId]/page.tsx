'use client';

import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { IconBuildingBank, IconBuildingStore, IconCreditCard, IconMapPin, IconTruck, type Icon } from '@tabler/icons-react';
import type { AddressBookEntry, TiendaDeliveryMethod, TiendaPaymentMethod, TiendaStoreSummaryView } from '@simple/types';
import { PanelAuthGuard, useAuth } from '@simple/auth';
import {
    createAddressBookEntry,
    fetchAddressBook,
    getCommunesForRegion,
    LOCATION_REGIONS,
} from '@simple/utils';
import { SimpleAction } from '@simple/ui/layout';
import { StoreFrame } from '@/components/layout/store-frame';
import { useCart } from '@/context/cart-context';
import { trackBeginCheckout } from '@/lib/analytics';
import { formatClp } from '@/lib/format';
import {
    createTiendaOrderRequest,
    tiendasFetch,
    type TiendaCheckoutQuoteResponse,
    type TiendaPublicStoreResponse,
} from '@/lib/tiendas-api';

function CheckoutInner() {
    const params = useParams<{ storeId: string }>();
    const router = useRouter();
    const { user } = useAuth();
    const { groupsByStore, clearStoreCart, deliveryLocation, savedCouponsByStore, saveCouponForStore } = useCart();

    const group = useMemo(
        () => groupsByStore.find((g) => g.storeId === params?.storeId) ?? null,
        [groupsByStore, params?.storeId],
    );

    const [storeDetail, setStoreDetail] = useState<TiendaStoreSummaryView | null>(null);
    const [savedAddresses, setSavedAddresses] = useState<AddressBookEntry[]>([]);
    const [deliveryMethod, setDeliveryMethod] = useState<TiendaDeliveryMethod>('shipping');
    const [paymentMethod, setPaymentMethod] = useState<TiendaPaymentMethod>('mercadopago');

    // Dirección de despacho pre-rellenada con la comuna elegida al comprar
    const [recipientName, setRecipientName] = useState(user?.name ?? '');
    const [recipientPhone, setRecipientPhone] = useState(user?.phone ?? '');
    const [regionId, setRegionId] = useState(deliveryLocation.regionId || LOCATION_REGIONS[0]?.id || '');
    const [communeId, setCommuneId] = useState(deliveryLocation.communeId || '');
    const [addressLine1, setAddressLine1] = useState('');
    const [addressLine2, setAddressLine2] = useState('');
    const [saveToAddressBook, setSaveToAddressBook] = useState(true);

    // Cupón pre-cargado si el usuario lo activó en la tienda o en la ficha
    const preSavedCoupon = params?.storeId ? (savedCouponsByStore[params.storeId] ?? null) : null;
    const [couponInput, setCouponInput] = useState(preSavedCoupon ?? '');
    const [appliedCouponCode, setAppliedCouponCode] = useState<string | null>(preSavedCoupon);
    const [buyerNotes, setBuyerNotes] = useState('');

    // Documento tributario SII (Boleta o Factura electrónica)
    const [billingType, setBillingType] = useState<'boleta' | 'factura'>('boleta');
    const [facturaTaxId, setFacturaTaxId] = useState('');
    const [facturaLegalName, setFacturaLegalName] = useState('');
    const [facturaGiro, setFacturaGiro] = useState('');

    // Cotización en servidor
    const [quote, setQuote] = useState<TiendaCheckoutQuoteResponse['quote'] | null>(null);
    const [quoteError, setQuoteError] = useState('');
    const [submitting, setSubmitting] = useState(false);
    const [submitError, setSubmitError] = useState('');

    const communes = useMemo(() => (regionId ? getCommunesForRegion(regionId) : []), [regionId]);
    const selectedRegion = useMemo(() => LOCATION_REGIONS.find((r) => r.id === regionId), [regionId]);
    const selectedCommune = useMemo(() => communes.find((c) => c.id === communeId), [communes, communeId]);

    useEffect(() => {
        if (communes.length && !communes.some((c) => c.id === communeId)) {
            setCommuneId(communes[0]!.id);
        }
    }, [communes, communeId]);

    // Cargar detalle público de tienda + libreta de direcciones personal de Simple
    useEffect(() => {
        if (!group) return;
        trackBeginCheckout({
            valueClp: group.subtotalClp,
            storeName: group.storeName,
            items: group.items.map((it) => ({
                id: it.productId,
                name: it.title,
                priceClp: it.unitPriceClp,
                quantity: it.quantity,
                storeName: group.storeName,
            })),
        });
        void tiendasFetch<TiendaPublicStoreResponse>(`/api/public/tiendas/stores/${encodeURIComponent(group.storeSlug)}`).then((res) => {
            if (res.ok && res.data?.store) {
                const st = res.data.store;
                setStoreDetail(st);
                if (!st.shippingConfig.shippingEnabled && st.shippingConfig.pickupEnabled) {
                    setDeliveryMethod('pickup');
                }
                if (st.mpConnected) setPaymentMethod('mercadopago');
                else if (st.acceptsBankTransfer) setPaymentMethod('bank_transfer');
                else if (st.acceptsCashOnPickup) setPaymentMethod('cash_on_pickup');
            }
        });

        // Pre-cargar últimos datos usados en esta sesión para checkout continuo multi-tienda
        let hasSessionShipping = false;
        try {
            const rawSession = sessionStorage.getItem('simpletiendas.lastShipping.v1');
            if (rawSession) {
                const parsed = JSON.parse(rawSession) as Partial<{
                    recipientName: string;
                    recipientPhone: string;
                    regionId: string;
                    communeId: string;
                    addressLine1: string;
                    addressLine2: string;
                }>;
                if (parsed.recipientName) setRecipientName(parsed.recipientName);
                if (parsed.recipientPhone) setRecipientPhone(parsed.recipientPhone);
                if (parsed.regionId) setRegionId(parsed.regionId);
                if (parsed.communeId) setCommuneId(parsed.communeId);
                if (parsed.addressLine1) {
                    setAddressLine1(parsed.addressLine1);
                    hasSessionShipping = true;
                }
                if (parsed.addressLine2 !== undefined) setAddressLine2(parsed.addressLine2);
            }
        } catch {
            // ignore sessionStorage read errors
        }

        void fetchAddressBook({ scope: 'personal' }).then((res) => {
            if (res.ok && res.items.length) {
                setSavedAddresses(res.items);
                setSaveToAddressBook(false);
                if (!hasSessionShipping) {
                    const def = res.items.find((a) => a.isDefault) ?? res.items[0]!;
                    if (def.regionId) setRegionId(def.regionId);
                    if (def.communeId) setCommuneId(def.communeId);
                    if (def.addressLine1) setAddressLine1(def.addressLine1);
                    if (def.addressLine2) setAddressLine2(def.addressLine2);
                }
            }
        });
    }, [group]);

    const refreshQuote = useCallback(
        async (couponOverride?: string | null) => {
            if (!group) return;
            setQuoteError('');
            const res = await tiendasFetch<TiendaCheckoutQuoteResponse>('/api/tiendas/checkout/quote', {
                method: 'POST',
                body: JSON.stringify({
                    storeId: group.storeId,
                    items: group.items.map((it) => ({
                        productId: it.productId,
                        variantId: it.variantId,
                        quantity: it.quantity,
                    })),
                    deliveryMethod,
                    buyerRegionId: regionId || null,
                    buyerRegionName: selectedRegion?.name || null,
                    couponCode: couponOverride !== undefined ? couponOverride : appliedCouponCode,
                }),
            });
            if (!res.ok || !res.data) {
                setQuoteError(res.error || 'No pudimos calcular el envío.');
                return;
            }
            setQuote(res.data.quote);
            setAppliedCouponCode(res.data.quote.couponCode);
        },
        [appliedCouponCode, deliveryMethod, group, regionId, selectedRegion?.name],
    );

    useEffect(() => {
        void refreshQuote();
    }, [refreshQuote]);

    const handleSelectSavedAddress = (addr: AddressBookEntry) => {
        if (addr.regionId) setRegionId(addr.regionId);
        if (addr.communeId) setCommuneId(addr.communeId);
        setAddressLine1(addr.addressLine1 ?? '');
        setAddressLine2(addr.addressLine2 ?? '');
        setSaveToAddressBook(false);
    };

    const handleApplyCoupon = () => {
        const code = couponInput.trim().toUpperCase();
        void refreshQuote(code || null);
    };

    const handleConfirmOrder = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!group) return;
        setSubmitError('');

        if (deliveryMethod === 'shipping' && (!recipientName.trim() || !recipientPhone.trim() || !addressLine1.trim())) {
            setSubmitError('Completa nombre, teléfono y dirección de entrega.');
            return;
        }
        if (billingType === 'factura' && (!facturaTaxId.trim() || !facturaLegalName.trim())) {
            setSubmitError('Para la factura necesitamos el RUT y la razón social.');
            return;
        }

        setSubmitting(true);
        const res = await createTiendaOrderRequest({
            storeId: group.storeId,
            items: group.items.map((it) => ({
                productId: it.productId,
                variantId: it.variantId,
                quantity: it.quantity,
            })),
            paymentMethod,
            deliveryMethod,
            shippingAddress:
                deliveryMethod === 'shipping'
                    ? {
                        recipientName: recipientName.trim(),
                        recipientPhone: recipientPhone.trim(),
                        regionId,
                        regionName: selectedRegion?.name ?? regionId,
                        communeId,
                        communeName: selectedCommune?.name ?? communeId,
                        addressLine1: addressLine1.trim(),
                        addressLine2: addressLine2.trim() || null,
                    }
                    : null,
            buyerPhone: recipientPhone.trim() || user?.phone || null,
            buyerTaxId: billingType === 'factura' ? facturaTaxId.trim() : null,
            billingDocument:
                billingType === 'factura'
                    ? {
                        type: 'factura',
                        taxId: facturaTaxId.trim(),
                        legalName: facturaLegalName.trim(),
                        giro: facturaGiro.trim() || null,
                    }
                    : { type: 'boleta' },
            couponCode: appliedCouponCode,
            buyerNotes: buyerNotes.trim() || null,
        });
        setSubmitting(false);

        if (!res.ok || !res.data?.order) {
            setSubmitError(res.error || 'No pudimos procesar tu pedido.');
            return;
        }

        const created = res.data.order;

        if (deliveryMethod === 'shipping') {
            try {
                sessionStorage.setItem(
                    'simpletiendas.lastShipping.v1',
                    JSON.stringify({
                        recipientName: recipientName.trim(),
                        recipientPhone: recipientPhone.trim(),
                        regionId,
                        communeId,
                        addressLine1: addressLine1.trim(),
                        addressLine2: addressLine2.trim(),
                    }),
                );
            } catch {
                // ignore storage errors
            }

            const alreadyExists = savedAddresses.some(
                (a) =>
                    (a.addressLine1 || '').trim().toLowerCase() === addressLine1.trim().toLowerCase()
                    && a.communeId === communeId,
            );
            if (saveToAddressBook && !alreadyExists) {
                void createAddressBookEntry({
                    id: crypto.randomUUID(),
                    kind: 'shipping',
                    scope: 'personal',
                    label: selectedCommune?.name ? `Envío a ${selectedCommune.name}` : 'Mi dirección',
                    countryCode: 'CL',
                    regionId,
                    regionName: selectedRegion?.name ?? regionId,
                    communeId,
                    communeName: selectedCommune?.name ?? communeId,
                    addressLine1: addressLine1.trim(),
                    addressLine2: addressLine2.trim() || null,
                    isDefault: savedAddresses.length === 0,
                });
            }
        }

        clearStoreCart(group.storeId);
        saveCouponForStore(group.storeId, '');

        if (created.paymentMethod === 'mercadopago' && created.mpCheckoutUrl) {
            window.location.href = created.mpCheckoutUrl;
            return;
        }

        router.push(`/panel/compras/${created.id}`);
    };

    if (!group) {
        return (
            <div className="simple-card grid justify-items-start gap-3 p-6">
                <h1 className="type-section-title">No hay nada por pagar en esta tienda</h1>
                <Link href="/explorar" className="simple-chip simple-chip--ink">Ver productos</Link>
            </div>
        );
    }

    const shipping = storeDetail?.shippingConfig;
    const noPayment = Boolean(storeDetail && !storeDetail.mpConnected && !storeDetail.acceptsBankTransfer && !storeDetail.acceptsCashOnPickup);
    const paymentOptions: Array<{ id: TiendaPaymentMethod; icon: Icon; title: string; detail: string }> = [];
    if (storeDetail?.mpConnected) paymentOptions.push({ id: 'mercadopago', icon: IconCreditCard, title: 'Mercado Pago', detail: 'Débito, crédito o cuotas' });
    if (storeDetail?.acceptsBankTransfer) paymentOptions.push({ id: 'bank_transfer', icon: IconBuildingBank, title: 'Transferencia', detail: 'Te damos los datos y subes el comprobante' });
    if (storeDetail?.acceptsCashOnPickup && deliveryMethod === 'pickup') paymentOptions.push({ id: 'cash_on_pickup', icon: IconBuildingStore, title: 'Pagar al retirar', detail: 'Reservas ahora y pagas en la tienda' });
    const canPay = paymentOptions.some((option) => option.id === paymentMethod);

    const chooseDelivery = (method: TiendaDeliveryMethod) => {
        setDeliveryMethod(method);
        // Pagar al retirar no existe con envío: pasa al otro medio que tenga la tienda.
        if (method === 'shipping' && paymentMethod === 'cash_on_pickup') setPaymentMethod(storeDetail?.mpConnected ? 'mercadopago' : 'bank_transfer');
    };

    return (
        <form onSubmit={handleConfirmOrder} className="grid grid-cols-[minmax(0,1fr)] gap-8 lg:grid-cols-[minmax(0,1fr)_24rem] lg:gap-10">
            <div className="grid min-w-0 content-start gap-8">
                <header>
                    <h1 className="type-page-title">Terminar tu compra</h1>
                    <p className="mt-2 text-(--fg-muted)">En {group.storeName}{groupsByStore.length > 1 ? '. Las otras tiendas de tu carro se pagan después.' : ''}</p>
                </header>

                <Step title="Cómo lo recibes">
                    <div className="grid gap-3 sm:grid-cols-2" role="radiogroup" aria-label="Entrega">
                        {shipping?.shippingEnabled !== false ? (
                            <Choice icon={IconTruck} title="A domicilio" detail={shipping?.estimatedDaysLabel || 'La tienda confirma el día'} selected={deliveryMethod === 'shipping'} onSelect={() => chooseDelivery('shipping')} />
                        ) : null}
                        {shipping?.pickupEnabled ? (
                            <Choice icon={IconMapPin} title="Retiro gratis" detail={shipping.pickupCommuneName || storeDetail?.communeName || 'En la tienda'} selected={deliveryMethod === 'pickup'} onSelect={() => chooseDelivery('pickup')} />
                        ) : null}
                    </div>

                    {deliveryMethod === 'shipping' ? (
                        <div className="simple-card grid gap-4 p-5">
                            {savedAddresses.length > 0 ? (
                                <div className="flex flex-wrap gap-2" role="group" aria-label="Tus direcciones">
                                    {savedAddresses.map((address) => (
                                        <button key={address.id} type="button" className="simple-chip simple-chip--soft" aria-pressed={address.addressLine1 === addressLine1 && address.communeId === communeId} onClick={() => handleSelectSavedAddress(address)}>{address.label}</button>
                                    ))}
                                </div>
                            ) : null}
                            <div className="grid gap-4 sm:grid-cols-2">
                                <Field label="Quién recibe"><input type="text" required autoComplete="name" value={recipientName} onChange={(event) => setRecipientName(event.target.value)} className="form-input w-full" /></Field>
                                <Field label="Teléfono"><input type="tel" required autoComplete="tel" value={recipientPhone} onChange={(event) => setRecipientPhone(event.target.value)} placeholder="+56 9" className="form-input w-full" /></Field>
                                <Field label="Región">
                                    <select value={regionId} onChange={(event) => setRegionId(event.target.value)} className="form-select w-full">
                                        {LOCATION_REGIONS.map((region) => <option key={region.id} value={region.id}>{region.name}</option>)}
                                    </select>
                                </Field>
                                <Field label="Comuna">
                                    <select value={communeId} onChange={(event) => setCommuneId(event.target.value)} className="form-select w-full">
                                        {communes.map((commune) => <option key={commune.id} value={commune.id}>{commune.name}</option>)}
                                    </select>
                                </Field>
                                <Field label="Calle y número"><input type="text" required autoComplete="address-line1" value={addressLine1} onChange={(event) => setAddressLine1(event.target.value)} className="form-input w-full" /></Field>
                                <Field label="Depto, casa o referencia"><input type="text" autoComplete="address-line2" value={addressLine2} onChange={(event) => setAddressLine2(event.target.value)} placeholder="Opcional" className="form-input w-full" /></Field>
                            </div>
                            <label className="flex min-h-11 items-center gap-3">
                                <input type="checkbox" checked={saveToAddressBook} onChange={(event) => setSaveToAddressBook(event.target.checked)} className="size-5 accent-(--fg)" />
                                Guardar esta dirección para la próxima
                            </label>
                        </div>
                    ) : (
                        <p className="simple-notice">{shipping?.pickupInstructions || 'La tienda te confirmará la dirección y el horario.'}</p>
                    )}
                </Step>

                <Step title="Cómo pagas" detail="El dinero llega directo a la tienda.">
                    {noPayment ? (
                        <p className="simple-notice simple-notice--error">Esta tienda aún no puede recibir pagos.</p>
                    ) : (
                        <div className="grid gap-3" role="radiogroup" aria-label="Medio de pago">
                            {paymentOptions.map((option) => (
                                <Choice key={option.id} icon={option.icon} title={option.title} detail={option.detail} selected={paymentMethod === option.id} onSelect={() => setPaymentMethod(option.id)} />
                            ))}
                        </div>
                    )}
                </Step>

                <Step title="Boleta o factura">
                    <div className="flex flex-wrap gap-2" role="group" aria-label="Documento">
                        <button type="button" className="simple-chip" aria-pressed={billingType === 'boleta'} onClick={() => setBillingType('boleta')}>Boleta</button>
                        <button type="button" className="simple-chip" aria-pressed={billingType === 'factura'} onClick={() => setBillingType('factura')}>Factura</button>
                    </div>
                    {billingType === 'factura' ? (
                        <div className="simple-card grid gap-4 p-5 sm:grid-cols-3">
                            <Field label="RUT de la empresa"><input type="text" required value={facturaTaxId} onChange={(event) => setFacturaTaxId(event.target.value)} placeholder="76.123.456-7" className="form-input w-full" /></Field>
                            <Field label="Razón social"><input type="text" required value={facturaLegalName} onChange={(event) => setFacturaLegalName(event.target.value)} className="form-input w-full" /></Field>
                            <Field label="Giro"><input type="text" value={facturaGiro} onChange={(event) => setFacturaGiro(event.target.value)} placeholder="Opcional" className="form-input w-full" /></Field>
                        </div>
                    ) : null}
                    <Field label="Mensaje para la tienda (opcional)">
                        <textarea rows={2} value={buyerNotes} onChange={(event) => setBuyerNotes(event.target.value)} className="form-textarea w-full" />
                    </Field>
                </Step>
            </div>

            <aside className="min-w-0">
                <div className="simple-card grid gap-4 p-5 lg:sticky lg:top-24">
                    <h2 className="text-xl font-semibold tracking-tight">Tu pedido</h2>
                    <ul className="grid gap-2">
                        {group.items.map((item) => (
                            <li key={item.key} className="flex justify-between gap-3">
                                <span className="min-w-0">
                                    <span className="line-clamp-2">{item.quantity > 1 ? `${item.quantity} ` : ''}{item.title}</span>
                                    {item.variantTitle ? <span className="block text-sm text-(--fg-muted)">{item.variantTitle}</span> : null}
                                </span>
                                <span className="shrink-0 font-semibold">{formatClp(item.unitPriceClp * item.quantity)}</span>
                            </li>
                        ))}
                    </ul>

                    <div className="flex gap-2">
                        <input
                            type="text"
                            value={couponInput}
                            onChange={(event) => setCouponInput(event.target.value.toUpperCase())}
                            onKeyDown={(event) => { if (event.key === 'Enter') { event.preventDefault(); handleApplyCoupon(); } }}
                            placeholder="Cupón"
                            aria-label="Cupón"
                            className="form-input min-w-0 flex-1"
                        />
                        <button type="button" onClick={handleApplyCoupon} className="simple-chip simple-chip--soft">Usar</button>
                    </div>

                    <dl className="grid gap-2 border-t border-(--border) pt-4">
                        <Line label="Productos" value={formatClp(quote?.subtotalClp ?? group.subtotalClp)} />
                        {quote && quote.discountClp > 0 ? <Line label={`Cupón ${quote.couponCode}`} value={`-${formatClp(quote.discountClp)}`} /> : null}
                        <Line label="Entrega" value={quote ? (quote.shippingCostClp === 0 ? 'Gratis' : formatClp(quote.shippingCostClp)) : 'Calculando…'} />
                        <div className="mt-2 flex items-baseline justify-between gap-3">
                            <dt className="font-semibold">Total</dt>
                            <dd className="text-[1.75rem] leading-none font-semibold tracking-tight">{quote ? formatClp(quote.totalClp) : '…'}</dd>
                        </div>
                    </dl>

                    {quoteError ? <p className="simple-notice simple-notice--error" role="alert">{quoteError}</p> : null}
                    {submitError ? <p className="simple-notice simple-notice--error" role="alert">{submitError}</p> : null}

                    <SimpleAction type="submit" disabled={submitting || !canPay || !quote}>
                        {submitting ? 'Confirmando…' : paymentMethod === 'mercadopago' ? 'Pagar' : 'Confirmar pedido'}
                    </SimpleAction>
                </div>
            </aside>
        </form>
    );
}

function Step({ title, detail, children }: { title: string; detail?: string; children: ReactNode }) {
    return (
        <section className="grid grid-cols-[minmax(0,1fr)] gap-3">
            <div>
                <h2 className="type-section-title">{title}</h2>
                {detail ? <p className="mt-1 text-(--fg-muted)">{detail}</p> : null}
            </div>
            {children}
        </section>
    );
}

function Choice({ icon: ChoiceIcon, title, detail, selected, onSelect }: { icon: Icon; title: string; detail: string; selected: boolean; onSelect: () => void }) {
    return (
        <button type="button" role="radio" aria-checked={selected} onClick={onSelect} className="simple-option">
            <ChoiceIcon size={24} className="shrink-0" aria-hidden />
            <span className="min-w-0">
                <span className="block text-lg leading-tight font-semibold tracking-tight">{title}</span>
                <span className="mt-1 block text-sm text-(--fg-muted)">{detail}</span>
            </span>
        </button>
    );
}

function Field({ label, children }: { label: string; children: ReactNode }) {
    return <label className="grid gap-1.5 text-sm text-(--fg-muted)">{label}{children}</label>;
}

function Line({ label, value }: { label: string; value: string }) {
    return <div className="flex justify-between gap-3"><dt className="text-(--fg-muted)">{label}</dt><dd>{value}</dd></div>;
}

export default function CheckoutPage() {
    return (
        <StoreFrame>
            <div className="container-app pt-3 pb-12 lg:pt-8">
                <PanelAuthGuard appLabel="SimpleTiendas" brandAppId="simpletiendas">
                    <CheckoutInner />
                </PanelAuthGuard>
            </div>
        </StoreFrame>
    );
}
