'use client';

import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
    IconBuildingBank,
    IconCreditCard,
    IconLock,
    IconMapPin,
    IconShieldCheck,
    IconTicket,
    IconTruck,
} from '@tabler/icons-react';
import type { AddressBookEntry, TiendaDeliveryMethod, TiendaPaymentMethod, TiendaStoreSummaryView } from '@simple/types';
import { PanelAuthGuard, useAuth } from '@simple/auth';
import {
    createAddressBookEntry,
    fetchAddressBook,
    getCommunesForRegion,
    LOCATION_REGIONS,
} from '@simple/utils';
import { PanelButton, PanelNotice } from '@simple/ui/panel';
import { Header } from '@/components/layout/header';
import { Footer } from '@/components/layout/footer';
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

    // Dirección de despacho pre-rellenada con la comuna elegida en el header
    const [recipientName, setRecipientName] = useState(user?.name ?? '');
    const [recipientPhone, setRecipientPhone] = useState(user?.phone ?? '');
    const [regionId, setRegionId] = useState(deliveryLocation.regionId || LOCATION_REGIONS[0]?.id || '');
    const [communeId, setCommuneId] = useState(deliveryLocation.communeId || '');
    const [addressLine1, setAddressLine1] = useState('');
    const [addressLine2, setAddressLine2] = useState('');
    const [saveToAddressBook, setSaveToAddressBook] = useState(true);

    // Cupón pre-cargado si el usuario lo activó en 1 clic en la vitrina o producto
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
                setQuoteError(res.error || 'No pudimos calcular el despacho.');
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

    const handleApplyCoupon = (e: React.FormEvent) => {
        e.preventDefault();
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
            setSubmitError('Para solicitar Factura electrónica ingresa el RUT y Razón Social.');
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
                    label: selectedCommune?.name ? `Despacho ${selectedCommune.name}` : 'Mi dirección',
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
            <div className="mx-auto max-w-2xl py-16 text-center">
                <h1 className="type-page-title mb-2">No tienes productos pendientes para esta tienda</h1>
                <Link href="/explorar" className="text-sm font-semibold text-(--accent-ink) hover:underline">
                    Volver a explorar
                </Link>
            </div>
        );
    }

    const noPaymentConfigured =
        storeDetail && !storeDetail.mpConnected && !storeDetail.acceptsBankTransfer && !storeDetail.acceptsCashOnPickup;

    return (
        <form onSubmit={handleConfirmOrder} className="grid grid-cols-1 gap-8 lg:grid-cols-12">
            <div className="space-y-6 lg:col-span-7">
                {groupsByStore.length > 1 ? (
                    <div className="rounded-2xl border border-(--accent-border) bg-(--surface) px-5 py-3.5 text-xs text-(--fg)">
                        <p className="font-bold text-(--accent-ink)">
                            Compra multi-tienda en Mi Bolsa ({groupsByStore.length} vitrinas independientes)
                        </p>
                        <p className="mt-0.5 text-(--fg-muted)">
                            Cada pago va 100% directo a su tienda sin intermediarios. Al confirmar <strong>{group.storeName}</strong>, podrás continuar en 1 clic con la siguiente vitrina con tus datos ya pre-cargados.
                        </p>
                    </div>
                ) : null}

                {/* Identidad verificada del comprador */}
                <div className="flex items-center justify-between rounded-2xl border border-(--accent-border) bg-(--accent-soft) px-5 py-3.5 text-xs">
                    <span className="inline-flex items-center gap-2 font-medium text-(--fg)">
                        <IconShieldCheck size={17} className="text-(--accent-ink)" />
                        Comprando con cuenta verificada: <strong>{user?.email}</strong>
                    </span>
                    <span className="inline-flex items-center gap-1 text-(--fg-muted)">
                        <IconLock size={14} /> Antifraude activo
                    </span>
                </div>

                {/* 1. Método de entrega */}
                <section className="rounded-2xl border border-(--border) bg-(--surface) p-6">
                    <h2 className="mb-4 text-base font-bold">1. ¿Cómo quieres recibir tu pedido?</h2>
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                        {storeDetail?.shippingConfig.shippingEnabled !== false ? (
                            <button
                                type="button"
                                onClick={() => setDeliveryMethod('shipping')}
                                className={`flex items-start gap-3 rounded-xl border p-3.5 text-left text-xs transition-colors ${
                                    deliveryMethod === 'shipping'
                                        ? 'border-(--accent) bg-(--accent-subtle)'
                                        : 'border-(--border)'
                                }`}
                            >
                                <IconTruck size={18} className="mt-0.5 shrink-0 text-(--accent-ink)" />
                                <div>
                                    <p className="font-semibold text-(--fg)">Despacho a domicilio</p>
                                    <p className="text-(--fg-muted)">{storeDetail?.shippingConfig.estimatedDaysLabel || '2 a 4 días hábiles'}</p>
                                </div>
                            </button>
                        ) : null}

                        {storeDetail?.shippingConfig.pickupEnabled !== false ? (
                            <button
                                type="button"
                                onClick={() => setDeliveryMethod('pickup')}
                                className={`flex items-start gap-3 rounded-xl border p-3.5 text-left text-xs transition-colors ${
                                    deliveryMethod === 'pickup'
                                        ? 'border-(--accent) bg-(--accent-subtle)'
                                        : 'border-(--border)'
                                }`}
                            >
                                <IconMapPin size={18} className="mt-0.5 shrink-0 text-(--accent-ink)" />
                                <div>
                                    <p className="font-semibold text-(--fg)">Retiro gratis en tienda</p>
                                    <p className="text-(--fg-muted)">
                                        {storeDetail?.shippingConfig.pickupCommuneName || storeDetail?.communeName || 'Sin costo'}
                                    </p>
                                </div>
                            </button>
                        ) : null}
                    </div>

                    {deliveryMethod === 'shipping' ? (
                        <div className="mt-5 space-y-3">
                            {savedAddresses.length > 0 ? (
                                <div className="flex flex-wrap gap-2">
                                    {savedAddresses.map((addr) => (
                                        <button
                                            key={addr.id}
                                            type="button"
                                            onClick={() => handleSelectSavedAddress(addr)}
                                            className="rounded-full border border-(--border) bg-(--bg-subtle) px-3 py-1 text-xs font-medium hover:border-(--accent)"
                                        >
                                            Usar: {addr.label} ({addr.communeName})
                                        </button>
                                    ))}
                                </div>
                            ) : null}

                            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                                <input
                                    type="text"
                                    required
                                    value={recipientName}
                                    onChange={(e) => setRecipientName(e.target.value)}
                                    placeholder="Nombre de quien recibe"
                                    className="h-10 rounded-xl border border-(--border) bg-(--bg) px-3.5 text-sm"
                                />
                                <input
                                    type="tel"
                                    required
                                    value={recipientPhone}
                                    onChange={(e) => setRecipientPhone(e.target.value)}
                                    placeholder="Teléfono (+569...)"
                                    className="h-10 rounded-xl border border-(--border) bg-(--bg) px-3.5 text-sm"
                                />
                            </div>
                            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                                <select aria-label="Región"
                                    value={regionId}
                                    onChange={(e) => setRegionId(e.target.value)}
                                    className="form-select h-10 rounded-xl border border-(--border) bg-(--bg) px-3 text-sm"
                                >
                                    {LOCATION_REGIONS.map((reg) => (
                                        <option key={reg.id} value={reg.id}>{reg.name}</option>
                                    ))}
                                </select>
                                <select aria-label="Comuna"
                                    value={communeId}
                                    onChange={(e) => setCommuneId(e.target.value)}
                                    className="form-select h-10 rounded-xl border border-(--border) bg-(--bg) px-3 text-sm"
                                >
                                    {communes.map((com) => (
                                        <option key={com.id} value={com.id}>{com.name}</option>
                                    ))}
                                </select>
                            </div>
                            <input
                                type="text"
                                required
                                value={addressLine1}
                                onChange={(e) => setAddressLine1(e.target.value)}
                                placeholder="Calle y número"
                                className="h-10 w-full rounded-xl border border-(--border) bg-(--bg) px-3.5 text-sm"
                            />
                            <input
                                type="text"
                                value={addressLine2}
                                onChange={(e) => setAddressLine2(e.target.value)}
                                placeholder="Depto / Casa / Referencia (opcional)"
                                className="h-10 w-full rounded-xl border border-(--border) bg-(--bg) px-3.5 text-sm"
                            />
                            <label className="flex items-center gap-2 pt-1 text-xs font-medium text-(--fg-muted)">
                                <input
                                    type="checkbox"
                                    checked={saveToAddressBook}
                                    onChange={(e) => setSaveToAddressBook(e.target.checked)}
                                    className="accent-(--accent)"
                                />
                                Guardar esta dirección en mi Cuenta Simple para futuras compras en todo el ecosistema
                            </label>
                        </div>
                    ) : (
                        <div className="mt-4 rounded-xl bg-(--bg-subtle) p-3.5 text-xs text-(--fg-muted)">
                            <strong>Instrucciones de retiro:</strong>{' '}
                            {storeDetail?.shippingConfig.pickupInstructions || 'La tienda te confirmará dirección exacta y horario apenas se registre tu pedido.'}
                        </div>
                    )}
                </section>

                {/* 2. Medio de pago directo a la tienda */}
                <section className="rounded-2xl border border-(--border) bg-(--surface) p-6">
                    <h2 className="mb-1 text-base font-bold">2. Pago directo a {group.storeName}</h2>
                    <p className="mb-4 text-xs text-(--fg-muted)">Simple no cobra comisión ni retiene tu dinero.</p>

                    {noPaymentConfigured ? (
                        <PanelNotice tone="warning">
                            Esta tienda aún no ha activado sus métodos de cobro (Mercado Pago o transferencia).
                        </PanelNotice>
                    ) : (
                        <div className="space-y-2.5">
                            {storeDetail?.mpConnected ? (
                                <label className={`flex cursor-pointer items-start gap-3 rounded-xl border p-3.5 text-xs ${paymentMethod === 'mercadopago' ? 'border-(--accent) bg-(--accent-subtle)' : 'border-(--border)'}`}>
                                    <input
                                        type="radio"
                                        name="paymentMethod"
                                        checked={paymentMethod === 'mercadopago'}
                                        onChange={() => setPaymentMethod('mercadopago')}
                                        className="mt-1 accent-(--accent)"
                                    />
                                    <IconCreditCard size={18} className="mt-0.5 shrink-0 text-(--accent-ink)" />
                                    <div>
                                        <p className="font-semibold text-(--fg)">Mercado Pago (Tarjetas débito, crédito, cuotas)</p>
                                        <p className="text-(--fg-muted)">Confirmación automática e inmediata directo en la cuenta de la tienda.</p>
                                    </div>
                                </label>
                            ) : null}

                            {storeDetail?.acceptsBankTransfer ? (
                                <label className={`flex cursor-pointer items-start gap-3 rounded-xl border p-3.5 text-xs ${paymentMethod === 'bank_transfer' ? 'border-(--accent) bg-(--accent-subtle)' : 'border-(--border)'}`}>
                                    <input
                                        type="radio"
                                        name="paymentMethod"
                                        checked={paymentMethod === 'bank_transfer'}
                                        onChange={() => setPaymentMethod('bank_transfer')}
                                        className="mt-1 accent-(--accent)"
                                    />
                                    <IconBuildingBank size={18} className="mt-0.5 shrink-0 text-(--accent-ink)" />
                                    <div>
                                        <p className="font-semibold text-(--fg)">Transferencia bancaria electrónica</p>
                                        <p className="text-(--fg-muted)">Verás los datos bancarios de la tienda y podrás adjuntar el comprobante.</p>
                                    </div>
                                </label>
                            ) : null}

                            {deliveryMethod === 'pickup' && storeDetail?.acceptsCashOnPickup ? (
                                <label className={`flex cursor-pointer items-start gap-3 rounded-xl border p-3.5 text-xs ${paymentMethod === 'cash_on_pickup' ? 'border-(--accent) bg-(--accent-subtle)' : 'border-(--border)'}`}>
                                    <input
                                        type="radio"
                                        name="paymentMethod"
                                        checked={paymentMethod === 'cash_on_pickup'}
                                        onChange={() => setPaymentMethod('cash_on_pickup')}
                                        className="mt-1 accent-(--accent)"
                                    />
                                    <div>
                                        <p className="font-semibold text-(--fg)">Pago presencial al retirar</p>
                                        <p className="text-(--fg-muted)">Reserva tu stock y paga directamente al retirar en la tienda.</p>
                                    </div>
                                </label>
                            ) : null}
                        </div>
                    )}

                    {/* Documento Tributario SII */}
                    <div className="mt-5 border-t border-(--border) pt-4">
                        <p className="mb-2 text-xs font-bold text-(--fg)">Documento tributario (SII)</p>
                        <div className="flex gap-2">
                            <button
                                type="button"
                                onClick={() => setBillingType('boleta')}
                                className={`rounded-xl border px-3.5 py-1.5 text-xs font-semibold ${
                                    billingType === 'boleta'
                                        ? 'border-(--accent) bg-(--accent-subtle) text-(--accent-ink)'
                                        : 'border-(--border) text-(--fg-muted)'
                                }`}
                            >
                                Boleta electrónica
                            </button>
                            <button
                                type="button"
                                onClick={() => setBillingType('factura')}
                                className={`rounded-xl border px-3.5 py-1.5 text-xs font-semibold ${
                                    billingType === 'factura'
                                        ? 'border-(--accent) bg-(--accent-subtle) text-(--accent-ink)'
                                        : 'border-(--border) text-(--fg-muted)'
                                }`}
                            >
                                Factura con RUT
                            </button>
                        </div>

                        {billingType === 'factura' ? (
                            <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                                <input
                                    type="text"
                                    required
                                    value={facturaTaxId}
                                    onChange={(e) => setFacturaTaxId(e.target.value)}
                                    placeholder="RUT Empresa (76.123.456-7)"
                                    className="h-9 rounded-xl border border-(--border) bg-(--bg) px-3 text-xs"
                                />
                                <input
                                    type="text"
                                    required
                                    value={facturaLegalName}
                                    onChange={(e) => setFacturaLegalName(e.target.value)}
                                    placeholder="Razón Social"
                                    className="h-9 rounded-xl border border-(--border) bg-(--bg) px-3 text-xs"
                                />
                                <input
                                    type="text"
                                    value={facturaGiro}
                                    onChange={(e) => setFacturaGiro(e.target.value)}
                                    placeholder="Giro comercial"
                                    className="h-9 rounded-xl border border-(--border) bg-(--bg) px-3 text-xs"
                                />
                            </div>
                        ) : null}
                    </div>

                    <textarea
                        rows={2}
                        value={buyerNotes}
                        onChange={(e) => setBuyerNotes(e.target.value)}
                        placeholder="Nota opcional para la tienda (ej. horario preferido)…"
                        className="mt-4 w-full rounded-xl border border-(--border) bg-(--bg) p-3 text-xs"
                    />
                </section>
            </div>

            {/* Resumen de la orden */}
            <div className="lg:col-span-5">
                <div className="sticky top-20 rounded-2xl border border-(--border) bg-(--surface) p-6">
                    <h2 className="mb-4 text-base font-bold">Resumen del pedido</h2>
                    <div className="mb-4 space-y-2.5 border-b border-(--border) pb-4 text-xs">
                        {group.items.map((it) => (
                            <div key={it.key} className="flex justify-between gap-2">
                                <span className="truncate text-(--fg-muted)">
                                    {it.quantity}× {it.title} {it.variantTitle ? `(${it.variantTitle})` : ''}
                                </span>
                                <span className="shrink-0 font-semibold">{formatClp(it.unitPriceClp * it.quantity)}</span>
                            </div>
                        ))}
                    </div>

                    {/* Cupón */}
                    <div className="mb-4 flex gap-2">
                        <div className="relative flex-1">
                            <IconTicket size={15} className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-(--fg-muted)" />
                            <input
                                type="text"
                                value={couponInput}
                                onChange={(e) => setCouponInput(e.target.value.toUpperCase())}
                                placeholder="Código de descuento"
                                className="h-9 w-full rounded-xl border border-(--border) bg-(--bg) pr-3 pl-9 text-xs uppercase"
                            />
                        </div>
                        <button
                            type="button"
                            onClick={handleApplyCoupon}
                            className="h-9 rounded-xl border border-(--border) px-3 text-xs font-semibold hover:border-(--accent)"
                        >
                            Aplicar
                        </button>
                    </div>

                    {quoteError ? <PanelNotice tone="error" className="mb-3">{quoteError}</PanelNotice> : null}
                    {submitError ? <PanelNotice tone="error" className="mb-3">{submitError}</PanelNotice> : null}

                    <div className="space-y-2 text-xs">
                        <div className="flex justify-between">
                            <span className="text-(--fg-muted)">Subtotal</span>
                            <span>{formatClp(quote?.subtotalClp ?? group.subtotalClp)}</span>
                        </div>
                        {quote && quote.discountClp > 0 ? (
                            <div className="flex justify-between text-success">
                                <span>Descuento ({quote.couponCode})</span>
                                <span>-{formatClp(quote.discountClp)}</span>
                            </div>
                        ) : null}
                        <div className="flex justify-between">
                            <span className="text-(--fg-muted)">Entrega</span>
                            <span>{quote ? (quote.shippingCostClp === 0 ? 'Gratis' : formatClp(quote.shippingCostClp)) : 'Calculando…'}</span>
                        </div>
                        <div className="flex justify-between text-(--accent-ink)">
                            <span>Comisión SimpleTiendas</span>
                            <span className="font-semibold">$0 (0%)</span>
                        </div>
                        <div className="flex justify-between border-t border-(--border) pt-3 text-base font-bold">
                            <span>Total a pagar</span>
                            <span>{formatClp(quote?.totalClp ?? group.subtotalClp)}</span>
                        </div>
                    </div>

                    <PanelButton
                        type="submit"
                        variant="primary"
                        disabled={submitting || Boolean(noPaymentConfigured)}
                        className="mt-5 h-11 w-full text-sm"
                    >
                        {submitting
                            ? 'Confirmando pedido…'
                            : paymentMethod === 'mercadopago'
                                ? 'Ir a pagar con Mercado Pago'
                                : 'Confirmar pedido seguro'}
                    </PanelButton>
                </div>
            </div>
        </form>
    );
}

export default function CheckoutPage() {
    return (
        <>
            <Header />
            <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-8">
                <PanelAuthGuard appLabel="SimpleTiendas" brandAppId="simpletiendas">
                    <CheckoutInner />
                </PanelAuthGuard>
            </main>
            <Footer />
        </>
    );
}
