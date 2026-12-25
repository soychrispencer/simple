'use client';

import { useEffect, useMemo, useState } from 'react';
import { IconBrandWhatsapp, IconCheck, IconCopy } from '@tabler/icons-react';
import type { TiendaCouponView, TiendaProductCardView } from '@simple/types';
import { PanelField, PanelPageHeader, PanelQrShareCard, PanelSectionTabs } from '@simple/ui/panel';
import { promotionTabs } from '@/components/panel/panel-section-tabs';
import { couponLabel, formatClp } from '@/lib/format';
import { TIENDAS_SITE_URL } from '@/lib/site-url';
import { tiendasFetch, type SellerCouponsResponse, type SellerOverviewResponse } from '@/lib/tiendas-api';

export default function SharePage() {
    const [overview, setOverview] = useState<SellerOverviewResponse | null>(null);
    const [products, setProducts] = useState<TiendaProductCardView[]>([]);
    const [coupons, setCoupons] = useState<TiendaCouponView[]>([]);
    const [selectedProductId, setSelectedProductId] = useState('');
    const [copied, setCopied] = useState(false);

    useEffect(() => {
        Promise.all([
            tiendasFetch<SellerOverviewResponse>('/api/tiendas/panel/overview'),
            tiendasFetch<{ items: TiendaProductCardView[] }>('/api/tiendas/panel/products'),
            tiendasFetch<SellerCouponsResponse>('/api/tiendas/panel/coupons'),
        ]).then(([ovRes, prodRes, cpRes]) => {
            if (ovRes.ok && ovRes.data) setOverview(ovRes.data);
            if (prodRes.ok && prodRes.data?.items) {
                const active = prodRes.data.items.filter((p) => p.status === 'active');
                setProducts(active);
                if (active[0]) setSelectedProductId(active[0].id);
            }
            if (cpRes.ok && cpRes.data?.coupons) {
                setCoupons(cpRes.data.coupons.filter((c) => c.isActive));
            }
        });
    }, []);

    const store = overview?.store;
    const origin = typeof window !== 'undefined' ? window.location.origin : TIENDAS_SITE_URL;
    const storeUrl = store ? `${origin}/tienda/${store.slug}` : origin;

    const selectedProduct = useMemo(
        () => products.find((p) => p.id === selectedProductId) ?? null,
        [products, selectedProductId],
    );
    const activeCoupon = coupons[0] ?? null;

    const caption = useMemo(() => {
        if (!store) return '';
        const coupon = activeCoupon ? `Usa el código ${activeCoupon.code}: ${couponLabel(activeCoupon).replace(' con cupón', ' de descuento')}.` : '';
        if (!selectedProduct) return [`Compra directo en ${store.displayName}.`, coupon, storeUrl].filter(Boolean).join('\n\n');
        const { compareAtPriceClp: before, priceClp: price } = selectedProduct;
        return [
            selectedProduct.title,
            before && before > price ? `${formatClp(price)} (antes ${formatClp(before)})` : formatClp(price),
            selectedProduct.freeShippingEligible ? 'Con envío gratis.' : '',
            coupon,
            `${origin}/producto/${selectedProduct.slug}`,
        ].filter(Boolean).join('\n\n');
    }, [activeCoupon, origin, selectedProduct, store, storeUrl]);

    const handleCopyCaption = async () => {
        await navigator.clipboard.writeText(caption);
        setCopied(true);
        window.setTimeout(() => setCopied(false), 1800);
    };

    return (
        <div className="grid grid-cols-[minmax(0,1fr)] gap-4">
            <PanelPageHeader title="Promoción" description="Un texto listo para tus redes y el QR de tu tienda." />
            <PanelSectionTabs items={promotionTabs} activeKey="compartir" ariaLabel="Secciones de promoción" />

            <div className="grid grid-cols-[minmax(0,1fr)] gap-4 lg:grid-cols-[1fr_22rem] lg:items-start">
                <section className="simple-card grid grid-cols-[minmax(0,1fr)] gap-4 p-5">
                    <PanelField label="Qué quieres mostrar">
                        <select value={selectedProductId} onChange={(event) => setSelectedProductId(event.target.value)} className="form-select">
                            <option value="">Toda mi tienda</option>
                            {products.map((product) => <option key={product.id} value={product.id}>{product.title}</option>)}
                        </select>
                    </PanelField>
                    <p className="min-h-40 rounded-[1.25rem] bg-(--bg-subtle) p-4 break-words whitespace-pre-line">{caption}</p>
                    <div className="flex flex-wrap gap-2">
                        <button type="button" className="simple-chip simple-chip--ink" onClick={() => void handleCopyCaption()}>
                            {copied ? <IconCheck size={18} aria-hidden /> : <IconCopy size={18} aria-hidden />} {copied ? 'Copiado' : 'Copiar texto'}
                        </button>
                        <a href={`https://wa.me/?text=${encodeURIComponent(caption)}`} target="_blank" rel="noreferrer" className="simple-chip simple-chip--soft"><IconBrandWhatsapp size={18} aria-hidden /> WhatsApp</a>
                    </div>
                </section>

                <PanelQrShareCard
                    publicUrl={storeUrl}
                    displayName={store?.displayName || 'Tu tienda'}
                    subtitle="Para tus envíos, ferias o mostrador."
                    printPillLabel="Compra aquí"
                    printSubtitle="Escanea para ver nuestros productos."
                    whatsappMessage={caption || undefined}
                    qrHexColor="0B0B0C"
                    accentHex="#0B0B0C"
                />
            </div>
        </div>
    );
}
