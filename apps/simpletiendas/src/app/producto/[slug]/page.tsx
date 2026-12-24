'use client';

import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useEffect, useMemo, useState } from 'react';
import {
    IconAlertTriangle,
    IconArrowRight,
    IconBuildingBank,
    IconBuildingStore,
    IconCheck,
    IconCreditCard,
    IconHeart,
    IconHeartFilled,
    IconMapPin,
    IconMessageQuestion,
    IconShieldCheck,
    IconShoppingBag,
    IconStarFilled,
    IconTicket,
    IconTruck,
} from '@tabler/icons-react';
import type { TiendaProductDetailView, TiendaProductVariantView } from '@simple/types';
import { useAuth } from '@simple/auth';
import { PanelButton, PanelNotice } from '@simple/ui/panel';
import { Header } from '@/components/layout/header';
import { Footer } from '@/components/layout/footer';
import { ProductCard } from '@/components/public/product-card';
import { trackViewItem } from '@/lib/analytics';
import { conditionLabel, formatClp } from '@/lib/format';
import { tiendasFetch } from '@/lib/tiendas-api';
import { useCart } from '@/context/cart-context';

const QUICK_QUESTION_CHIPS = [
    '¿Tienen stock para despacho hoy?',
    '¿Emiten boleta o factura con RUT?',
    '¿En qué horario funciona el retiro?',
    '¿Cuál es la garantía del producto?',
];

export default function ProductDetailPage() {
    const params = useParams<{ slug: string }>();
    const router = useRouter();
    const { isLoggedIn, openAuth } = useAuth();
    const {
        addItem,
        deliveryLocation,
        recordRecentlyViewed,
        isFavorite,
        toggleFavorite,
        savedCouponsByStore,
        saveCouponForStore,
    } = useCart();

    const [product, setProduct] = useState<TiendaProductDetailView | null>(null);
    const [loading, setLoading] = useState(true);
    const [selectedImageIdx, setSelectedImageIdx] = useState(0);
    const [selectedVariant, setSelectedVariant] = useState<TiendaProductVariantView | null>(null);
    const [quantity, setQuantity] = useState(1);
    const [addedFeedback, setAddedFeedback] = useState(false);

    // Q&A
    const [questionText, setQuestionText] = useState('');
    const [asking, setAsking] = useState(false);
    const [qaNotice, setQaNotice] = useState('');

    // Reporte antifraude
    const [reportOpen, setReportOpen] = useState(false);
    const [reportReason, setReportReason] = useState('Sospecha de fraude o precio irreal');
    const [reportDetails, setReportDetails] = useState('');
    const [reportSent, setReportSent] = useState(false);

    const loadDetail = async () => {
        if (!params?.slug) return;
        const res = await tiendasFetch<{ product: TiendaProductDetailView }>(
            `/api/public/tiendas/products/${encodeURIComponent(params.slug)}`,
        );
        if (res.ok && res.data?.product) {
            const loaded = res.data.product;
            setProduct(loaded);
            recordRecentlyViewed(loaded);
            trackViewItem({
                id: loaded.id,
                name: loaded.title,
                priceClp: loaded.priceClp,
                storeName: loaded.store.displayName,
                category: loaded.categoryName ?? undefined,
            });
            if (loaded.variants.length > 0) {
                const firstAvailable = loaded.variants.find((v) => v.stock > 0) ?? loaded.variants[0]!;
                setSelectedVariant(firstAvailable);
                if (firstAvailable.imageUrl) {
                    const allImgs = Array.from(
                        new Set([
                            ...loaded.images,
                            ...loaded.variants.map((v) => v.imageUrl).filter((u): u is string => Boolean(u)),
                        ]),
                    );
                    const vIdx = allImgs.indexOf(firstAvailable.imageUrl);
                    if (vIdx >= 0) setSelectedImageIdx(vIdx);
                }
            }
        }
        setLoading(false);
    };

    useEffect(() => {
        setSelectedImageIdx(0);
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

    const hasDiscount = Boolean(product?.compareAtPriceClp && product.compareAtPriceClp > effectivePrice);
    const savingsClp = hasDiscount && product?.compareAtPriceClp ? product.compareAtPriceClp - effectivePrice : 0;
    const discountPct = hasDiscount && product?.compareAtPriceClp
        ? Math.round((savingsClp / product.compareAtPriceClp) * 100)
        : 0;

    const pushToCart = (openDrawer = true) => {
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
                imageUrl: selectedVariant?.imageUrl || product.images[selectedImageIdx] || product.primaryImageUrl || null,
                unitPriceClp: effectivePrice,
                compareAtPriceClp: product.compareAtPriceClp ?? null,
                quantity,
                maxStock: effectiveStock,
            },
            { openDrawer },
        );
    };

    const handleAddToCart = () => {
        pushToCart(true);
        setAddedFeedback(true);
        window.setTimeout(() => setAddedFeedback(false), 1600);
    };

    const handleBuyNow = () => {
        if (!product) return;
        pushToCart(false);
        const checkoutHref = `/checkout/${product.store.id}`;
        if (!isLoggedIn) {
            openAuth('login', {
                returnTo: checkoutHref,
                contextLabel: 'Inicia sesión con tu Cuenta Simple verificada para completar tu compra directa protegida.',
            });
            return;
        }
        router.push(checkoutHref);
    };

    const handleAskQuestion = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!product || !questionText.trim()) return;
        if (!isLoggedIn) {
            openAuth('login', { contextLabel: 'Inicia sesión con tu cuenta verificada para consultar a la vitrina.' });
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
            setQaNotice(res.error || 'No pudimos enviar tu consulta.');
            return;
        }
        setQuestionText('');
        setQaNotice('Consulta enviada directamente a la tienda.');
        void loadDetail();
    };

    const handleSendReport = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!product) return;
        if (!isLoggedIn) {
            openAuth('login', { contextLabel: 'Inicia sesión para registrar un reporte antifraude.' });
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
        if (res.ok) setReportSent(true);
    };

    if (loading) {
        return (
            <>
                <Header />
                <main className="flex-1 bg-(--bg-canvas) py-10">
                    <div className="container-app">
                        <div className="h-[520px] animate-pulse rounded-3xl bg-(--surface)" />
                    </div>
                </main>
                <Footer />
            </>
        );
    }

    if (!product) {
        return (
            <>
                <Header />
                <main className="flex-1 bg-(--bg-canvas) py-16">
                    <div className="mx-auto max-w-xl rounded-3xl border border-(--border) bg-(--surface) p-10 text-center">
                        <h1 className="mb-2 text-2xl font-bold">Publicación no disponible</h1>
                        <p className="mb-6 text-sm text-(--fg-muted)">Puede haber sido pausada o agotada por la tienda.</p>
                        <Link href="/explorar" className="inline-flex h-10 items-center rounded-xl bg-(--accent) px-5 text-sm font-semibold text-white">
                            Volver al catálogo
                        </Link>
                    </div>
                </main>
                <Footer />
            </>
        );
    }

    const saved = isFavorite(product.id);
    const images = Array.from(
        new Set([
            ...product.images,
            ...product.variants.map((v) => v.imageUrl).filter((u): u is string => Boolean(u)),
        ]),
    );

    const handleSelectVariant = (variant: TiendaProductVariantView) => {
        setSelectedVariant(variant);
        if (variant.imageUrl) {
            const idx = images.indexOf(variant.imageUrl);
            if (idx >= 0) setSelectedImageIdx(idx);
        }
    };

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

    const storeDetail = product.storeDetail;
    const shipping = storeDetail.shippingConfig;
    const attributeEntries = Object.entries(product.attributes ?? {});

    // Cálculo 100% real de tarifa regional vs local según la comuna elegida
    const isSameRegion = !storeDetail.regionId || storeDetail.regionId === deliveryLocation.regionId;
    const computedShippingCostClp = (() => {
        if (!shipping.shippingEnabled) return 0;
        const orderSubtotal = effectivePrice * quantity;
        if (shipping.freeShippingOverClp != null && orderSubtotal >= shipping.freeShippingOverClp) {
            return 0;
        }
        return isSameRegion ? shipping.localRateClp : shipping.nationalRateClp;
    })();

    const activeCoupons = storeDetail.activeCoupons ?? [];
    const savedStoreCoupon = savedCouponsByStore[product.store.id] ?? null;

    // Medios de pago 100% reales configurados por esta tienda
    const activePaymentBadges = [
        storeDetail.mpConnected ? 'Mercado Pago directo' : null,
        storeDetail.acceptsBankTransfer ? 'Transferencia bancaria' : null,
        storeDetail.acceptsCashOnPickup && shipping.pickupEnabled ? 'Pago presencial al retirar' : null,
    ].filter(Boolean) as string[];

    return (
        <>
            <Header />
            <main className="flex-1 bg-(--bg-canvas) py-5 sm:py-7">
                <div className="container-app">
                    {/* Ruta de navegación */}
                    <div className="mb-4 flex flex-wrap items-center justify-between gap-2 text-xs text-(--fg-muted)">
                        <div className="flex flex-wrap items-center gap-1.5">
                            <Link href="/explorar" className="font-bold text-(--fg) hover:text-(--accent-ink)">
                                ← Catálogo
                            </Link>
                            {product.categoryName ? (
                                <>
                                    <span>/</span>
                                    <Link href={`/explorar?category=${product.categorySlug}`} className="hover:text-(--accent-ink)">
                                        {product.categoryName}
                                    </Link>
                                </>
                            ) : null}
                            <span>/</span>
                            <Link href={`/tienda/${product.store.slug}`} className="font-semibold text-(--accent-ink) hover:underline">
                                {product.store.displayName}
                            </Link>
                        </div>
                        <button
                            type="button"
                            onClick={() => setReportOpen((v) => !v)}
                            className="inline-flex items-center gap-1 text-[11px] hover:text-red-500"
                        >
                            <IconAlertTriangle size={13} /> Reportar publicación
                        </button>
                    </div>

                    {reportOpen ? (
                        <form
                            onSubmit={handleSendReport}
                            className="mb-4 rounded-2xl border border-(--border) bg-(--surface) p-4 text-xs"
                        >
                            {reportSent ? (
                                <p className="font-semibold text-emerald-600">
                                    Reporte registrado en la consola antifraude de SimpleAdmin.
                                </p>
                            ) : (
                                <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
                                    <select aria-label="Motivo del reporte"
                                        value={reportReason}
                                        onChange={(e) => setReportReason(e.target.value)}
                                        className="form-select h-9 rounded-xl border border-(--border) bg-(--bg) px-3 text-xs"
                                    >
                                        <option>Sospecha de fraude o precio irreal</option>
                                        <option>Producto prohibido o falsificado</option>
                                        <option>Solicita pago fuera de los canales registrados</option>
                                    </select>
                                    <input
                                        type="text"
                                        value={reportDetails}
                                        onChange={(e) => setReportDetails(e.target.value)}
                                        placeholder="Detalles adicionales (opcional)…"
                                        className="h-9 flex-1 rounded-xl border border-(--border) bg-(--bg) px-3 text-xs"
                                    />
                                    <PanelButton type="submit" variant="primary" className="h-9 px-4 text-xs">
                                        Enviar reporte
                                    </PanelButton>
                                </div>
                            )}
                        </form>
                    ) : null}

                    {/* FICHA EDITORIAL 3 ZONAS SIMPLETIENDAS */}
                    <section className="rounded-3xl border border-(--border) bg-(--surface) p-4 shadow-2xs sm:p-6 lg:p-7">
                        <div className="grid gap-7 lg:grid-cols-12">
                            {/* ZONA 1 (5 cols): Galería Fotográfica */}
                            <div className="flex flex-col-reverse gap-3 sm:flex-row lg:col-span-5">
                                {images.length > 1 ? (
                                    <div className="flex gap-2 overflow-x-auto sm:w-16 sm:shrink-0 sm:flex-col">
                                        {images.map((imgUrl, idx) => (
                                            <button aria-label={`Ver foto ${idx + 1}`}
                                                key={imgUrl + idx}
                                                type="button"
                                                onMouseEnter={() => setSelectedImageIdx(idx)}
                                                onClick={() => setSelectedImageIdx(idx)}
                                                className={`h-14 w-14 shrink-0 overflow-hidden rounded-xl border-2 bg-[#F7F7FA] p-0.5 transition-colors sm:h-15 sm:w-15 dark:bg-[#1A1A20] ${
                                                    idx === selectedImageIdx ? 'border-(--accent)' : 'border-(--border)'
                                                }`}
                                            >
                                                <img src={imgUrl} alt="" className="h-full w-full rounded-lg object-cover" />
                                            </button>
                                        ))}
                                    </div>
                                ) : null}

                                <div className="relative aspect-square flex-1 overflow-hidden rounded-2xl border border-(--border)/70 bg-[#F7F7FA] dark:bg-[#1A1A20]">
                                    {images[selectedImageIdx] ? (
                                        <img
                                            src={images[selectedImageIdx]}
                                            alt={product.title}
                                            className="h-full w-full object-contain transition-transform duration-300 hover:scale-[1.03]"
                                        />
                                    ) : (
                                        <div className="flex h-full w-full flex-col items-center justify-center text-(--fg-muted)">
                                            <IconShoppingBag size={48} stroke={1.4} />
                                            <span className="mt-2 text-xs">Sin imagen</span>
                                        </div>
                                    )}

                                    {hasDiscount ? (
                                        <span className="absolute top-3 left-3 rounded-full bg-(--accent) px-3 py-1 text-xs font-extrabold text-white shadow-xs">
                                            -{discountPct}% · Ahorras {formatClp(savingsClp)}
                                        </span>
                                    ) : null}
                                </div>
                            </div>

                            {/* ZONA 2 (4 cols): Información Directa, Desglose Transparente y Cupones Reales */}
                            <div className="lg:col-span-4">
                                <div className="flex items-center justify-between gap-2 text-xs text-(--fg-muted)">
                                    <span>
                                        {conditionLabel(product.condition)} · {product.salesCount} unidades vendidas
                                    </span>
                                    <button
                                        type="button"
                                        onClick={() => void toggleFavorite(product.id)}
                                        aria-pressed={saved}
                                        className={`inline-flex items-center gap-1 rounded-full border px-3 py-1 font-semibold transition-colors ${
                                            saved
                                                ? 'border-(--accent) bg-(--accent-subtle) text-(--accent-ink)'
                                                : 'border-(--border) hover:border-(--accent) hover:text-(--accent-ink)'
                                        }`}
                                    >
                                        {saved ? <IconHeartFilled size={14} /> : <IconHeart size={14} />}
                                        <span>{saved ? 'Guardado' : 'Guardar'}</span>
                                    </button>
                                </div>

                                <Link
                                    href={`/tienda/${product.store.slug}`}
                                    className="mt-2 inline-flex items-center gap-1 text-xs font-bold text-(--accent-ink) hover:underline"
                                >
                                    <span>Vitrina directa: {product.store.displayName}</span>
                                    {product.store.isVerified ? <IconShieldCheck size={14} /> : null}
                                </Link>

                                <h1 className="mt-1.5 text-xl leading-snug font-extrabold text-(--fg) sm:text-2xl">
                                    {product.title}
                                </h1>

                                {product.store.ratingCount > 0 ? (
                                    <div className="mt-2 flex items-center gap-1.5 text-xs">
                                        <span className="inline-flex items-center gap-1 font-bold text-(--fg)">
                                            <IconStarFilled size={13} className="text-amber-500" />
                                            {product.store.ratingAvg.toFixed(1)}
                                        </span>
                                        <span className="text-(--fg-muted)">
                                            ({product.store.ratingCount} evaluaciones de compras entregadas)
                                        </span>
                                    </div>
                                ) : null}

                                {/* Precio Directo + Desglose de Transparencia Simple */}
                                <div className="mt-4 rounded-2xl border border-(--border) bg-(--bg-subtle)/50 p-4">
                                    {hasDiscount ? (
                                        <p className="text-xs text-(--fg-muted) line-through">
                                            Precio referencia: {formatClp(product.compareAtPriceClp)}
                                        </p>
                                    ) : null}
                                    <div className="flex flex-wrap items-baseline gap-2">
                                        <span className="text-3xl font-extrabold tracking-tight text-(--fg)">
                                            {formatClp(effectivePrice)}
                                        </span>
                                        <span className="rounded-lg bg-(--accent-subtle) px-2 py-0.5 text-xs font-extrabold text-(--accent-ink)">
                                            Precio directo · 0% comisión
                                        </span>
                                    </div>

                                    {/* Desglose real único de SimpleTiendas */}
                                    <div className="mt-3 grid grid-cols-2 gap-2 border-t border-(--border)/70 pt-2.5 text-[11px]">
                                        <div>
                                            <span className="block text-(--fg-muted)">Recibe {product.store.displayName}</span>
                                            <strong className="text-(--fg)">{formatClp(effectivePrice)} (100%)</strong>
                                        </div>
                                        <div>
                                            <span className="block text-(--fg-muted)">Comisión SimpleTiendas</span>
                                            <strong className="text-emerald-600 dark:text-emerald-400">$0 CLP (0%)</strong>
                                        </div>
                                    </div>
                                </div>

                                {/* Cupones activos reales en BD para esta tienda */}
                                {activeCoupons.length > 0 ? (
                                    <div className="mt-3 space-y-1.5">
                                        {activeCoupons.map((cp) => {
                                            const active = savedStoreCoupon === cp.code;
                                            return (
                                                <button
                                                    key={cp.code}
                                                    type="button"
                                                    onClick={() => saveCouponForStore(product.store.id, cp.code)}
                                                    className={`flex w-full items-center justify-between rounded-xl border border-dashed px-3.5 py-2 text-left text-xs transition-colors ${
                                                        active
                                                            ? 'border-emerald-500/50 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                                                            : 'border-(--accent-border) bg-(--accent-soft) text-(--accent-ink) hover:bg-(--accent-subtle)'
                                                    }`}
                                                >
                                                    <span className="inline-flex items-center gap-1.5 font-bold">
                                                        <IconTicket size={15} />
                                                        <span>
                                                            Cupón <strong>{cp.code}</strong>:{' '}
                                                            {cp.discountType === 'percent'
                                                                ? `${cp.discountValue}% dcto.`
                                                                : `${formatClp(cp.discountValue)} dcto.`}
                                                            {cp.minOrderClp > 0 ? ` (desde ${formatClp(cp.minOrderClp)})` : ''}
                                                        </span>
                                                    </span>
                                                    <span className="inline-flex items-center gap-1 font-extrabold">
                                                        {active ? (
                                                            <>
                                                                <IconCheck size={13} /> Listo en tu pago
                                                            </>
                                                        ) : (
                                                            'Activar 1-clic'
                                                        )}
                                                    </span>
                                                </button>
                                            );
                                        })}
                                    </div>
                                ) : null}

                                {/* Selector de Variantes (Matriz Visual Color × Talla o Píldoras Clásicas) */}
                                {product.variants.length > 0 ? (
                                    <div className="mt-4 space-y-3">
                                        {structuredVariantDimensions.length > 0 ? (
                                            structuredVariantDimensions.map((dim) => {
                                                const activeVal = selectedVariant?.options?.[dim.key] ?? '';
                                                return (
                                                    <div key={dim.key}>
                                                        <p className="mb-1.5 text-xs font-bold text-(--fg)">
                                                            {dim.key}:{' '}
                                                            <span className="text-(--accent-ink)">{activeVal}</span>
                                                        </p>
                                                        <div className="flex flex-wrap gap-2">
                                                            {dim.values.map(({ value, thumbUrl }) => {
                                                                const isSelected = activeVal === value;
                                                                // Evaluar combinación compatible con dimensiones previas
                                                                const compatibleVariants = product.variants.filter((v) => {
                                                                    if (v.options?.[dim.key] !== value) return false;
                                                                    for (let i = 0; i < dim.dimIdx; i += 1) {
                                                                        const prevKey = structuredVariantDimensions[i]!.key;
                                                                        const prevSelected = selectedVariant?.options?.[prevKey];
                                                                        if (prevSelected && v.options?.[prevKey] !== prevSelected) {
                                                                            return false;
                                                                        }
                                                                    }
                                                                    return true;
                                                                });
                                                                const inStockForCombo = compatibleVariants.some((v) => v.stock > 0);
                                                                const anyVariantInStock = product.variants.some(
                                                                    (v) => v.options?.[dim.key] === value && v.stock > 0,
                                                                );
                                                                const isDisabled = dim.dimIdx === 0 ? !anyVariantInStock : !inStockForCombo;

                                                                const handlePickOption = () => {
                                                                    // 1. Coincidencia exacta con el resto de opciones actuales
                                                                    const exactMatch = product.variants.find((v) => {
                                                                        if (v.options?.[dim.key] !== value) return false;
                                                                        return structuredVariantDimensions.every((other) => {
                                                                            if (other.key === dim.key) return true;
                                                                            const cur = selectedVariant?.options?.[other.key];
                                                                            return !cur || v.options?.[other.key] === cur;
                                                                        });
                                                                    });
                                                                    if (exactMatch && exactMatch.stock > 0) {
                                                                        handleSelectVariant(exactMatch);
                                                                        return;
                                                                    }
                                                                    // 2. Coincidencia compatible con stock > 0
                                                                    const bestCompatible =
                                                                        compatibleVariants.find((v) => v.stock > 0)
                                                                        ?? product.variants.find(
                                                                            (v) => v.options?.[dim.key] === value && v.stock > 0,
                                                                        )
                                                                        ?? exactMatch
                                                                        ?? compatibleVariants[0];
                                                                    if (bestCompatible) handleSelectVariant(bestCompatible);
                                                                };

                                                                return (
                                                                    <button
                                                                        key={value}
                                                                        type="button"
                                                                        disabled={isDisabled}
                                                                        onClick={handlePickOption}
                                                                        className={`inline-flex items-center gap-2 rounded-xl border px-2.5 py-1.5 text-xs font-semibold transition-all ${
                                                                            isSelected
                                                                                ? 'border-(--accent) bg-(--accent-subtle) text-(--accent-ink) ring-1 ring-(--accent)'
                                                                                : isDisabled
                                                                                    ? 'cursor-not-allowed border-(--border) opacity-40 line-through'
                                                                                    : 'border-(--border) bg-(--bg) hover:border-(--accent)'
                                                                        }`}
                                                                    >
                                                                        {thumbUrl ? (
                                                                            <img
                                                                                src={thumbUrl}
                                                                                alt={value}
                                                                                className="h-7 w-7 rounded-lg border border-(--border) object-cover"
                                                                            />
                                                                        ) : null}
                                                                        <span>{value}</span>
                                                                    </button>
                                                                );
                                                            })}
                                                        </div>
                                                    </div>
                                                );
                                            })
                                        ) : (
                                            <div>
                                                <p className="mb-2 text-xs font-bold text-(--fg)">
                                                    Formato / Opción:{' '}
                                                    <span className="text-(--accent-ink)">{selectedVariant?.title}</span>
                                                </p>
                                                <div className="flex flex-wrap gap-2">
                                                    {product.variants.map((variant) => {
                                                        const active = selectedVariant?.id === variant.id;
                                                        return (
                                                            <button
                                                                key={variant.id}
                                                                type="button"
                                                                disabled={variant.stock <= 0}
                                                                onClick={() => handleSelectVariant(variant)}
                                                                className={`rounded-xl border px-3 py-2 text-xs font-semibold transition-all ${
                                                                    active
                                                                        ? 'border-(--accent) bg-(--accent-subtle) text-(--accent-ink) ring-1 ring-(--accent)'
                                                                        : variant.stock <= 0
                                                                            ? 'cursor-not-allowed border-(--border) opacity-40 line-through'
                                                                            : 'border-(--border) bg-(--bg) hover:border-(--accent)'
                                                                }`}
                                                            >
                                                                {variant.title} ({variant.stock})
                                                            </button>
                                                        );
                                                    })}
                                                </div>
                                            </div>
                                        )}
                                        {selectedVariant ? (
                                            <p className="text-[11px] text-(--fg-muted)">
                                                Seleccionado: <strong className="text-(--fg)">{selectedVariant.title}</strong> ·{' '}
                                                {selectedVariant.stock > 0
                                                    ? `${selectedVariant.stock} unidades disponibles`
                                                    : 'Sin stock en esta combinación'}
                                            </p>
                                        ) : null}
                                    </div>
                                ) : null}

                                {/* Medios de pago reales de la tienda */}
                                {activePaymentBadges.length > 0 ? (
                                    <div className="mt-5">
                                        <p className="mb-2 text-[11px] font-extrabold tracking-wider text-(--fg-muted) uppercase">
                                            Medios de pago activos en esta vitrina
                                        </p>
                                        <div className="flex flex-wrap gap-1.5">
                                            {activePaymentBadges.map((badge) => (
                                                <span
                                                    key={badge}
                                                    className="inline-flex items-center gap-1 rounded-lg border border-(--border) bg-(--bg-subtle) px-2.5 py-1 text-xs font-medium text-(--fg)"
                                                >
                                                    {badge.includes('Transferencia') ? (
                                                        <IconBuildingBank size={13} className="text-(--accent-ink)" />
                                                    ) : (
                                                        <IconCreditCard size={13} className="text-(--accent-ink)" />
                                                    )}
                                                    {badge}
                                                </span>
                                            ))}
                                        </div>
                                    </div>
                                ) : null}
                            </div>

                            {/* ZONA 3 (3 cols): Caja de Compra Directa + Pasaporte de Confianza Simple */}
                            <div className="space-y-4 lg:col-span-3">
                                <div className="rounded-2xl border border-(--border) bg-(--bg-subtle)/35 p-4">
                                    {/* Despacho real calculado a la comuna elegida */}
                                    <div className="space-y-3 border-b border-(--border) pb-3.5 text-xs">
                                        {shipping.shippingEnabled ? (
                                            <div className="flex items-start gap-2.5">
                                                <IconTruck size={18} className="mt-0.5 shrink-0 text-(--accent-ink)" />
                                                <div>
                                                    <p className="font-bold text-(--fg)">
                                                        {computedShippingCostClp === 0 ? (
                                                            <span className="text-emerald-600 dark:text-emerald-400">
                                                                Despacho gratis a {deliveryLocation.communeName}
                                                            </span>
                                                        ) : (
                                                            `Despacho a ${deliveryLocation.communeName}: ${formatClp(computedShippingCostClp)}`
                                                        )}
                                                    </p>
                                                    <p className="mt-0.5 text-[11px] text-(--fg-muted)">
                                                        {isSameRegion ? 'Tarifa local' : `Tarifa regional (${deliveryLocation.regionName})`} ·{' '}
                                                        {shipping.estimatedDaysLabel || '24 a 48 hrs hábiles'}
                                                        {computedShippingCostClp > 0 && shipping.freeShippingOverClp != null
                                                            ? ` · Gratis sobre ${formatClp(shipping.freeShippingOverClp)}`
                                                            : ''}
                                                    </p>
                                                </div>
                                            </div>
                                        ) : null}

                                        {shipping.pickupEnabled ? (
                                            <div className="flex items-start gap-2.5">
                                                <IconMapPin size={18} className="mt-0.5 shrink-0 text-(--accent-ink)" />
                                                <div>
                                                    <p className="font-bold text-(--fg)">Retiro presencial sin costo</p>
                                                    <p className="mt-0.5 text-[11px] text-(--fg-muted)">
                                                        {shipping.pickupCommuneName || product.store.communeName || 'Santiago'}
                                                    </p>
                                                </div>
                                            </div>
                                        ) : null}
                                    </div>

                                    {/* Stock & Cantidad */}
                                    <div className="py-3.5">
                                        <div className="flex items-center justify-between text-xs">
                                            <span className="font-bold text-(--fg)">
                                                {effectiveStock > 0 ? `En stock (${effectiveStock} u.)` : 'Agotado'}
                                            </span>
                                            {effectiveStock > 1 ? (
                                                <div className="inline-flex items-center rounded-xl border border-(--border) bg-(--surface)">
                                                    <button aria-label="Quitar una unidad"
                                                        type="button"
                                                        onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                                                        className="h-7 w-7 font-bold"
                                                    >
                                                        −
                                                    </button>
                                                    <span className="px-2.5 font-bold">{quantity}</span>
                                                    <button aria-label="Agregar una unidad"
                                                        type="button"
                                                        onClick={() => setQuantity((q) => Math.min(effectiveStock, q + 1))}
                                                        className="h-7 w-7 font-bold"
                                                    >
                                                        +
                                                    </button>
                                                </div>
                                            ) : null}
                                        </div>
                                    </div>

                                    {/* Botones de acción */}
                                    <div className="space-y-2">
                                        <button
                                            type="button"
                                            disabled={effectiveStock <= 0}
                                            onClick={handleBuyNow}
                                            className="flex h-11 w-full items-center justify-center rounded-2xl bg-(--accent) px-4 text-sm font-extrabold text-white shadow-xs transition-opacity hover:opacity-95 disabled:cursor-not-allowed disabled:opacity-45"
                                        >
                                            Comprar directo ahora
                                        </button>
                                        <button
                                            type="button"
                                            disabled={effectiveStock <= 0}
                                            onClick={handleAddToCart}
                                            className="flex h-11 w-full items-center justify-center gap-2 rounded-2xl border border-(--accent-border) bg-(--accent-subtle) px-4 text-sm font-bold text-(--accent-ink) transition-colors hover:bg-(--accent) hover:text-white disabled:cursor-not-allowed disabled:opacity-45"
                                        >
                                            {addedFeedback ? <IconCheck size={17} /> : <IconShoppingBag size={17} />}
                                            <span>{addedFeedback ? 'En tu Bolsa Simple' : 'Agregar a Mi Bolsa'}</span>
                                        </button>
                                    </div>

                                    <p className="mt-3 flex items-start gap-1.5 text-[11px] leading-4 text-(--fg-muted)">
                                        <IconShieldCheck size={15} className="mt-0.5 shrink-0 text-(--accent-ink)" />
                                        <span>
                                            Requiere <strong>Cuenta Simple verificada</strong> para proteger comprador y tienda contra estafas.
                                        </span>
                                    </p>
                                </div>

                                {/* PASAPORTE DE CONFIANZA SIMPLE (100% métricas reales de PostgreSQL) */}
                                <div className="rounded-2xl border border-(--accent-border) bg-(--surface) p-4">
                                    <div className="mb-3 flex items-center justify-between">
                                        <span className="inline-flex items-center gap-1 text-[11px] font-extrabold tracking-wider text-(--accent-ink) uppercase">
                                            <IconShieldCheck size={14} /> Pasaporte de Confianza
                                        </span>
                                        {product.store.isVerified ? (
                                            <span className="rounded-full bg-emerald-500/12 px-2 py-0.5 text-[10px] font-extrabold text-emerald-700 dark:text-emerald-400">
                                                Verificada
                                            </span>
                                        ) : null}
                                    </div>

                                    <div className="flex items-center gap-2.5">
                                        <div className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-(--border) bg-(--accent-subtle) text-xs font-extrabold text-(--accent-ink)">
                                            {product.store.logoUrl ? (
                                                <img src={product.store.logoUrl} alt="" className="h-full w-full object-cover" />
                                            ) : (
                                                <IconBuildingStore size={18} />
                                            )}
                                        </div>
                                        <div className="min-w-0">
                                            <p className="truncate text-sm font-extrabold text-(--fg)">{product.store.displayName}</p>
                                            <p className="truncate text-[11px] text-(--fg-muted)">
                                                {product.store.communeName || 'Chile'}
                                                {storeDetail.verifiedTaxIdMasked ? ` · RUT ${storeDetail.verifiedTaxIdMasked}` : ''}
                                            </p>
                                        </div>
                                    </div>

                                    <dl className="mt-3.5 space-y-2 border-t border-(--border)/70 pt-3 text-xs">
                                        <div className="flex items-center justify-between">
                                            <dt className="text-(--fg-muted)">Pedidos entregados</dt>
                                            <dd className="font-extrabold text-(--fg)">{storeDetail.completedOrdersCount}</dd>
                                        </div>
                                        <div className="flex items-center justify-between">
                                            <dt className="text-(--fg-muted)">Consultas respondidas</dt>
                                            <dd className="font-extrabold text-(--fg)">
                                                {storeDetail.responseRatePct != null
                                                    ? `${storeDetail.responseRatePct}%`
                                                    : 'Sin consultas aún'}
                                            </dd>
                                        </div>
                                        <div className="flex items-center justify-between">
                                            <dt className="text-(--fg-muted)">Calificación verificada</dt>
                                            <dd className="inline-flex items-center gap-1 font-extrabold text-(--fg)">
                                                <IconStarFilled size={12} className="text-amber-500" />
                                                {product.store.ratingCount > 0
                                                    ? `${product.store.ratingAvg.toFixed(1)} (${product.store.ratingCount})`
                                                    : 'Nueva'}
                                            </dd>
                                        </div>
                                    </dl>

                                    <Link
                                        href={`/tienda/${product.store.slug}`}
                                        className="mt-3.5 flex h-9 w-full items-center justify-center gap-1.5 rounded-xl border border-(--border) bg-(--bg-subtle) text-xs font-bold text-(--fg) transition-colors hover:border-(--accent) hover:text-(--accent-ink)"
                                    >
                                        Visitar vitrina completa <IconArrowRight size={14} />
                                    </Link>
                                </div>
                            </div>
                        </div>
                    </section>

                    {/* MÁS DE ESTA MISMA VITRINA */}
                    {product.storeProducts?.length ? (
                        <section className="mt-7">
                            <div className="mb-3.5 flex items-center justify-between">
                                <h2 className="text-lg font-extrabold text-(--fg)">
                                    Más productos de {product.store.displayName}
                                </h2>
                                <Link
                                    href={`/tienda/${product.store.slug}`}
                                    className="text-xs font-bold text-(--accent-ink) hover:underline"
                                >
                                    Ver toda la vitrina →
                                </Link>
                            </div>
                            <div className="grid grid-cols-2 gap-3.5 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
                                {product.storeProducts.slice(0, 5).map((item) => (
                                    <ProductCard key={item.id} product={item} />
                                ))}
                            </div>
                        </section>
                    ) : null}

                    {/* FICHA TÉCNICA + DESCRIPCIÓN + CONSULTAS DIRECTAS + RESEÑAS VERIFICADAS */}
                    <div className="mt-8 grid gap-7 lg:grid-cols-12">
                        <div className="space-y-6 lg:col-span-8">
                            <section className="rounded-3xl border border-(--border) bg-(--surface) p-5 sm:p-6">
                                <h2 className="mb-4 text-lg font-extrabold text-(--fg)">Especificaciones y detalle</h2>
                                <div className="overflow-hidden rounded-2xl border border-(--border)">
                                    <table className="w-full text-left text-xs">
                                        <tbody className="divide-y divide-(--border)">
                                            <tr className="bg-(--bg-subtle)/60">
                                                <th className="w-2/5 px-4 py-2.5 font-bold text-(--fg)">Vitrina</th>
                                                <td className="px-4 py-2.5 text-(--fg-muted)">{product.store.displayName}</td>
                                            </tr>
                                            <tr>
                                                <th className="w-2/5 px-4 py-2.5 font-bold text-(--fg)">Condición</th>
                                                <td className="px-4 py-2.5 text-(--fg-muted)">{conditionLabel(product.condition)}</td>
                                            </tr>
                                            {product.sku ? (
                                                <tr className="bg-(--bg-subtle)/60">
                                                    <th className="w-2/5 px-4 py-2.5 font-bold text-(--fg)">Código SKU</th>
                                                    <td className="px-4 py-2.5 text-(--fg-muted)">{product.sku}</td>
                                                </tr>
                                            ) : null}
                                            {attributeEntries.map(([key, val], i) => (
                                                <tr key={key} className={i % 2 === 0 ? 'bg-(--bg-subtle)/60' : ''}>
                                                    <th className="w-2/5 px-4 py-2.5 font-bold text-(--fg)">{key}</th>
                                                    <td className="px-4 py-2.5 text-(--fg-muted)">{val}</td>
                                                </tr>
                                            ))}
                                        </tbody>
                                    </table>
                                </div>

                                <h3 className="mt-6 mb-2 text-base font-extrabold text-(--fg)">Descripción de la tienda</h3>
                                <p className="whitespace-pre-line text-sm leading-6 text-(--fg-muted)">
                                    {product.description || 'Producto con stock en línea y despacho directo de la tienda.'}
                                </p>
                            </section>

                            {/* Consultas directas a la tienda */}
                            <section className="rounded-3xl border border-(--border) bg-(--surface) p-5 sm:p-6">
                                <h2 className="mb-1.5 flex items-center gap-2 text-lg font-extrabold text-(--fg)">
                                    <IconMessageQuestion size={21} className="text-(--accent-ink)" />
                                    Consultas directas a {product.store.displayName}
                                </h2>
                                <p className="mb-3 text-xs text-(--fg-muted)">
                                    Haz clic en una consulta frecuente o escribe tu pregunta directamente al vendedor:
                                </p>

                                <div className="mb-3 flex flex-wrap gap-1.5">
                                    {QUICK_QUESTION_CHIPS.map((chip) => (
                                        <button
                                            key={chip}
                                            type="button"
                                            onClick={() => setQuestionText(chip)}
                                            className="rounded-full border border-(--accent-border) bg-(--accent-subtle) px-3 py-1 text-xs font-semibold text-(--accent-ink) transition-colors hover:bg-(--accent) hover:text-white"
                                        >
                                            {chip}
                                        </button>
                                    ))}
                                </div>

                                <form onSubmit={handleAskQuestion} className="mb-5 flex gap-2">
                                    <input
                                        type="text"
                                        value={questionText}
                                        onChange={(e) => setQuestionText(e.target.value)}
                                        placeholder="Escribe tu consulta para la tienda…"
                                        className="h-10 flex-1 rounded-xl border border-(--border) bg-(--bg) px-3.5 text-sm outline-none focus:border-(--accent)"
                                    />
                                    <PanelButton type="submit" variant="primary" disabled={asking} className="h-10 px-5 text-sm">
                                        {asking ? 'Enviando…' : 'Preguntar'}
                                    </PanelButton>
                                </form>
                                {qaNotice ? <PanelNotice tone="info" className="mb-4">{qaNotice}</PanelNotice> : null}

                                {product.questions.length ? (
                                    <div className="space-y-4">
                                        {product.questions.map((q) => (
                                            <div key={q.id} className="border-b border-(--border) pb-3.5 last:border-b-0 last:pb-0">
                                                <div className="flex items-center justify-between text-[11px] text-(--fg-muted)">
                                                    <span>{q.authorName}</span>
                                                    <span>{new Date(q.createdAt).toLocaleDateString('es-CL')}</span>
                                                </div>
                                                <p className="mt-0.5 text-sm font-semibold text-(--fg)">{q.question}</p>
                                                {q.answer ? (
                                                    <p className="mt-1.5 border-l-2 border-(--accent) pl-3 text-sm text-(--fg-muted)">
                                                        {q.answer}
                                                    </p>
                                                ) : (
                                                    <p className="mt-1 text-xs text-(--fg-muted)">Esperando respuesta de la vitrina</p>
                                                )}
                                            </div>
                                        ))}
                                    </div>
                                ) : (
                                    <p className="text-xs text-(--fg-muted)">Aún no hay consultas públicas en este producto.</p>
                                )}
                            </section>
                        </div>

                        {/* Evaluaciones reales verificadas */}
                        <div className="lg:col-span-4">
                            <section className="rounded-3xl border border-(--border) bg-(--surface) p-5 sm:p-6">
                                <h2 className="mb-3 text-lg font-extrabold text-(--fg)">Reseñas verificadas</h2>
                                <div className="mb-4 flex items-center gap-3 rounded-2xl bg-(--bg-subtle) p-3.5">
                                    <span className="text-4xl font-extrabold text-(--accent-ink)">
                                        {product.store.ratingCount > 0 ? product.store.ratingAvg.toFixed(1) : '—'}
                                    </span>
                                    <div>
                                        <div className="flex items-center text-amber-500">
                                            {[1, 2, 3, 4, 5].map((s) => (
                                                <IconStarFilled key={s} size={15} />
                                            ))}
                                        </div>
                                        <p className="mt-0.5 text-xs text-(--fg-muted)">
                                            Solo compradores con pedido entregado
                                        </p>
                                    </div>
                                </div>

                                {product.storeReviews?.length ? (
                                    <div className="space-y-3.5">
                                        {product.storeReviews.map((rev) => (
                                            <div key={rev.id} className="border-b border-(--border) pb-3 last:border-b-0 last:pb-0">
                                                <div className="mb-1 flex items-center justify-between text-xs">
                                                    <span className="font-bold text-(--fg)">{rev.buyerName} · Entrega confirmada</span>
                                                    <span className="inline-flex items-center gap-0.5 font-bold text-amber-500">
                                                        <IconStarFilled size={12} /> {rev.rating}.0
                                                    </span>
                                                </div>
                                                <p className="text-xs leading-5 text-(--fg-muted)">
                                                    {rev.comment || 'Compra directa verificada.'}
                                                </p>
                                                {rev.sellerReply ? (
                                                    <p className="mt-1.5 border-l-2 border-(--accent) pl-2.5 text-[11px] text-(--fg-muted)">
                                                        <strong className="text-(--fg)">Respuesta de la vitrina:</strong> {rev.sellerReply}
                                                    </p>
                                                ) : null}
                                            </div>
                                        ))}
                                    </div>
                                ) : (
                                    <p className="text-xs text-(--fg-muted)">
                                        Esta tienda aún no acumula reseñas escritas.
                                    </p>
                                )}
                            </section>
                        </div>
                    </div>

                    {/* ALTERNATIVAS DIRECTAS DEL MISMO RUBRO */}
                    {product.relatedProducts?.length ? (
                        <section className="mt-8">
                            <h2 className="mb-3.5 text-lg font-extrabold text-(--fg)">
                                Alternativas directas en {product.categoryName || 'este rubro'}
                            </h2>
                            <div className="grid grid-cols-2 gap-3.5 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
                                {product.relatedProducts.slice(0, 5).map((item) => (
                                    <ProductCard key={item.id} product={item} />
                                ))}
                            </div>
                        </section>
                    ) : null}
                </div>
            </main>
            <Footer />
        </>
    );
}
