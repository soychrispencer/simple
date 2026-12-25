'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { IconDownload, IconFileImport, IconPlus } from '@tabler/icons-react';
import type { TiendaProductStatus } from '@simple/types';
import { SimpleLoading } from '@simple/ui/layout';
import { PanelEmptyState, PanelNotice, PanelPageHeader, PanelSectionTabs } from '@simple/ui/panel';
import { catalogTabs } from '@/components/panel/panel-section-tabs';
import { todayKey } from '@simple/utils';
import { CatalogImport } from '@/components/panel/catalog-import';
import { SellerProductItem, type SellerProductRow } from '@/components/panel/seller-product-item';
import { tiendasFetch } from '@/lib/tiendas-api';

type BoostQuota = {
    planId: string;
    planName: string;
    monthlyAllowance: number;
    usedLast30d: number;
    remaining: number;
};

export default function SellerProductsPage() {
    const [items, setItems] = useState<SellerProductRow[]>([]);
    const [boostQuota, setBoostQuota] = useState<BoostQuota | null>(null);
    const [loading, setLoading] = useState(true);
    const [notice, setNotice] = useState('');
    const [noticeTone, setNoticeTone] = useState<'success' | 'error'>('error');
    const [importOpen, setImportOpen] = useState(false);

    const loadProducts = useCallback(async () => {
        setLoading(true);
        const res = await tiendasFetch<{ items: SellerProductRow[]; boostQuota?: BoostQuota }>('/api/tiendas/panel/products');
        if (res.ok && res.data) {
            setItems(res.data.items);
            if (res.data.boostQuota) setBoostQuota(res.data.boostQuota);
        }
        setLoading(false);
    }, []);

    useEffect(() => {
        void loadProducts();
    }, [loadProducts]);

    const handleQuickPatch = async (productId: string, patch: { priceClp?: number; stock?: number; status?: TiendaProductStatus }) => {
        setNotice('');
        setNoticeTone('error');
        const res = await tiendasFetch(`/api/tiendas/panel/products/${productId}/quick-edit`, {
            method: 'PATCH',
            body: JSON.stringify(patch),
        });
        if (!res.ok) {
            setNotice(res.error || 'No pudimos guardar el cambio.');
            return;
        }
        void loadProducts();
    };

    const handleBoostProduct = async (productId: string) => {
        setNotice('');
        setNoticeTone('error');
        const res = await tiendasFetch<{ boostedUntil: string; quota: BoostQuota }>(
            `/api/tiendas/panel/products/${encodeURIComponent(productId)}/boost`,
            { method: 'POST' },
        );
        if (!res.ok) {
            setNotice(res.error || 'No pudimos destacar el producto.');
            return;
        }
        setNoticeTone('success');
        setNotice('Listo. Se verá primero durante 7 días.');
        void loadProducts();
    };

    const handleExportCsv = () => {
        const escapeCell = (val: string | number | null | undefined) => {
            const s = String(val ?? '');
            return /[",\n;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
        };
        const header = ['titulo', 'precio', 'stock', 'estado', 'sku', 'ventas', 'visitas', 'slug'].join(',');
        const lines = items.map((it) =>
            [
                escapeCell(it.title),
                it.priceClp,
                it.stock,
                escapeCell(it.status),
                escapeCell(it.sku ?? ''),
                it.salesCount,
                it.viewsCount,
                escapeCell(it.slug),
            ].join(','),
        );
        const blob = new Blob([`\uFEFF${[header, ...lines].join('\n')}`], { type: 'text/csv;charset=utf-8;' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `catalogo-simpletiendas-${todayKey()}.csv`;
        a.click();
        URL.revokeObjectURL(url);
    };

    return (
        <div className="grid grid-cols-[minmax(0,1fr)] gap-4">
            <PanelPageHeader
                title="Catálogo"
                description={boostQuota && boostQuota.monthlyAllowance > 0 ? `Puedes destacar ${boostQuota.remaining} de ${boostQuota.monthlyAllowance} productos este mes.` : 'Cambia el precio o el stock aquí mismo.'}
                actions={(
                    <div className="flex flex-wrap items-center gap-2">
                        {items.length > 0 ? <button type="button" className="simple-chip" onClick={handleExportCsv}><IconDownload size={18} aria-hidden /> Descargar</button> : null}
                        <button type="button" className="simple-chip" aria-pressed={importOpen} onClick={() => setImportOpen((open) => !open)}><IconFileImport size={18} aria-hidden /> Importar</button>
                        <Link href="/panel/publicar" className="simple-chip simple-chip--ink hidden lg:inline-flex"><IconPlus size={18} aria-hidden /> Publicar</Link>
                    </div>
                )}
            />
            <PanelSectionTabs items={catalogTabs} activeKey="productos" ariaLabel="Secciones del catálogo" />

            {notice ? <PanelNotice tone={noticeTone}>{notice}</PanelNotice> : null}
            {importOpen ? (
                <CatalogImport
                    onClose={() => setImportOpen(false)}
                    onImported={(count) => {
                        setImportOpen(false);
                        setNoticeTone('success');
                        setNotice(count === 1 ? 'Agregamos 1 producto.' : `Agregamos ${count} productos.`);
                        void loadProducts();
                    }}
                />
            ) : null}

            {loading && items.length === 0 ? <SimpleLoading /> : items.length === 0 ? (
                <PanelEmptyState title="Tu catálogo está vacío" description="Publica el primero: con una foto y el precio basta." action={<Link href="/panel/publicar" className="simple-chip simple-chip--ink hidden lg:inline-flex">Publicar un producto</Link>} />
            ) : (
                <ul className="grid gap-3">
                    {items.map((item) => (
                        <SellerProductItem
                            // Al volver del servidor, los campos parten del valor guardado.
                            key={`${item.id}:${item.priceClp}:${item.stock}`}
                            item={item}
                            canBoost={(boostQuota?.remaining ?? 0) > 0}
                            onPatch={(patch) => void handleQuickPatch(item.id, patch)}
                            onBoost={() => void handleBoostProduct(item.id)}
                        />
                    ))}
                </ul>
            )}
        </div>
    );
}
