'use client';

import { trackItemView } from '@simple/utils';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useEffect, useMemo, useRef, useState } from 'react';
import { IconBuildingStore, IconMapPin, IconMinus, IconPlus, IconTicket, IconTruck } from '@tabler/icons-react';
import type { TiendaProductDetailView, TiendaProductVariantView } from '@simple/types';
import { useAuth } from '@simple/auth';
import { MediaImage } from '@simple/ui/content';
import { PublicBreadcrumbs, SimpleAction } from '@simple/ui/layout';
import { PublicListingDetailGallery } from '@simple/ui/listings';
import { ListingRow } from '@simple/ui/marketplace';
import { StoreFrame } from '@/components/layout/store-frame';
import { DeliveryPicker } from '@/components/public/delivery-picker';
import { ProductCard } from '@/components/public/product-card';
import { ReviewCard } from '@/components/public/review-card';
import { useCart } from '@/context/cart-context';
import { trackViewItem } from '@/lib/analytics';
import { conditionLabel, couponLabel, discountPercent, formatClp, shippingRateFor } from '@/lib/format';
import { tiendasFetch } from '@/lib/tiendas-api';

const QUICK_QUESTIONS = ['¿Lo despachan hoy?', '¿Emiten factura?', '¿En qué horario se retira?', '¿Qué garantía tiene?'];

const REPORT_REASONS = [
    { value: 'Sospecha de fraude o precio irreal', label: 'Parece una estafa' },
    { value: 'Producto prohibido o falsificado', label: 'Está prohibido o es falso' },
    { value: 'Solicita pago fuera de los canales registrados', label: 'Piden pagar por fuera' },
];

function firstVariant(product: TiendaProductDetailView | null) {
    return product?.variants.find((variant) => variant.stock > 0) ?? product?.variants[0] ?? null;
}

/** Muestra al tiro lo que trae el servidor y confirma precio y stock al abrir. */
export function ProductDetailPage({ initial }: { initial: TiendaProductDetailView | null }) {
    const params = useParams<{ slug: string }>();
    const router = useRouter();
    const { isLoggedIn, openAuth } = useAuth();
    const { addItem, deliveryLocation, recordRecentlyViewed, isFavorite, toggleFavorite, savedCouponsByStore, saveCouponForStore } = useCart();

    const [product, setProduct] = useState(initial);
    const [loading, setLoading] = useState(!initial);
    const [selectedVariant, setSelectedVariant] = useState<TiendaProductVariantView | null>(() => firstVariant(initial));
    const [quantity, setQuantity] = useState(1);
    const [questionText, setQuestionText] = useState('');
    const [asking, setAsking] = useState(false);
    const [qaNotice, setQaNotice] = useState('');
    const [reportOpen, setReportOpen] = useState(false);
    const [reportReason, setReportReason] = useState(REPORT_REASONS[0]!.value);
    const [reportDetails, setReportDetails] = useState('');
    const [reportStatus, setReportStatus] = useState<'idle' | 'sent' | 'failed'>('idle');
    const buyRef = useRef<HTMLDivElement>(null);
    const [buyVisible, setBuyVisible] = useState(false);

    const loadDetail = async () => {
        if (!params?.slug) return;
        const res = await tiendasFetch<{ product: TiendaProductDetailView }>(
            `/api/public/tiendas/products/${encodeURIComponent(params.slug)}`,
        );
        if (res.ok && res.data?.product) {
            const loaded = res.data.product;
            setProduct(loaded);
            recordRecentlyViewed(loaded);
            trackItemView('tiendas', loaded.id);
            trackViewItem({
                id: loaded.id,
                name: loaded.title,
                priceClp: loaded.priceClp,
                storeName: loaded.store.displayName,
                category: loaded.categoryName ?? undefined,
            });
            setSelectedVariant((current) => loaded.variants.find((variant) => variant.id === current?.id && variant.stock > 0) ?? firstVariant(loaded));
        }
        setLoading(false);
    };

    useEffect(() => {
        setQuantity(1);
        void loadDetail();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [params?.slug]);

    const effectivePrice = useMemo(() => {
        if (!product) return 0;
        if (selectedVariant && selectedVariant.priceClp != null) return selectedVariant.priceClp;
        return product.priceClp;
    }, [product, selectedVariant]);

    const effectiveStock = useMemo(() => {
        if (!product) return 0;
        if (product.hasVariants) return selectedVariant?.stock ?? 0;
        return product.stock;
    }, [product, selectedVariant]);

    const discount = product ? discountPercent(effectivePrice, product.compareAtPriceClp) : 0;

    const pushToCart = (openDrawer: boolean) => {
        if (!product) return;
        addItem(
            {
                storeId: product.store.id,
                storeSlug: product.store.slug,
                storeName: product.store.displayName,
                storeIsVerified: product.store.isVerified,
                storeRegionId: product.storeDetail.regionId ?? null,
                storeFreeShippingOverClp: product.storeDetail.shippingConfig.freeShippingOverClp,
                storeLocalRateClp: product.storeDetail.shippingConfig.localRateClp,
                storeNationalRateClp: product.storeDetail.shippingConfig.nationalRateClp,
                productId: product.id,
                productSlug: product.slug,
                variantId: selectedVariant?.id ?? null,
                title: product.title,
                variantTitle: selectedVariant?.title ?? null,
                imageUrl: selectedVariant?.imageUrl || product.primaryImageUrl || null,
                unitPriceClp: effectivePrice,
                compareAtPriceClp: product.compareAtPriceClp ?? null,
                quantity,
                maxStock: effectiveStock,
            },
            { openDrawer },
        );
    };

    const handleBuyNow = () => {
        if (!product) return;
        pushToCart(false);
        const checkoutHref = `/checkout/${product.store.id}`;
        if (!isLoggedIn) {
            openAuth('login', {
                returnTo: checkoutHref,
                contextLabel: 'Inicia sesión para terminar tu compra.',
            });
            return;
        }
        router.push(checkoutHref);
    };

    const handleAskQuestion = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!product || !questionText.trim()) return;
        if (!isLoggedIn) {
            openAuth('login', { contextLabel: 'Inicia sesión para preguntarle a la tienda.' });
            return;
        }
        setAsking(true);
        setQaNotice('');
        const res = await tiendasFetch(`/api/tiendas/products/${product.id}/questions`, {
            method: 'POST',
            body: JSON.stringify({ question: questionText.trim() }),
        });
        setAsking(false);
        if (!res.ok) {
            setQaNotice(res.error || 'No pudimos enviar tu pregunta.');
            return;
        }
        setQuestionText('');
        setQaNotice('Enviamos tu pregunta a la tienda.');
        void loadDetail();
    };

    const handleSendReport = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!product) return;
        if (!isLoggedIn) {
            openAuth('login', { contextLabel: 'Inicia sesión para avisarnos.' });
            return;
        }
        const res = await tiendasFetch('/api/tiendas/reports', {
            method: 'POST',
            body: JSON.stringify({
                targetType: 'product',
                storeId: product.store.id,
                productId: product.id,
                reason: reportReason,
                details: reportDetails,
            }),
        });
        setReportStatus(res.ok ? 'sent' : 'failed');
    };

    useEffect(() => {
        if (!buyRef.current) return;
        const observer = new IntersectionObserver(([entry]) => setBuyVisible(entry.isIntersecting), { threshold: 0.6 });
        observer.observe(buyRef.current);
        return () => observer.disconnect();
    }, [product?.id]);

    const images = useMemo(() => Array.from(new Set([
        ...(product?.images ?? []),
        ...(product?.variants ?? []).map((variant) => variant.imageUrl).filter((url): url is string => Boolean(url)),
    ])), [product]);

    if (loading) {
        return (
            <StoreFrame dock>
                <div className="container-app grid gap-6 pb-16 lg:grid-cols-[minmax(0,1fr)_26rem] lg:gap-10 lg:pt-8" aria-hidden>
                    <div className="simple-photo aspect-square animate-pulse" />
                    <div className="simple-card hidden animate-pulse lg:block" />
                </div>
            </StoreFrame>
        );
    }

    if (!product) {
        return (
            <StoreFrame>
                <div className="container-app grid justify-items-start gap-3 pt-3 pb-16 lg:pt-8">
                    <h1 className="type-page-title">Este producto ya no está</h1>
                    <p className="text-(--fg-muted)">La tienda lo pausó o lo retiró.</p>
                    <Link href="/explorar" className="simple-chip simple-chip--ink mt-2">Ver otros productos</Link>
                </div>
            </StoreFrame>
        );
    }

    const structuredVariantDimensions = (() => {
        if (!product.variants.length) return [];
        const allHaveOptions = product.variants.every((v) => v.options && Object.keys(v.options).length > 0);
        if (!allHaveOptions) return [];

        const keys: string[] = [];
        for (const v of product.variants) {
            for (const k of Object.keys(v.options ?? {})) {
                if (!keys.includes(k)) keys.push(k);
            }
        }
        return keys.map((key, dimIdx) => {
            const values: string[] = [];
            for (const v of product.variants) {
                const val = v.options?.[key];
                if (val && !values.includes(val)) values.push(val);
            }
            return {
                key,
                dimIdx,
                values: values.map((val) => {
                    const thumbUrl =
                        dimIdx === 0
                            ? (product.variants.find((v) => v.options?.[key] === val && v.imageUrl)?.imageUrl ?? null)
                            : null;
                    return { value: val, thumbUrl };
                }),
            };
        });
    })();

    const { store, storeDetail } = product;
    const shipping = storeDetail.shippingConfig;
    const shippingCost = (() => {
        if (!shipping.shippingEnabled) return 0;
        const orderSubtotal = effectivePrice * quantity;
        if (shipping.freeShippingOverClp != null && orderSubtotal >= shipping.freeShippingOverClp) {
            return 0;
        }
        return shippingRateFor({ regionId: storeDetail.regionId, ...shipping }, deliveryLocation.regionId);
    })();

    const canBuy = effectiveStock > 0;
    const coupons = storeDetail.activeCoupons ?? [];
    const payments = [
        storeDetail.mpConnected ? 'Mercado Pago' : null,
        storeDetail.acceptsBankTransfer ? 'transferencia' : null,
        storeDetail.acceptsCashOnPickup && shipping.pickupEnabled ? 'pago al retirar' : null,
    ].filter((item): item is string => item !== null);
    const details = [
        ['Estado', conditionLabel(product.condition)],
        ...(product.sku ? [['Código', product.sku]] : []),
        ...Object.entries(product.attributes ?? {}),
    ] as Array<[string, string]>;
    const facts = [
        store.ratingCount > 0 ? { value: store.ratingAvg.toLocaleString('es-CL', { minimumFractionDigits: 1, maximumFractionDigits: 1 }), label: 'nota' } : null,
        { value: storeDetail.completedOrdersCount.toLocaleString('es-CL'), label: storeDetail.completedOrdersCount === 1 ? 'entrega' : 'entregas' },
        storeDetail.responseRatePct != null ? { value: `${storeDetail.responseRatePct}%`, label: 'responde' } : null,
    ].filter((item): item is { value: string; label: string } => item !== null);

    /** Elige la opción manteniendo las demás; si esa combinación no tiene stock, la más parecida que sí tenga. */
    const pickOption = (key: string, value: string) => {
        const matches = product.variants.filter((variant) => variant.options?.[key] === value);
        const score = (variant: TiendaProductVariantView) =>
            (variant.stock > 0 ? 100 : 0) + structuredVariantDimensions.filter((dim) => variant.options?.[dim.key] === selectedVariant?.options?.[dim.key]).length;
        const best = [...matches].sort((a, b) => score(b) - score(a))[0];
        if (best) chooseVariant(best);
    };

    const chooseVariant = (variant: TiendaProductVariantView) => {
        setSelectedVariant(variant);
        setQuantity(1);
    };

    const hasStock = (dimIdx: number, key: string, value: string) => product.variants.some((variant) =>
        variant.stock > 0
        && variant.options?.[key] === value
        && structuredVariantDimensions.slice(0, dimIdx).every((dim) => variant.options?.[dim.key] === selectedVariant?.options?.[dim.key]));

    const buyLabel = canBuy ? 'Agregar al carro' : 'Agotado';

    return (
        <StoreFrame dock>
            <div className="container-app pb-8 lg:pt-6 lg:pb-16">
                <PublicBreadcrumbs
                    className="mb-6 hidden items-center gap-1.5 text-sm lg:flex"
                    items={[
                        { label: 'Productos', href: '/explorar' },
                        ...(product.categoryName ? [{ label: product.categoryName, href: `/explorar?category=${product.categorySlug}` }] : []),
                        { label: product.title },
                    ]}
                />

                <div className="simple-enter grid grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-[minmax(0,1fr)_26rem] lg:grid-rows-[auto_1fr] lg:gap-x-10">
                    <PublicListingDetailGallery
                        appId="simpletiendas"
                        square
                        focusUrl={selectedVariant?.imageUrl}
                        title={product.title}
                        images={images}
                        videoUrl={product.videoUrl}
                        shareText={`Mira ${product.title} en Simple`}
                        saved={isFavorite(product.id)}
                        onToggleSaved={() => void toggleFavorite(product.id)}
                    />

                    <aside className="lg:col-start-2 lg:row-span-2 lg:row-start-1">
                        <div className="grid gap-6 lg:sticky lg:top-24">
                            <header className="grid gap-1.5">
                                <h1 className="text-[1.75rem] leading-[1.12] font-semibold tracking-tight text-pretty">{product.title}</h1>
                                <p className="text-(--fg-muted)">
                                    <Link href={`/tienda/${store.slug}`} className="underline underline-offset-4">{store.displayName}</Link>
                                    {product.condition !== 'new' ? `, ${conditionLabel(product.condition).toLowerCase()}` : ''}
                                </p>
                            </header>

                            {structuredVariantDimensions.map((dim) => (
                                <div key={dim.key} className="grid gap-2" role="group" aria-label={dim.key}>
                                    <p><span className="text-(--fg-muted)">{dim.key}</span> {selectedVariant?.options?.[dim.key]}</p>
                                    <div className="flex flex-wrap gap-2">
                                        {dim.values.map(({ value, thumbUrl }) => (
                                            <button key={value} type="button" className="simple-chip" aria-pressed={selectedVariant?.options?.[dim.key] === value} disabled={!hasStock(dim.dimIdx, dim.key, value)} onClick={() => pickOption(dim.key, value)}>
                                                {thumbUrl ? <MediaImage src={thumbUrl} alt="" className="-ml-3 size-9 rounded-full object-cover" /> : null}
                                                {value}
                                            </button>
                                        ))}
                                    </div>
                                </div>
                            ))}
                            {structuredVariantDimensions.length === 0 && product.variants.length > 0 ? (
                                <div className="flex flex-wrap gap-2" role="group" aria-label="Opción">
                                    {product.variants.map((variant) => (
                                        <button key={variant.id} type="button" className="simple-chip" aria-pressed={selectedVariant?.id === variant.id} disabled={variant.stock <= 0} onClick={() => chooseVariant(variant)}>{variant.title}</button>
                                    ))}
                                </div>
                            ) : null}

                            <div className="simple-price">
                                {discount > 0 ? (
                                    <p className="w-full text-sm text-(--fg-muted)">
                                        Antes <s>{formatClp(product.compareAtPriceClp)}</s>
                                        <span className="simple-listing__discount ml-2 text-(--fg)">-{discount}%</span>
                                    </p>
                                ) : null}
                                <p className="simple-price__amount">{formatClp(effectivePrice)}</p>
                                {effectiveStock > 1 ? (
                                    <div className="flex items-center gap-1" role="group" aria-label="Cantidad">
                                        <button type="button" className="simple-round" aria-label="Quitar uno" disabled={quantity <= 1} onClick={() => setQuantity((value) => value - 1)}><IconMinus size={18} /></button>
                                        <span className="min-w-8 text-center font-semibold tabular-nums" aria-live="polite">{quantity}</span>
                                        <button type="button" className="simple-round" aria-label="Agregar uno" disabled={quantity >= effectiveStock} onClick={() => setQuantity((value) => value + 1)}><IconPlus size={18} /></button>
                                    </div>
                                ) : null}
                            </div>
                            {canBuy && effectiveStock <= 5 ? <p className="-mt-3 text-sm text-(--fg-muted)">{effectiveStock === 1 ? 'Queda 1' : `Quedan ${effectiveStock}`}</p> : null}

                            <div ref={buyRef} className="grid gap-2">
                                <SimpleAction onClick={() => pushToCart(true)} disabled={!canBuy}>{buyLabel}</SimpleAction>
                                {canBuy ? <button type="button" className="simple-link w-full" onClick={handleBuyNow}>Comprar ahora</button> : null}
                            </div>

                            <div className="grid gap-3">
                                {shipping.shippingEnabled ? <DeliveryPicker /> : null}
                                <ul className="simple-card px-5 py-2">
                                    {shipping.shippingEnabled ? (
                                        <li className="simple-row">
                                            <span className="simple-row__icon"><IconTruck size={20} aria-hidden /></span>
                                            <span className="min-w-0">
                                                <span className="simple-row__title simple-row__title--wrap">{shippingCost === 0 ? 'Envío gratis' : `Envío ${formatClp(shippingCost)}`}</span>
                                                <span className="block text-sm text-(--fg-muted)">
                                                    {[shipping.estimatedDaysLabel, shippingCost > 0 && shipping.freeShippingOverClp != null ? `gratis desde ${formatClp(shipping.freeShippingOverClp)}` : null].filter(Boolean).join(', ') || 'La tienda confirma el día'}
                                                </span>
                                            </span>
                                        </li>
                                    ) : null}
                                    {shipping.pickupEnabled ? (
                                        <li className="simple-row">
                                            <span className="simple-row__icon"><IconMapPin size={20} aria-hidden /></span>
                                            <span className="min-w-0">
                                                <span className="simple-row__title">Retiro gratis</span>
                                                <span className="block text-sm text-(--fg-muted)">{shipping.pickupCommuneName || store.communeName || 'La tienda te dará la dirección'}</span>
                                            </span>
                                        </li>
                                    ) : null}
                                    {coupons.map((coupon) => {
                                        const active = savedCouponsByStore[store.id] === coupon.code;
                                        return (
                                            <li key={coupon.code} className="simple-row">
                                                <span className="simple-row__icon"><IconTicket size={20} aria-hidden /></span>
                                                <span className="min-w-0 flex-1">
                                                    <span className="simple-row__title simple-row__title--wrap">{couponLabel(coupon)}</span>
                                                    <span className="block text-sm text-(--fg-muted)">{coupon.minOrderClp > 0 ? `En compras desde ${formatClp(coupon.minOrderClp)}` : coupon.code}</span>
                                                </span>
                                                <button type="button" className="simple-chip simple-chip--soft px-4" aria-pressed={active} onClick={() => saveCouponForStore(store.id, active ? '' : coupon.code)}>{active ? 'Listo' : 'Usar'}</button>
                                            </li>
                                        );
                                    })}
                                </ul>
                                {payments.length > 0 ? <p className="text-sm text-(--fg-muted)">Pagas directo a la tienda: {payments.join(', ')}.</p> : null}
                            </div>
                        </div>
                    </aside>

                    <div className="grid min-w-0 content-start gap-8 lg:gap-10">
                        {product.description ? (
                            <section className="grid gap-3">
                                <h2 className="type-section-title">Descripción</h2>
                                <p className="max-w-[68ch] leading-relaxed whitespace-pre-line text-(--fg-secondary)">{product.description}</p>
                            </section>
                        ) : null}

                        <section className="grid gap-3">
                            <h2 className="type-section-title">Detalles</h2>
                            <dl className="simple-card px-5 py-2">
                                {details.map(([label, value]) => (
                                    <div key={label} className="flex min-h-12 items-center justify-between gap-4 border-b border-(--border) py-2 last:border-b-0">
                                        <dt className="text-(--fg-muted)">{label}</dt>
                                        <dd className="text-right font-medium">{value}</dd>
                                    </div>
                                ))}
                            </dl>
                        </section>

                        <section className="grid gap-3">
                            <h2 className="type-section-title">La tienda</h2>
                            <Link href={`/tienda/${store.slug}`} className="simple-card flex items-center gap-4 p-5">
                                <span className="flex size-14 shrink-0 items-center justify-center overflow-hidden rounded-full bg-(--bg-muted)">
                                    {store.logoUrl ? <MediaImage src={store.logoUrl} alt="" className="size-full object-cover" /> : <IconBuildingStore size={22} aria-hidden />}
                                </span>
                                <span className="min-w-0">
                                    <span className="block truncate text-xl font-semibold tracking-tight">{store.displayName}</span>
                                    <span className="block text-sm text-(--fg-muted)">{[store.communeName, store.isVerified ? 'RUT verificado' : null].filter(Boolean).join(', ') || 'Ver la tienda'}</span>
                                </span>
                            </Link>
                            <dl className="simple-facts">
                                {facts.map((fact) => (
                                    <div key={fact.label} className="simple-stat flex-col-reverse">
                                        <dt className="simple-stat__label">{fact.label}</dt>
                                        <dd className="simple-stat__value">{fact.value}</dd>
                                    </div>
                                ))}
                            </dl>
                            {product.storeReviews?.map((review) => <ReviewCard key={review.id} review={review} />)}
                        </section>

                        <section className="grid grid-cols-[minmax(0,1fr)] gap-3">
                            <h2 className="type-section-title">Preguntas</h2>
                            <div className="simple-scroll-row -mx-(--container-pad) px-(--container-pad) lg:mx-0 lg:flex-wrap lg:px-0">
                                {QUICK_QUESTIONS.map((question) => (
                                    <button key={question} type="button" className="simple-chip" onClick={() => setQuestionText(question)}>{question}</button>
                                ))}
                            </div>
                            <form onSubmit={handleAskQuestion} className="flex gap-2">
                                <input value={questionText} onChange={(event) => setQuestionText(event.target.value)} placeholder="Escribe tu pregunta" aria-label="Tu pregunta" className="form-input h-11 min-w-0 flex-1" />
                                <button type="submit" className="simple-chip simple-chip--ink" disabled={asking || !questionText.trim()}>{asking ? 'Enviando…' : 'Enviar'}</button>
                            </form>
                            {qaNotice ? <p className="simple-notice" role="status">{qaNotice}</p> : null}
                            {product.questions.length > 0 ? (
                                <ul className="simple-card px-5 py-2">
                                    {product.questions.map((item) => (
                                        <li key={item.id} className="border-b border-(--border) py-4 last:border-b-0">
                                            <p className="font-semibold">{item.question}</p>
                                            <p className="mt-1 text-(--fg-muted)">{item.answer || 'La tienda aún no responde.'}</p>
                                        </li>
                                    ))}
                                </ul>
                            ) : <p className="text-(--fg-muted)">Nadie ha preguntado todavía.</p>}
                        </section>

                        <section>
                            {reportStatus === 'sent' ? (
                                <p className="simple-notice" role="status">Gracias por avisar. Vamos a revisar esta publicación.</p>
                            ) : reportOpen ? (
                                <form onSubmit={handleSendReport} className="simple-card grid gap-3 p-5">
                                    <h2 className="text-xl font-semibold tracking-tight">¿Qué pasa con esta publicación?</h2>
                                    <div className="flex flex-wrap gap-2" role="group" aria-label="Motivo">
                                        {REPORT_REASONS.map(({ value, label }) => (
                                            <button key={value} type="button" className="simple-chip simple-chip--soft" aria-pressed={reportReason === value} onClick={() => setReportReason(value)}>{label}</button>
                                        ))}
                                    </div>
                                    <input value={reportDetails} onChange={(event) => setReportDetails(event.target.value)} placeholder="Cuéntanos más (opcional)" aria-label="Más detalles" className="form-input w-full" />
                                    {reportStatus === 'failed' ? <p className="text-(--color-error)" role="alert">No pudimos enviarlo. Inténtalo de nuevo.</p> : null}
                                    <div className="flex gap-2">
                                        <button type="submit" className="simple-chip simple-chip--ink">Enviar</button>
                                        <button type="button" className="simple-link px-4" onClick={() => setReportOpen(false)}>Cancelar</button>
                                    </div>
                                </form>
                            ) : (
                                <button type="button" className="simple-link text-(--fg-muted)" onClick={() => setReportOpen(true)}>Reportar esta publicación</button>
                            )}
                        </section>
                    </div>
                </div>

                <div className="mt-10 grid grid-cols-[minmax(0,1fr)] gap-10">
                    {product.storeProducts?.length ? (
                        <ListingRow title="Más de esta tienda" href={`/tienda/${store.slug}`} linkLabel="Ver todos">
                            {product.storeProducts.map((item) => <ProductCard key={item.id} product={item} />)}
                        </ListingRow>
                    ) : null}
                    {product.relatedProducts?.length ? (
                        <ListingRow title="Parecidos" href={product.categorySlug ? `/explorar?category=${product.categorySlug}` : '/explorar'} linkLabel="Ver todos">
                            {product.relatedProducts.map((item) => <ProductCard key={item.id} product={item} />)}
                        </ListingRow>
                    ) : null}
                </div>
            </div>

            <div className="simple-dock" data-away={buyVisible || undefined}>
                <SimpleAction onClick={() => pushToCart(true)} disabled={!canBuy} detail={formatClp(effectivePrice * quantity)}>{buyLabel}</SimpleAction>
            </div>
        </StoreFrame>
    );
}
