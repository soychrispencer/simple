'use client';

import { MediaImage } from '@simple/ui/content';
import { todayKey } from '@simple/utils';
import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { IconDownload, IconEdit, IconExternalLink, IconFileImport, IconPlus, IconRocket, IconSparkles, IconUpload } from '@tabler/icons-react';
import type { TiendaProductCardView, TiendaProductStatus } from '@simple/types';
import { PanelButton, PanelButtonLink, PanelNotice, PanelPageHeader } from '@simple/ui/panel';
import { formatClp } from '@/lib/format';
import { tiendasFetch } from '@/lib/tiendas-api';

type SellerProductRow = TiendaProductCardView & {
    sku?: string | null;
    viewsCount: number;
    salesCount: number;
};

type BoostQuota = {
    planId: string;
    planName: string;
    monthlyAllowance: number;
    usedLast30d: number;
    remaining: number;
};

type MigratorPreviewItem = {
    sourceFormat: 'shopify' | 'mercadolibre' | 'simple';
    title: string;
    originalPriceClp: number;
    adjustedPriceClp: number;
    compareAtPriceClp: number | null;
    extraNetMarginClp: number;
    stock: number;
    variants: Array<{ title: string; stock: number }>;
};

type MigratorPreviewState = {
    detectedFormat: 'shopify' | 'mercadolibre' | 'simple';
    totalDetected: number;
    previewItems: MigratorPreviewItem[];
    errors: string[];
    requiresProUpgrade?: boolean;
};

export default function SellerProductsPage() {
    const [items, setItems] = useState<SellerProductRow[]>([]);
    const [boostQuota, setBoostQuota] = useState<BoostQuota | null>(null);
    const [loading, setLoading] = useState(true);
    const [notice, setNotice] = useState('');
    const [csvModalOpen, setCsvModalOpen] = useState(false);
    const [csvText, setCsvText] = useState('titulo,precio,cantidad disponible,condicion,descripcion\nPolera Algodón Orgánico,19990,12,Nuevo,100% algodón chileno peinado');
    const [priceAdjustmentPct, setPriceAdjustmentPct] = useState<number>(-8);
    const [previewData, setPreviewData] = useState<MigratorPreviewState | null>(null);
    const [previewing, setPreviewing] = useState(false);
    const [importing, setImporting] = useState(false);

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
        const res = await tiendasFetch(`/api/tiendas/panel/products/${productId}/quick-edit`, {
            method: 'PATCH',
            body: JSON.stringify(patch),
        });
        if (!res.ok) {
            setNotice(res.error || 'No se pudo actualizar el producto.');
            return;
        }
        void loadProducts();
    };

    const handleBoostProduct = async (productId: string) => {
        setNotice('');
        const res = await tiendasFetch<{ boostedUntil: string; quota: BoostQuota }>(
            `/api/tiendas/panel/products/${encodeURIComponent(productId)}/boost`,
            { method: 'POST' },
        );
        if (!res.ok) {
            setNotice(res.error || 'No se pudo activar el impulso.');
            return;
        }
        setNotice('¡Impulso de 7 días activado! Tu producto aparecerá destacado en portada y búsquedas.');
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

    const handleCsvFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (!file) return;
        const reader = new FileReader();
        reader.onload = () => {
            if (typeof reader.result === 'string') {
                setCsvText(reader.result);
                setPreviewData(null);
            }
        };
        reader.readAsText(file, 'utf-8');
    };

    const handlePreviewMigrator = async (pctOverride?: number) => {
        setPreviewing(true);
        setNotice('');
        const pct = pctOverride !== undefined ? pctOverride : priceAdjustmentPct;
        const res = await tiendasFetch<MigratorPreviewState>('/api/tiendas/panel/products/import-csv', {
            method: 'POST',
            body: JSON.stringify({ csvText, priceAdjustmentPct: pct, dryRun: true }),
        });
        setPreviewing(false);
        if (!res.ok || !res.data) {
            setNotice(res.error || 'No pudimos analizar el archivo.');
            return;
        }
        setPreviewData(res.data);
    };

    const handleImportCsv = async (e: React.FormEvent) => {
        e.preventDefault();
        setImporting(true);
        setNotice('');
        const res = await tiendasFetch<{ imported: number; detectedFormat?: string; errors: string[] }>('/api/tiendas/panel/products/import-csv', {
            method: 'POST',
            body: JSON.stringify({ csvText, priceAdjustmentPct, dryRun: false }),
        });
        setImporting(false);
        if (!res.ok) {
            setNotice(res.error || 'No se pudo importar el catálogo.');
            return;
        }
        const fmtLabel =
            res.data?.detectedFormat === 'shopify'
                ? 'Shopify'
                : res.data?.detectedFormat === 'mercadolibre'
                    ? 'Mercado Libre'
                    : 'CSV';
        setNotice(`¡Migración ${fmtLabel} completada! Se importaron ${res.data?.imported ?? 0} producto(s) a 0% comisión.`);
        setCsvModalOpen(false);
        setPreviewData(null);
        void loadProducts();
    };

    return (
        <div className="space-y-5">
            <PanelPageHeader
                title="Catálogo y control de stock"
                description="Edita precio o stock directo en la tabla sin abrir formularios largos."
                actions={(
                    <div className="flex flex-wrap gap-2">
                        {items.length > 0 ? (
                            <PanelButton type="button" variant="secondary" size="sm" onClick={handleExportCsv}>
                                <IconDownload size={15} /> Exportar CSV
                            </PanelButton>
                        ) : null}
                        <PanelButton type="button" variant="secondary" size="sm" onClick={() => setCsvModalOpen((v) => !v)}>
                            <IconFileImport size={15} /> Migrar ML / Shopify / CSV
                        </PanelButton>
                        <PanelButtonLink href="/panel/publicar" variant="primary" size="sm">
                            <IconPlus size={15} /> Nuevo producto
                        </PanelButtonLink>
                    </div>
                )}
            />

            {boostQuota ? (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-(--accent-border) bg-(--accent-soft) px-4 py-3 text-xs">
                    <span className="inline-flex items-center gap-1.5 font-semibold text-(--fg)">
                        <IconRocket size={16} className="text-(--accent-ink)" />
                        Impulsos destacados (Plan {boostQuota.planName}):{' '}
                        <strong>
                            {boostQuota.remaining} de {boostQuota.monthlyAllowance} disponibles este mes
                        </strong>
                    </span>
                    {boostQuota.monthlyAllowance === 0 ? (
                        <Link href="/panel/planes" className="font-bold text-(--accent-ink) hover:underline">
                            Subir a Plan Pro (incluye 2 impulsos/mes) →
                        </Link>
                    ) : null}
                </div>
            ) : null}

            {notice ? <PanelNotice tone="info">{notice}</PanelNotice> : null}

            {csvModalOpen ? (
                <form onSubmit={handleImportCsv} className="space-y-4 rounded-2xl border border-(--accent-border) bg-(--surface) p-5">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                        <div>
                            <h2 className="text-base font-bold text-(--fg)">
                                Migrador Universal: Mercado Libre · Shopify · CSV Simple
                            </h2>
                            <p className="mt-0.5 text-xs text-(--fg-muted)">
                                Detecta automáticamente el formato, limpia HTML, agrupa variantes de Shopify y calcula tu nuevo precio directo sin el 16% de comisión.
                            </p>
                        </div>
                        <label className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-xl border border-(--border) bg-(--bg) px-3 text-xs font-bold hover:border-(--accent)">
                            <IconUpload size={15} /> Cargar archivo .CSV
                            <input type="file" accept=".csv,text/csv" onChange={handleCsvFileUpload} className="hidden" />
                        </label>
                    </div>

                    <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                        {[
                            {
                                pct: -8,
                                title: 'Recomendado (-8% precio)',
                                desc: 'Vendes 8% más barato que en ML y ganas +8% neto extra por venta.',
                            },
                            {
                                pct: 0,
                                title: 'Mantener mismo precio (0%)',
                                desc: 'Conservas tu precio actual y te quedas con el 100% (+16% margen directo).',
                            },
                            {
                                pct: -12,
                                title: 'Precio agresivo (-12%)',
                                desc: 'Máxima conversión para atraer clientes a tu vitrina (+4% neto extra).',
                            },
                        ].map((opt) => (
                            <button
                                key={opt.pct}
                                type="button"
                                onClick={() => {
                                    setPriceAdjustmentPct(opt.pct);
                                    if (previewData) void handlePreviewMigrator(opt.pct);
                                }}
                                className={`rounded-xl border p-3 text-left text-xs transition-colors ${
                                    priceAdjustmentPct === opt.pct
                                        ? 'border-(--accent) bg-(--accent-subtle)'
                                        : 'border-(--border) bg-(--bg)'
                                }`}
                            >
                                <p className="font-bold text-(--fg)">{opt.title}</p>
                                <p className="mt-0.5 text-2xs text-(--fg-muted)">{opt.desc}</p>
                            </button>
                        ))}
                    </div>

                    <textarea
                        rows={5}
                        value={csvText}
                        onChange={(e) => {
                            setCsvText(e.target.value);
                            setPreviewData(null);
                        }}
                        placeholder="Pega aquí las filas de tu exportación CSV de Shopify, Mercado Libre o plantilla Simple…"
                        className="w-full rounded-xl border border-(--border) bg-(--bg) p-3 font-mono text-xs"
                    />

                    {previewData ? (
                        <div className="space-y-3 rounded-xl border border-(--border) bg-(--bg-subtle) p-4 text-xs">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                                <span className="font-bold text-(--fg)">
                                    Formato detectado:{' '}
                                    <span className="rounded-full bg-(--accent-subtle) px-2.5 py-0.5 text-(--accent-ink) uppercase">
                                        {previewData.detectedFormat === 'shopify'
                                            ? 'Shopify (con variantes)'
                                            : previewData.detectedFormat === 'mercadolibre'
                                                ? 'Mercado Libre'
                                                : 'CSV Simple'}
                                    </span>{' '}
                                    · {previewData.totalDetected} producto(s) listos
                                </span>
                                {previewData.requiresProUpgrade ? (
                                    <Link href="/panel/planes" className="font-bold text-(--accent-ink) hover:underline">
                                        Requiere Plan Pro para confirmar importación →
                                    </Link>
                                ) : null}
                            </div>

                            {previewData.previewItems.length > 0 ? (
                                <div className="max-h-56 overflow-y-auto rounded-lg border border-(--border) bg-(--surface)">
                                    <table className="w-full text-left text-2xs">
                                        <thead className="border-b border-(--border) bg-(--bg-subtle) text-(--fg-muted)">
                                            <tr>
                                                <th className="px-3 py-2">Producto</th>
                                                <th className="px-3 py-2">Precio origen</th>
                                                <th className="px-3 py-2">Nuevo precio directo</th>
                                                <th className="px-3 py-2">Ganancia extra vs 16%</th>
                                            </tr>
                                        </thead>
                                        <tbody className="divide-y divide-(--border)">
                                            {previewData.previewItems.map((p, idx) => (
                                                <tr key={`${p.title}-${idx}`}>
                                                    <td className="px-3 py-2 font-semibold text-(--fg)">
                                                        {p.title}
                                                        {p.variants.length > 0 ? (
                                                            <span className="ml-1.5 rounded bg-(--accent-subtle) px-1.5 py-0.5 text-2xs text-(--accent-ink)">
                                                                {p.variants.length} variantes
                                                            </span>
                                                        ) : null}
                                                    </td>
                                                    <td className="px-3 py-2 text-(--fg-muted)">{formatClp(p.originalPriceClp)}</td>
                                                    <td className="px-3 py-2 font-bold text-(--fg)">{formatClp(p.adjustedPriceClp)}</td>
                                                    <td className="px-3 py-2 font-bold text-success">
                                                        +{formatClp(Math.max(0, p.extraNetMarginClp))} / ud.
                                                    </td>
                                                </tr>
                                            ))}
                                        </tbody>
                                    </table>
                                </div>
                            ) : null}

                            {previewData.errors.length > 0 ? (
                                <p className="text-2xs text-warning">
                                    Avisos: {previewData.errors.slice(0, 3).join(' · ')}
                                </p>
                            ) : null}
                        </div>
                    ) : null}

                    <div className="flex flex-wrap justify-end gap-2">
                        <PanelButton type="button" variant="secondary" onClick={() => setCsvModalOpen(false)} className="h-9 px-4 text-xs">
                            Cancelar
                        </PanelButton>
                        <PanelButton
                            type="button"
                            variant="secondary"
                            disabled={previewing || importing}
                            onClick={() => void handlePreviewMigrator()}
                            className="h-9 px-4 text-xs"
                        >
                            <IconSparkles size={14} className="mr-1" />
                            {previewing ? 'Analizando…' : 'Previsualizar conversión'}
                        </PanelButton>
                        <PanelButton
                            type="submit"
                            variant="primary"
                            disabled={importing || Boolean(previewData?.requiresProUpgrade)}
                            className="h-9 px-4 text-xs"
                        >
                            {importing ? 'Importando catálogo…' : 'Confirmar e importar'}
                        </PanelButton>
                    </div>
                </form>
            ) : null}

            {loading ? (
                <div className="rounded-2xl border border-(--border) bg-(--surface) p-8 text-sm text-(--fg-muted)">Cargando inventario…</div>
            ) : items.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-(--border) bg-(--surface) p-12 text-center">
                    <p className="mb-3 text-sm font-semibold">Aún no tienes productos en tu catálogo</p>
                    <Link href="/panel/publicar" className="inline-flex h-10 items-center rounded-xl bg-(--button-primary-bg) px-5 text-xs font-semibold text-(--accent-contrast)">
                        Publicar mi primer producto
                    </Link>
                </div>
            ) : (
                <div className="overflow-x-auto rounded-2xl border border-(--border) bg-(--surface)">
                    <table className="w-full text-left text-xs">
                        <thead className="border-b border-(--border) bg-(--bg-subtle) text-2xs uppercase text-(--fg-muted)">
                            <tr>
                                <th className="px-4 py-3">Producto</th>
                                <th className="px-4 py-3">Precio (CLP)</th>
                                <th className="px-4 py-3">Stock</th>
                                <th className="px-4 py-3">Ventas</th>
                                <th className="px-4 py-3">Estado</th>
                                <th className="px-4 py-3 text-right">Acción</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-(--border)">
                            {items.map((item) => (
                                <tr key={item.id}>
                                    <td className="px-4 py-3">
                                        <div className="flex items-center gap-3">
                                            <div className="h-10 w-10 shrink-0 overflow-hidden rounded-lg bg-(--bg-subtle)">
                                                {item.primaryImageUrl ? (
                                                    <MediaImage src={item.primaryImageUrl} alt="" className="h-full w-full object-cover" />
                                                ) : null}
                                            </div>
                                            <div>
                                                <Link
                                                    href={`/producto/${item.slug}`}
                                                    className="inline-flex items-center gap-1 font-semibold text-(--fg) hover:text-(--accent-ink)"
                                                >
                                                    <span>{item.title}</span>
                                                    <IconExternalLink size={12} />
                                                </Link>
                                                <p className="text-2xs text-(--fg-muted)">
                                                    {item.viewsCount} visitas {item.sku ? `· SKU ${item.sku}` : ''}
                                                </p>
                                            </div>
                                        </div>
                                    </td>
                                    <td className="px-4 py-3">
                                        <input aria-label={`Precio de ${item.title}`}
                                            type="number"
                                            defaultValue={item.priceClp}
                                            onBlur={(e) => {
                                                const next = Number(e.target.value);
                                                if (Number.isFinite(next) && next !== item.priceClp) {
                                                    void handleQuickPatch(item.id, { priceClp: next });
                                                }
                                            }}
                                            className="h-8 w-28 rounded-lg border border-(--border) bg-(--bg) px-2.5 text-xs font-semibold"
                                        />
                                        <span className="ml-2 text-2xs text-(--fg-muted)">({formatClp(item.priceClp)})</span>
                                    </td>
                                    <td className="px-4 py-3">
                                        <input aria-label={`Stock de ${item.title}`}
                                            type="number"
                                            min={0}
                                            defaultValue={item.stock}
                                            onBlur={(e) => {
                                                const next = Number(e.target.value);
                                                if (Number.isFinite(next) && next !== item.stock) {
                                                    void handleQuickPatch(item.id, { stock: next });
                                                }
                                            }}
                                            className="h-8 w-20 rounded-lg border border-(--border) bg-(--bg) px-2.5 text-xs font-semibold"
                                        />
                                    </td>
                                    <td className="px-4 py-3 font-semibold">{item.salesCount}</td>
                                    <td className="px-4 py-3">
                                        <button
                                            type="button"
                                            onClick={() =>
                                                void handleQuickPatch(item.id, {
                                                    status: item.status === 'active' ? 'paused' : 'active',
                                                })
                                            }
                                            className={`rounded-full px-3 py-1 text-2xs font-semibold ${
                                                item.status === 'active'
                                                    ? 'bg-success-subtle text-success'
                                                    : 'bg-(--bg-subtle) text-(--fg-muted)'
                                            }`}
                                        >
                                            {item.status === 'active' ? 'Activo (Pausar)' : 'Pausado (Activar)'}
                                        </button>
                                    </td>
                                    <td className="px-4 py-3 text-right">
                                        <div className="inline-flex items-center gap-1.5">
                                            {item.isBoosted ? (
                                                <span className="rounded-lg bg-(--accent-subtle) px-2 py-1 text-2xs font-bold text-(--accent-ink)">
                                                    Impulsado
                                                </span>
                                            ) : item.status === 'active' ? (
                                                <button
                                                    type="button"
                                                    onClick={() => void handleBoostProduct(item.id)}
                                                    className="inline-flex items-center gap-1 rounded-lg border border-(--accent-border) bg-(--accent-soft) px-2.5 py-1 text-2xs font-bold text-(--accent-ink) hover:bg-(--accent) hover:text-white"
                                                    title="Destacar por 7 días en búsquedas"
                                                >
                                                    <IconRocket size={12} /> Impulsar 7d
                                                </button>
                                            ) : null}
                                            <Link
                                                href={`/panel/publicar?edit=${encodeURIComponent(item.id)}`}
                                                className="inline-flex items-center gap-1 rounded-lg border border-(--border) bg-(--bg) px-2.5 py-1 text-2xs font-semibold text-(--fg) hover:border-(--accent) hover:text-(--accent-ink)"
                                            >
                                                <IconEdit size={13} /> Editar ficha
                                            </Link>
                                        </div>
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            )}
        </div>
    );
}
