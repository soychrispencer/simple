'use client';

import { MediaImage } from '@simple/ui/content';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useState } from 'react';
import { IconChevronDown, IconPhotoPlus, IconPlus, IconSparkles, IconTrash } from '@tabler/icons-react';
import type {
    TiendaCategoryView,
    TiendaCollectionView,
    TiendaProductCondition,
    TiendaProductStatus,
} from '@simple/types';
import { PanelButton, PanelNotice } from '@simple/ui/panel';
import { tiendasFetch, uploadTiendaImage } from '@/lib/tiendas-api';

type VariantDraft = {
    id?: string;
    title: string;
    color: string;
    size: string;
    imageUrl: string;
    stock: number;
    priceClp: string;
};

type AttributeDraft = {
    key: string;
    value: string;
};

function PublicarProductoForm() {
    const router = useRouter();
    const searchParams = useSearchParams();
    const editProductId = searchParams.get('edit');

    const [categories, setCategories] = useState<TiendaCategoryView[]>([]);
    const [collections, setCollections] = useState<TiendaCollectionView[]>([]);
    const [loadingEdit, setLoadingEdit] = useState(Boolean(editProductId));

    // Campos esenciales
    const [title, setTitle] = useState('');
    const [categoryId, setCategoryId] = useState('');
    const [collectionId, setCollectionId] = useState('');
    const [priceClp, setPriceClp] = useState('');
    const [stock, setStock] = useState('5');
    const [condition, setCondition] = useState<TiendaProductCondition>('new');
    const [status, setStatus] = useState<TiendaProductStatus>('active');
    const [images, setImages] = useState<string[]>([]);
    const [imageUrlInput, setImageUrlInput] = useState('');
    const [uploading, setUploading] = useState(false);

    // Opcionales expandibles
    const [showAdvanced, setShowAdvanced] = useState(Boolean(editProductId));
    const [compareAtPriceClp, setCompareAtPriceClp] = useState('');
    const [sku, setSku] = useState('');
    const [description, setDescription] = useState('');
    const [variants, setVariants] = useState<VariantDraft[]>([]);
    const [attributes, setAttributes] = useState<AttributeDraft[]>([]);

    const [submitting, setSubmitting] = useState(false);
    const [aiLoading, setAiLoading] = useState(false);
    const [aiNotice, setAiNotice] = useState('');
    const [error, setError] = useState('');

    useEffect(() => {
        void tiendasFetch<{ categories: TiendaCategoryView[] }>('/api/public/tiendas/categories').then((res) => {
            if (res.ok && res.data?.categories.length) {
                setCategories(res.data.categories);
                setCategoryId((prev) => prev || res.data!.categories[0]!.id);
            }
        });
        void tiendasFetch<{ collections: TiendaCollectionView[] }>('/api/tiendas/panel/collections').then((res) => {
            if (res.ok && res.data?.collections) setCollections(res.data.collections);
        });
    }, []);

    useEffect(() => {
        if (!editProductId) return;
        setLoadingEdit(true);
        void tiendasFetch<{
            product: {
                id: string;
                title: string;
                description: string;
                categoryId: string | null;
                collectionId: string | null;
                condition: TiendaProductCondition;
                status: TiendaProductStatus;
                priceClp: number;
                compareAtPriceClp: number | null;
                stock: number;
                sku: string | null;
                images: string[];
                attributes: Record<string, string>;
                variants: Array<{
                    id: string;
                    title: string;
                    options?: Record<string, string>;
                    imageUrl?: string | null;
                    stock: number;
                    priceClp: number | null;
                }>;
            };
        }>(`/api/tiendas/panel/products/${encodeURIComponent(editProductId)}`).then((res) => {
            if (res.ok && res.data?.product) {
                const p = res.data.product;
                setTitle(p.title);
                if (p.categoryId) setCategoryId(p.categoryId);
                setCollectionId(p.collectionId ?? '');
                setCondition(p.condition);
                setStatus(p.status);
                setPriceClp(String(p.priceClp));
                setStock(String(p.stock));
                setCompareAtPriceClp(p.compareAtPriceClp ? String(p.compareAtPriceClp) : '');
                setSku(p.sku ?? '');
                setDescription(p.description ?? '');
                setImages(p.images ?? []);
                setVariants(
                    (p.variants ?? []).map((v) => ({
                        id: v.id,
                        title: v.title,
                        color: v.options?.Color ?? '',
                        size: v.options?.Talla ?? v.options?.Formato ?? v.options?.Edición ?? '',
                        imageUrl: v.imageUrl ?? '',
                        stock: v.stock,
                        priceClp: v.priceClp != null ? String(v.priceClp) : '',
                    })),
                );
                setAttributes(
                    Object.entries(p.attributes ?? {}).map(([key, value]) => ({ key, value })),
                );
                setShowAdvanced(true);
            } else {
                setError(res.error || 'No pudimos cargar el producto para editar.');
            }
            setLoadingEdit(false);
        });
    }, [editProductId]);

    const handleFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
        const files = Array.from(e.target.files ?? []);
        if (!files.length) return;
        setUploading(true);
        setError('');
        for (const file of files.slice(0, 8)) {
            const res = await uploadTiendaImage(file, 'cover');
            if (res.ok && res.data?.url) {
                setImages((prev) => [...prev, res.data!.url]);
            } else {
                setError(res.error || 'No pudimos subir una de las imágenes.');
            }
        }
        setUploading(false);
        e.target.value = '';
    };

    const handleAddImageUrl = () => {
        const clean = imageUrlInput.trim();
        if (!clean) return;
        setImages((prev) => [...prev, clean]);
        setImageUrlInput('');
    };

    const handleAiAssist = async () => {
        if (title.trim().length < 3) {
            setError('Escribe primero al menos el nombre o idea del producto para que la IA complete tu ficha.');
            return;
        }
        setAiLoading(true);
        setError('');
        setAiNotice('');
        const res = await tiendasFetch<{
            draft: {
                suggestedTitle: string;
                suggestedCategoryId: string | null;
                suggestedDescription: string;
                suggestedAttributes: Record<string, string>;
                source: 'gemini' | 'smart_template';
            };
        }>('/api/tiendas/panel/ai-assist', {
            method: 'POST',
            body: JSON.stringify({
                title: title.trim(),
                condition,
            }),
        });
        setAiLoading(false);
        if (!res.ok || !res.data?.draft) {
            setError(res.error || 'No pudimos autocompletar la ficha en este momento.');
            return;
        }
        const d = res.data.draft;
        setTitle(d.suggestedTitle);
        if (d.suggestedCategoryId) setCategoryId(d.suggestedCategoryId);
        setDescription(d.suggestedDescription);
        const attrRows = Object.entries(d.suggestedAttributes ?? {}).map(([key, value]) => ({ key, value }));
        if (attrRows.length > 0) setAttributes(attrRows);
        setShowAdvanced(true);
        setAiNotice('Ficha sugerida lista: revisa rubro, descripción y especificaciones antes de guardar.');
    };

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        setError('');
        const numericPrice = Number(priceClp.replace(/[^\d]/g, ''));
        const numericStock = Number(stock.replace(/[^\d]/g, ''));
        if (!title.trim() || !Number.isFinite(numericPrice) || numericPrice <= 0) {
            setError('Ingresa un título claro y un precio válido en CLP.');
            return;
        }

        setSubmitting(true);
        const cleanVariants = variants
            .map((v) => {
                const options: Record<string, string> = {};
                if (v.color.trim()) options.Color = v.color.trim();
                if (v.size.trim()) options.Talla = v.size.trim();
                const computedTitle =
                    v.title.trim() || [v.color.trim(), v.size.trim()].filter(Boolean).join(' · ');
                return {
                    id: v.id,
                    title: computedTitle,
                    options,
                    imageUrl: v.imageUrl.trim() || null,
                    stock: Math.max(0, Number(v.stock) || 0),
                    priceClp: v.priceClp.trim() ? Number(v.priceClp.replace(/[^\d]/g, '')) : null,
                };
            })
            .filter((v) => v.title);

        const cleanAttributes: Record<string, string> = {};
        for (const attr of attributes) {
            const k = attr.key.trim();
            const val = attr.value.trim();
            if (k && val) cleanAttributes[k] = val;
        }

        const endpoint = editProductId
            ? `/api/tiendas/panel/products/${encodeURIComponent(editProductId)}`
            : '/api/tiendas/panel/products';

        const res = await tiendasFetch<{ product: { slug: string } }>(endpoint, {
            method: editProductId ? 'PUT' : 'POST',
            body: JSON.stringify({
                title: title.trim(),
                categoryId: categoryId || null,
                collectionId: collectionId || null,
                condition,
                status,
                priceClp: numericPrice,
                compareAtPriceClp: compareAtPriceClp.trim() ? Number(compareAtPriceClp.replace(/[^\d]/g, '')) : null,
                stock: Number.isFinite(numericStock) ? numericStock : 1,
                sku: sku.trim() || null,
                description: description.trim(),
                images,
                attributes: cleanAttributes,
                variants: cleanVariants.length ? cleanVariants : [],
            }),
        });
        setSubmitting(false);

        if (!res.ok) {
            setError(res.error || 'No pudimos guardar el producto.');
            return;
        }

        router.push('/panel/productos');
    };

    if (loadingEdit) {
        return (
            <div className="rounded-2xl border border-(--border) bg-(--surface) p-8 text-sm text-(--fg-muted)">
                Cargando ficha del producto…
            </div>
        );
    }

    return (
        <form onSubmit={handleSubmit} className="space-y-6 rounded-2xl border border-(--border) bg-(--surface) p-6">
            <div>
                <h1 className="type-page-title">
                    {editProductId ? 'Editar ficha de producto' : 'Publicar producto en 60 segundos'}
                </h1>
                <p className="mt-1 text-xs text-(--fg-muted)">
                    {editProductId
                        ? 'Actualiza fotos, precio directo, stock, especificaciones o variantes en línea.'
                        : 'Solo pedimos lo esencial. Las variantes, especificaciones y precios oferta son opcionales.'}
                </p>
            </div>

            {error ? <PanelNotice tone="error">{error}</PanelNotice> : null}
            {aiNotice ? <PanelNotice tone="success">{aiNotice}</PanelNotice> : null}

            {/* Fotos */}
            <div>
                <label className="mb-2 block text-xs font-semibold">Fotos del producto</label>
                <div className="flex flex-wrap gap-3">
                    {images.map((url, idx) => (
                        <div key={url + idx} className="relative h-22 w-22 overflow-hidden rounded-xl border border-(--border)">
                            <MediaImage src={url} alt="" className="h-full w-full object-cover" />
                            <button aria-label="Quitar foto"
                                type="button"
                                onClick={() => setImages((prev) => prev.filter((_, i) => i !== idx))}
                                className="absolute top-1 right-1 rounded-full bg-black/70 p-1 text-white"
                            >
                                <IconTrash size={12} />
                            </button>
                        </div>
                    ))}
                    <label className="flex h-22 w-28 cursor-pointer flex-col items-center justify-center gap-1 rounded-xl border border-dashed border-(--accent-border) bg-(--accent-soft) text-xs font-semibold text-(--accent-ink)">
                        <IconPhotoPlus size={22} />
                        <span>{uploading ? 'Subiendo…' : 'Subir fotos'}</span>
                        <input type="file" accept="image/*" multiple onChange={handleFileSelect} className="hidden" />
                    </label>
                </div>
                <div className="mt-2.5 flex gap-2">
                    <input
                        type="url"
                        value={imageUrlInput}
                        onChange={(e) => setImageUrlInput(e.target.value)}
                        placeholder="O pega una URL de imagen (https://...)"
                        className="h-9 flex-1 rounded-xl border border-(--border) bg-(--bg) px-3 text-xs"
                    />
                    <button
                        type="button"
                        onClick={handleAddImageUrl}
                        className="h-9 rounded-xl border border-(--border) px-3 text-xs font-semibold hover:border-(--accent)"
                    >
                        Agregar URL
                    </button>
                </div>
            </div>

            {/* Datos básicos */}
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="sm:col-span-2">
                    <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
                        <label className="block text-xs font-semibold">Título claro del producto *</label>
                        <button
                            type="button"
                            onClick={() => void handleAiAssist()}
                            disabled={aiLoading}
                            className="inline-flex items-center gap-1 rounded-full border border-(--accent-border) bg-(--accent-subtle) px-3 py-1 text-2xs font-bold text-(--accent-ink) transition-colors hover:bg-(--accent) hover:text-white disabled:opacity-50"
                        >
                            <IconSparkles size={13} />
                            {aiLoading ? 'Generando ficha…' : 'Autocompletar ficha con IA'}
                        </button>
                    </div>
                    <input
                        type="text"
                        required
                        value={title}
                        onChange={(e) => setTitle(e.target.value)}
                        placeholder="Ej: Cafetera Italiana Acero Inoxidable 6 Tazas"
                        className="h-10 w-full rounded-xl border border-(--border) bg-(--bg) px-3.5 text-sm"
                    />
                </div>

                <div>
                    <label htmlFor="tiendas-publicar-rubro-categoria" className="mb-1.5 block text-xs font-semibold">Rubro / Categoría</label>
                    <select id="tiendas-publicar-rubro-categoria"
                        value={categoryId}
                        onChange={(e) => setCategoryId(e.target.value)}
                        className="form-select h-10 w-full rounded-xl border border-(--border) bg-(--bg) px-3 text-sm"
                    >
                        {categories.map((cat) => (
                            <option key={cat.id} value={cat.id}>{cat.name}</option>
                        ))}
                    </select>
                </div>

                <div>
                    <label htmlFor="tiendas-publicar-condicion" className="mb-1.5 block text-xs font-semibold">Condición</label>
                    <select id="tiendas-publicar-condicion"
                        value={condition}
                        onChange={(e) => setCondition(e.target.value as TiendaProductCondition)}
                        className="form-select h-10 w-full rounded-xl border border-(--border) bg-(--bg) px-3 text-sm"
                    >
                        <option value="new">Nuevo</option>
                        <option value="used">Usado</option>
                        <option value="refurbished">Reacondicionado</option>
                    </select>
                </div>

                <div>
                    <label htmlFor="tiendas-publicar-precio-directo-de-venta-clp" className="mb-1.5 block text-xs font-semibold">Precio directo de venta (CLP) *</label>
                    <input id="tiendas-publicar-precio-directo-de-venta-clp"
                        type="number"
                        min={100}
                        required
                        value={priceClp}
                        onChange={(e) => setPriceClp(e.target.value)}
                        placeholder="24990"
                        className="h-10 w-full rounded-xl border border-(--border) bg-(--bg) px-3.5 text-sm"
                    />
                    <p className="mt-1 text-2xs text-(--accent-ink)">Recibes el 100% (0% comisión Simple).</p>
                </div>

                <div>
                    <label htmlFor="tiendas-publicar-stock-disponible" className="mb-1.5 block text-xs font-semibold">Stock disponible *</label>
                    <input id="tiendas-publicar-stock-disponible"
                        type="number"
                        min={0}
                        required
                        value={stock}
                        onChange={(e) => setStock(e.target.value)}
                        className="h-10 w-full rounded-xl border border-(--border) bg-(--bg) px-3.5 text-sm"
                    />
                </div>
            </div>

            {/* Opciones avanzadas */}
            <div className="rounded-xl border border-(--border) bg-(--bg-subtle)/50 p-4">
                <button
                    type="button"
                    onClick={() => setShowAdvanced((v) => !v)}
                    className="flex w-full items-center justify-between text-xs font-semibold"
                >
                    <span>Más opciones (descripción, precio referencia, especificaciones técnicas, variantes)</span>
                    <IconChevronDown size={16} className={`transition-transform ${showAdvanced ? 'rotate-180' : ''}`} />
                </button>

                {showAdvanced ? (
                    <div className="mt-4 space-y-4">
                        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                            <div>
                                <label htmlFor="tiendas-publicar-precio-referencia-tachado-opcional" className="mb-1 block text-xs font-medium">Precio referencia tachado (opcional)</label>
                                <input id="tiendas-publicar-precio-referencia-tachado-opcional"
                                    type="number"
                                    min={0}
                                    value={compareAtPriceClp}
                                    onChange={(e) => setCompareAtPriceClp(e.target.value)}
                                    placeholder="Ej: 32990"
                                    className="h-10 w-full rounded-xl border border-(--border) bg-(--surface) px-3.5 text-sm"
                                />
                            </div>
                            <div>
                                <label htmlFor="tiendas-publicar-codigo-interno-sku" className="mb-1 block text-xs font-medium">Código interno / SKU</label>
                                <input id="tiendas-publicar-codigo-interno-sku"
                                    type="text"
                                    value={sku}
                                    onChange={(e) => setSku(e.target.value)}
                                    placeholder="CAF-006"
                                    className="h-10 w-full rounded-xl border border-(--border) bg-(--surface) px-3.5 text-sm"
                                />
                            </div>
                            <div>
                                <label htmlFor="tiendas-publicar-visibilidad" className="mb-1 block text-xs font-medium">Visibilidad</label>
                                <select id="tiendas-publicar-visibilidad"
                                    value={status}
                                    onChange={(e) => setStatus(e.target.value as TiendaProductStatus)}
                                    className="form-select h-10 w-full rounded-xl border border-(--border) bg-(--surface) px-3 text-sm"
                                >
                                    <option value="active">Publicado</option>
                                    <option value="paused">Pausado</option>
                                    <option value="draft">Borrador</option>
                                </select>
                            </div>
                            {collections.length > 0 ? (
                                <div className="sm:col-span-3">
                                    <label htmlFor="tiendas-publicar-coleccion-de-tu-vitrina-opcional" className="mb-1 block text-xs font-medium">Colección de tu vitrina (opcional)</label>
                                    <select id="tiendas-publicar-coleccion-de-tu-vitrina-opcional"
                                        value={collectionId}
                                        onChange={(e) => setCollectionId(e.target.value)}
                                        className="form-select h-10 w-full rounded-xl border border-(--border) bg-(--surface) px-3 text-sm"
                                    >
                                        <option value="">Sin colección específica</option>
                                        {collections.map((col) => (
                                            <option key={col.id} value={col.id}>
                                                {col.name}
                                            </option>
                                        ))}
                                    </select>
                                </div>
                            ) : null}
                        </div>

                        <div>
                            <label htmlFor="tiendas-publicar-descripcion-del-producto" className="mb-1 block text-xs font-medium">Descripción del producto</label>
                            <textarea id="tiendas-publicar-descripcion-del-producto"
                                rows={4}
                                value={description}
                                onChange={(e) => setDescription(e.target.value)}
                                placeholder="Materiales, medidas, qué incluye la caja, garantía…"
                                className="w-full rounded-xl border border-(--border) bg-(--surface) p-3 text-sm"
                            />
                        </div>

                        {/* Ficha técnica (atributos) */}
                        <div>
                            <div className="mb-2 flex items-center justify-between">
                                <span className="text-xs font-semibold">Especificaciones técnicas (ej. Marca, Material, Garantía)</span>
                                <button
                                    type="button"
                                    onClick={() => setAttributes((prev) => [...prev, { key: '', value: '' }])}
                                    className="inline-flex items-center gap-1 rounded-lg border border-(--border) bg-(--surface) px-2.5 py-1 text-xs font-semibold hover:border-(--accent)"
                                >
                                    <IconPlus size={13} /> Agregar dato
                                </button>
                            </div>
                            {attributes.map((attr, idx) => (
                                <div key={idx} className="mb-2 grid grid-cols-12 gap-2">
                                    <input
                                        type="text"
                                        value={attr.key}
                                        onChange={(e) =>
                                            setAttributes((prev) => prev.map((it, i) => (i === idx ? { ...it, key: e.target.value } : it)))
                                        }
                                        placeholder="Atributo (ej: Garantía)"
                                        className="col-span-5 h-9 rounded-lg border border-(--border) bg-(--surface) px-2.5 text-xs"
                                    />
                                    <input
                                        type="text"
                                        value={attr.value}
                                        onChange={(e) =>
                                            setAttributes((prev) => prev.map((it, i) => (i === idx ? { ...it, value: e.target.value } : it)))
                                        }
                                        placeholder="Valor (ej: 12 meses oficial)"
                                        className="col-span-6 h-9 rounded-lg border border-(--border) bg-(--surface) px-2.5 text-xs"
                                    />
                                    <button aria-label="Quitar característica"
                                        type="button"
                                        onClick={() => setAttributes((prev) => prev.filter((_, i) => i !== idx))}
                                        className="col-span-1 flex items-center justify-center text-(--fg-muted) hover:text-error"
                                    >
                                        <IconTrash size={15} />
                                    </button>
                                </div>
                            ))}
                        </div>

                        {/* Variantes visuales Color x Talla + Foto */}
                        <div>
                            <div className="mb-2 flex items-center justify-between">
                                <span className="text-xs font-semibold">
                                    Variantes visuales Color × Talla + Foto (Plan Pro / Negocios)
                                </span>
                                <button
                                    type="button"
                                    onClick={() =>
                                        setVariants((prev) => [
                                            ...prev,
                                            { title: '', color: '', size: '', imageUrl: '', stock: 3, priceClp: '' },
                                        ])
                                    }
                                    className="inline-flex items-center gap-1 rounded-lg border border-(--border) bg-(--surface) px-2.5 py-1 text-xs font-semibold hover:border-(--accent)"
                                >
                                    <IconPlus size={13} /> Agregar variante
                                </button>
                            </div>
                            {variants.map((v, idx) => (
                                <div key={idx} className="mb-2.5 space-y-2 rounded-xl border border-(--border) bg-(--surface) p-2.5">
                                    <div className="grid grid-cols-12 gap-2">
                                        <input
                                            type="text"
                                            value={v.color}
                                            onChange={(e) =>
                                                setVariants((prev) =>
                                                    prev.map((it, i) => (i === idx ? { ...it, color: e.target.value } : it)),
                                                )
                                            }
                                            placeholder="Color (ej: Negro)"
                                            className="col-span-3 h-9 rounded-lg border border-(--border) bg-(--bg) px-2.5 text-xs"
                                        />
                                        <input
                                            type="text"
                                            value={v.size}
                                            onChange={(e) =>
                                                setVariants((prev) =>
                                                    prev.map((it, i) => (i === idx ? { ...it, size: e.target.value } : it)),
                                                )
                                            }
                                            placeholder="Talla / Formato (ej: M)"
                                            className="col-span-3 h-9 rounded-lg border border-(--border) bg-(--bg) px-2.5 text-xs"
                                        />
                                        <input
                                            type="number"
                                            min={0}
                                            value={v.stock}
                                            onChange={(e) =>
                                                setVariants((prev) =>
                                                    prev.map((it, i) => (i === idx ? { ...it, stock: Number(e.target.value) } : it)),
                                                )
                                            }
                                            placeholder="Stock"
                                            className="col-span-2 h-9 rounded-lg border border-(--border) bg-(--bg) px-2 text-xs"
                                        />
                                        <input
                                            type="number"
                                            min={0}
                                            value={v.priceClp}
                                            onChange={(e) =>
                                                setVariants((prev) =>
                                                    prev.map((it, i) => (i === idx ? { ...it, priceClp: e.target.value } : it)),
                                                )
                                            }
                                            placeholder="Precio opc."
                                            className="col-span-3 h-9 rounded-lg border border-(--border) bg-(--bg) px-2 text-xs"
                                        />
                                        <button aria-label="Quitar variante"
                                            type="button"
                                            onClick={() => setVariants((prev) => prev.filter((_, i) => i !== idx))}
                                            className="col-span-1 flex items-center justify-center text-(--fg-muted) hover:text-error"
                                        >
                                            <IconTrash size={15} />
                                        </button>
                                    </div>
                                    <div className="grid grid-cols-12 gap-2">
                                        <input
                                            type="text"
                                            value={v.title}
                                            onChange={(e) =>
                                                setVariants((prev) =>
                                                    prev.map((it, i) => (i === idx ? { ...it, title: e.target.value } : it)),
                                                )
                                            }
                                            placeholder="Etiqueta opcional (se autogenera si usas Color/Talla)"
                                            className="col-span-6 h-8 rounded-lg border border-(--border) bg-(--bg) px-2.5 text-2xs"
                                        />
                                        <select aria-label="Foto de la variante"
                                            value={v.imageUrl}
                                            onChange={(e) =>
                                                setVariants((prev) =>
                                                    prev.map((it, i) => (i === idx ? { ...it, imageUrl: e.target.value } : it)),
                                                )
                                            }
                                            className="form-select col-span-6 h-8 rounded-lg border border-(--border) bg-(--bg) px-2 text-2xs"
                                        >
                                            <option value="">Sin foto específica (usa galería principal)</option>
                                            {images.map((img, imgIdx) => (
                                                <option key={img + imgIdx} value={img}>
                                                    Asociar Foto #{imgIdx + 1} al elegir esta variante
                                                </option>
                                            ))}
                                        </select>
                                    </div>
                                </div>
                            ))}
                        </div>
                    </div>
                ) : null}
            </div>

            <div className="flex justify-end gap-3 pt-2">
                {editProductId ? (
                    <PanelButton
                        type="button"
                        variant="secondary"
                        onClick={() => router.push('/panel/productos')}
                        className="h-11 px-5 text-sm"
                    >
                        Cancelar
                    </PanelButton>
                ) : null}
                <PanelButton type="submit" variant="primary" disabled={submitting} className="h-11 px-6 text-sm">
                    {submitting
                        ? 'Guardando…'
                        : editProductId
                            ? 'Guardar cambios'
                            : 'Publicar ahora'}
                </PanelButton>
            </div>
        </form>
    );
}

export default function PublicarProductoPage() {
    return (
        <Suspense fallback={<div className="rounded-2xl border border-(--border) bg-(--surface) p-8 text-sm text-(--fg-muted)">Cargando…</div>}>
            <PublicarProductoForm />
        </Suspense>
    );
}
