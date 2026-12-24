'use client';

import Link from 'next/link';
import { useState } from 'react';
import { IconUpload } from '@tabler/icons-react';
import { PanelField, PanelNotice } from '@simple/ui/panel';
import { formatClp } from '@/lib/format';
import { tiendasFetch } from '@/lib/tiendas-api';

type ImportPreviewItem = {
    sourceFormat: 'shopify' | 'mercadolibre' | 'simple';
    title: string;
    originalPriceClp: number;
    adjustedPriceClp: number;
    compareAtPriceClp: number | null;
    extraNetMarginClp: number;
    stock: number;
    variants: Array<{ title: string; stock: number }>;
};

type ImportPreviewState = {
    detectedFormat: 'shopify' | 'mercadolibre' | 'simple';
    totalDetected: number;
    previewItems: ImportPreviewItem[];
    errors: string[];
    requiresProUpgrade?: boolean;
};

const ADJUSTMENTS = [
    { pct: 0, title: 'Mismo precio' },
    { pct: -8, title: '8% menos' },
    { pct: -12, title: '12% menos' },
];

const FORMATS = { shopify: 'Shopify', mercadolibre: 'Mercado Libre', simple: 'planilla propia' };

/** Trae productos desde una planilla de Mercado Libre, Shopify o propia. */
export function CatalogImport({ onClose, onImported }: { onClose: () => void; onImported: (count: number) => void }) {
    const [csvText, setCsvText] = useState('');
    const [priceAdjustmentPct, setPriceAdjustmentPct] = useState(0);
    const [previewData, setPreviewData] = useState<ImportPreviewState | null>(null);
    const [previewing, setPreviewing] = useState(false);
    const [importing, setImporting] = useState(false);
    const [error, setError] = useState('');

    const handleFile = (e: React.ChangeEvent<HTMLInputElement>) => {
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

    const handlePreview = async (pctOverride?: number) => {
        setPreviewing(true);
        setError('');
        const pct = pctOverride ?? priceAdjustmentPct;
        const res = await tiendasFetch<ImportPreviewState>('/api/tiendas/panel/products/import-csv', {
            method: 'POST',
            body: JSON.stringify({ csvText, priceAdjustmentPct: pct, dryRun: true }),
        });
        setPreviewing(false);
        if (!res.ok || !res.data) {
            setError(res.error || 'No pudimos leer el archivo.');
            return;
        }
        setPreviewData(res.data);
    };

    const handleImport = async () => {
        setImporting(true);
        setError('');
        const res = await tiendasFetch<{ imported: number; detectedFormat?: string; errors: string[] }>('/api/tiendas/panel/products/import-csv', {
            method: 'POST',
            body: JSON.stringify({ csvText, priceAdjustmentPct, dryRun: false }),
        });
        setImporting(false);
        if (!res.ok) {
            setError(res.error || 'No pudimos traer los productos.');
            return;
        }
        onImported(res.data?.imported ?? 0);
    };

    return (
        <section className="simple-card grid grid-cols-[minmax(0,1fr)] gap-4 p-5" aria-labelledby="importar">
            <div>
                <h2 id="importar" className="text-xl font-semibold tracking-tight">Trae tus productos</h2>
                <p className="mt-1 text-(--fg-muted)">Descarga la planilla CSV desde Mercado Libre o Shopify y súbela aquí.</p>
            </div>
            {error ? <PanelNotice tone="error">{error}</PanelNotice> : null}

            <label className="simple-chip simple-chip--soft cursor-pointer justify-self-start">
                <IconUpload size={18} aria-hidden /> Elegir archivo
                <input type="file" accept=".csv,text/csv" onChange={handleFile} className="sr-only" />
            </label>
            <PanelField label="O pega el contenido">
                <textarea rows={4} value={csvText} onChange={(event) => { setCsvText(event.target.value); setPreviewData(null); }} placeholder="titulo,precio,cantidad disponible,condicion,descripcion" className="form-textarea" />
            </PanelField>

            <div className="grid gap-2">
                <p className="text-sm text-(--fg-muted)">Precio en tu tienda</p>
                <div className="flex flex-wrap gap-2" role="group" aria-label="Precio en tu tienda">
                    {ADJUSTMENTS.map(({ pct, title }) => (
                        <button key={pct} type="button" className="simple-chip simple-chip--soft" aria-pressed={priceAdjustmentPct === pct} onClick={() => { setPriceAdjustmentPct(pct); if (previewData) void handlePreview(pct); }}>{title}</button>
                    ))}
                </div>
            </div>

            {previewData ? (
                <div className="grid gap-2 rounded-[1.25rem] bg-(--bg-subtle) p-4">
                    <p className="font-semibold">{previewData.totalDetected === 1 ? '1 producto' : `${previewData.totalDetected} productos`} de {FORMATS[previewData.detectedFormat]}</p>
                    <ul className="max-h-64 overflow-y-auto">
                        {previewData.previewItems.map((item, index) => (
                            <li key={`${item.title}-${index}`} className="simple-row">
                                <span className="min-w-0 flex-1">
                                    <span className="simple-row__title">{item.title}</span>
                                    <span className="simple-row__detail">{[`Stock ${item.stock}`, item.variants.length > 0 ? `${item.variants.length} opciones` : null].filter(Boolean).join(', ')}</span>
                                </span>
                                <span className="shrink-0 text-right">
                                    <span className="block font-semibold">{formatClp(item.adjustedPriceClp)}</span>
                                    {item.adjustedPriceClp !== item.originalPriceClp ? <s className="text-sm text-(--fg-muted)">{formatClp(item.originalPriceClp)}</s> : null}
                                </span>
                            </li>
                        ))}
                    </ul>
                    {previewData.errors.length > 0 ? <p className="text-sm text-(--fg-muted)">{previewData.errors.slice(0, 3).join('. ')}</p> : null}
                    {previewData.requiresProUpgrade ? <Link href="/panel/planes" className="simple-chip simple-chip--ink justify-self-start">Necesitas el plan Pro</Link> : null}
                </div>
            ) : null}

            <div className="flex flex-wrap gap-2">
                {previewData ? (
                    <button type="button" className="simple-chip simple-chip--ink" disabled={importing || previewData.requiresProUpgrade || previewData.totalDetected === 0} onClick={() => void handleImport()}>{importing ? 'Agregando…' : 'Agregar a mi catálogo'}</button>
                ) : (
                    <button type="button" className="simple-chip simple-chip--ink" disabled={previewing || !csvText.trim()} onClick={() => void handlePreview()}>{previewing ? 'Revisando…' : 'Revisar'}</button>
                )}
                <button type="button" className="simple-link px-4" onClick={onClose}>Cerrar</button>
            </div>
        </section>
    );
}
