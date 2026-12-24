'use client';

import { useEffect, useMemo, useState } from 'react';
import { IconBrandInstagram, IconBrandWhatsapp, IconCheck, IconCopy } from '@tabler/icons-react';
import type { TiendaCouponView, TiendaProductCardView } from '@simple/types';
import { PanelButton, PanelCard, PanelPageHeader, PanelQrShareCard } from '@simple/ui/panel';
import { formatClp } from '@/lib/format';
import { TIENDAS_SITE_URL } from '@/lib/site-url';
import { tiendasFetch, type SellerCouponsResponse, type SellerOverviewResponse } from '@/lib/tiendas-api';

export default function SellerDifusionPage() {
    const [overview, setOverview] = useState<SellerOverviewResponse | null>(null);
    const [products, setProducts] = useState<TiendaProductCardView[]>([]);
    const [coupons, setCoupons] = useState<TiendaCouponView[]>([]);
    const [selectedProductId, setSelectedProductId] = useState('');
    const [copiedCaption, setCopiedCaption] = useState(false);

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

    const socialCaption = useMemo(() => {
        if (!store) return '';
        if (!selectedProduct) {
            return [
                `✨ Visita nuestra vitrina oficial ${store.displayName} en SimpleTiendas`,
                'Compra directo a precio real (0% comisión intermediaria) con despacho a todo Chile o retiro presencial.',
                activeCoupon
                    ? `🎟️ Usa el cupón ${activeCoupon.code} para obtener ${
                        activeCoupon.discountType === 'percent'
                            ? `${activeCoupon.discountValue}% de descuento`
                            : `${formatClp(activeCoupon.discountValue)} de descuento`
                    }.`
                    : '',
                `👉 ${storeUrl}`,
            ]
                .filter(Boolean)
                .join('\n\n');
        }

        const prodUrl = `${origin}/producto/${selectedProduct.slug}`;
        const hasDisc = Boolean(
            selectedProduct.compareAtPriceClp && selectedProduct.compareAtPriceClp > selectedProduct.priceClp,
        );
        return [
            `🛍️ ${selectedProduct.title}`,
            hasDisc
                ? `Precio directo en nuestra vitrina: ${formatClp(selectedProduct.priceClp)} (antes ${formatClp(selectedProduct.compareAtPriceClp)})`
                : `Precio directo en nuestra vitrina: ${formatClp(selectedProduct.priceClp)} (0% recargo de comisión)`,
            selectedProduct.freeShippingEligible
                ? '🚚 Despacho gratis disponible + compra protegida con cuenta verificada.'
                : '🚚 Despacho rápido a todo Chile y opción de retiro presencial.',
            activeCoupon
                ? `🎟️ Cupón activo: ${activeCoupon.code}`
                : '',
            `Compra directo aquí 👉 ${prodUrl}`,
        ]
            .filter(Boolean)
            .join('\n\n');
    }, [activeCoupon, origin, selectedProduct, store, storeUrl]);

    const handleCopyCaption = async () => {
        await navigator.clipboard.writeText(socialCaption);
        setCopiedCaption(true);
        window.setTimeout(() => setCopiedCaption(false), 1800);
    };

    return (
        <div className="space-y-6">
            <PanelPageHeader
                title="Kit de difusión social y QR de vitrina"
                description="Comparte tus productos en Instagram, TikTok o WhatsApp e imprime el cartel QR oficial de tu vitrina para ferias, empaques o mostrador."
            />

            <div className="grid gap-6 lg:grid-cols-12">
                <PanelCard size="md" className="space-y-4 lg:col-span-7">
                    <div className="flex items-center gap-2">
                        <IconBrandInstagram size={20} className="text-(--accent-ink)" />
                        <h2 className="text-base font-bold">Generador de publicación en 1 clic</h2>
                    </div>

                    <div>
                        <label htmlFor="tiendas-difusion-que-quieres-promocionar" className="mb-1 block text-xs font-semibold">¿Qué quieres promocionar?</label>
                        <select id="tiendas-difusion-que-quieres-promocionar"
                            value={selectedProductId}
                            onChange={(e) => setSelectedProductId(e.target.value)}
                            className="form-select h-10 w-full rounded-xl border border-(--border) bg-(--bg) px-3 text-xs font-medium"
                        >
                            <option value="">Mi vitrina completa ({store?.displayName})</option>
                            {products.map((p) => (
                                <option key={p.id} value={p.id}>
                                    {p.title} ({formatClp(p.priceClp)})
                                </option>
                            ))}
                        </select>
                    </div>

                    <textarea aria-label="Texto para redes sociales"
                        rows={7}
                        readOnly
                        value={socialCaption}
                        className="w-full rounded-xl border border-(--border) bg-(--bg-subtle)/60 p-3.5 text-xs leading-5 text-(--fg)"
                    />

                    <div className="flex flex-wrap gap-2">
                        <PanelButton type="button" variant="primary" size="sm" onClick={() => void handleCopyCaption()}>
                            {copiedCaption ? <IconCheck size={15} /> : <IconCopy size={15} />}
                            <span>{copiedCaption ? 'Texto copiado para Instagram/TikTok' : 'Copiar texto listo'}</span>
                        </PanelButton>

                        <a
                            href={`https://wa.me/?text=${encodeURIComponent(socialCaption)}`}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex h-9 items-center gap-1.5 rounded-[10px] border border-emerald-500/40 bg-emerald-500/10 px-3.5 text-xs font-semibold text-emerald-700 hover:bg-emerald-500/20 dark:text-emerald-300"
                        >
                            <IconBrandWhatsapp size={16} /> Enviar por WhatsApp
                        </a>
                    </div>
                </PanelCard>

                <div className="lg:col-span-5">
                    <PanelQrShareCard
                        publicUrl={storeUrl}
                        displayName={store?.displayName || 'Mi Vitrina'}
                        subtitle="Ideal para tarjetas de agradecimiento en tus envíos, ferias o mostrador."
                        printPillLabel="SIMPLETIENDAS · VITRINA DIRECTA"
                        printSubtitle="Escanea para ver nuestro catálogo actualizado y comprar directo sin comisiones."
                        whatsappMessage={socialCaption || undefined}
                        qrHexColor="2A1A6E"
                        accentHex="#7859FF"
                    />
                </div>
            </div>
        </div>
    );
}
