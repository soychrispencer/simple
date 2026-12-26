'use client';

import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useState } from 'react';
import { IconChevronDown, IconPhotoPlus, IconPlus, IconSparkles, IconTrash, IconX } from '@tabler/icons-react';
import type {
    TiendaCategoryView,
    TiendaCollectionView,
    TiendaProductCondition,
    TiendaProductStatus,
} from '@simple/types';
import { MediaImage } from '@simple/ui/content';
import { SimpleAction } from '@simple/ui/layout';
import { PanelField, PanelNotice, PanelPageHeader, PanelPageLoading } from '@simple/ui/panel';
import { conditionLabel, formatClp } from '@/lib/format';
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

const CONDITIONS: TiendaProductCondition[] = ['new', 'used', 'refurbished'];

function PublicarProductoForm() {
    const router = useRouter();
    const searchParams = useSearchParams();
    const editProductId = searchParams.get('edit');

    const [categories, setCategories] = useState<TiendaCategoryView[]>([]);
    const [collections, setCollections] = useState<TiendaCollectionView[]>([]);
    const [loadingEdit, setLoadingEdit] = useState(Boolean(editProductId));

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
            setError('Escribe primero el nombre del producto.');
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
            setError(res.error || 'No pudimos completar la ficha ahora.');
            return;
        }
        const d = res.data.draft;
        setTitle(d.suggestedTitle);
        if (d.suggestedCategoryId) setCategoryId(d.suggestedCategoryId);
        setDescription(d.suggestedDescription);
        const attrRows = Object.entries(d.suggestedAttributes ?? {}).map(([key, value]) => ({ key, value }));
        if (attrRows.length > 0) setAttributes(attrRows);
        setShowAdvanced(true);
        setAiNotice('Completamos la ficha. Revisa que todo esté bien antes de publicar.');
    };

    const patchVariant = (index: number, patch: Partial<VariantDraft>) => setVariants((prev) => prev.map((item, i) => (i === index ? { ...item, ...patch } : item)));
    const patchAttribute = (index: number, patch: Partial<AttributeDraft>) => setAttributes((prev) => prev.map((item, i) => (i === index ? { ...item, ...patch } : item)));

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        setError('');
        const numericPrice = Number(priceClp.replace(/[^\d]/g, ''));
        const numericStock = Number(stock.replace(/[^\d]/g, ''));
        if (!title.trim() || !Number.isFinite(numericPrice) || numericPrice <= 0) {
            setError('Falta el nombre o el precio.');
            return;
        }

        setSubmitting(true);
        const cleanVariants = variants
            .map((v) => {
                const options: Record<string, string> = {};
                if (v.color.trim()) options.Color = v.color.trim();
                if (v.size.trim()) options.Talla = v.size.trim();
                const computedTitle =
                    v.title.trim() || [v.color.trim(), v.size.trim()].filter(Boolean).join(', ');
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

    if (loadingEdit) return <PanelPageLoading />;

    const price = Number(priceClp.replace(/[^\d]/g, ''));

    return (
        <form onSubmit={handleSubmit} className="mx-auto grid w-full max-w-3xl grid-cols-[minmax(0,1fr)] gap-4">
            <PanelPageHeader title={editProductId ? 'Editar producto' : 'Publicar un producto'} description={editProductId ? undefined : 'Con una foto, el nombre y el precio basta.'} />

            <section className="simple-card grid gap-3 p-5" aria-label="Fotos">
                <div className="grid grid-cols-3 gap-3 sm:grid-cols-5">
                    {images.map((url, index) => (
                        <div key={url + index} className="relative aspect-square overflow-hidden rounded-[1.25rem] bg-(--bg-muted)">
                            <MediaImage src={url} alt={`Foto ${index + 1}`} className="size-full object-cover" />
                            <button type="button" aria-label={`Quitar la foto ${index + 1}`} onClick={() => setImages((prev) => prev.filter((_, i) => i !== index))} className="absolute top-0 right-0 flex size-11 items-center justify-center">
                                <span className="flex size-8 items-center justify-center rounded-full bg-white text-black"><IconX size={16} /></span>
                            </button>
                            {index === 0 && images.length > 1 ? <span className="absolute bottom-2 left-2 rounded-full bg-white px-2.5 py-1 text-xs font-semibold text-black">Portada</span> : null}
                        </div>
                    ))}
                    <label className={`flex cursor-pointer flex-col items-center justify-center gap-2 rounded-[1.25rem] bg-(--bg-subtle) text-center font-semibold focus-within:outline-2 ${images.length === 0 ? 'col-span-full h-44' : 'aspect-square'}`}>
                        <IconPhotoPlus size={26} aria-hidden />
                        <span className="text-sm">{uploading ? 'Subiendo…' : images.length === 0 ? 'Agregar fotos' : 'Más'}</span>
                        <input type="file" accept="image/*" multiple onChange={handleFileSelect} className="sr-only" />
                    </label>
                </div>
            </section>

            <section className="simple-card grid gap-5 p-5" aria-label="Lo esencial">
                <PanelField label="Nombre"><input type="text" required value={title} onChange={(event) => setTitle(event.target.value)} placeholder="Cafetera italiana de 6 tazas" className="form-input" /></PanelField>
                <div className="grid gap-5 sm:grid-cols-2">
                    <PanelField label="Precio en pesos" hint={price > 0 ? `Recibes ${formatClp(price)}, sin comisión de Simple.` : undefined}><input type="number" min={100} required inputMode="numeric" value={priceClp} onChange={(event) => setPriceClp(event.target.value)} placeholder="24990" className="form-input" /></PanelField>
                    <PanelField label="Cuántos tienes"><input type="number" min={0} required inputMode="numeric" value={stock} onChange={(event) => setStock(event.target.value)} className="form-input" /></PanelField>
                    <PanelField label="Categoría">
                        <select value={categoryId} onChange={(event) => setCategoryId(event.target.value)} className="form-select">
                            {categories.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}
                        </select>
                    </PanelField>
                </div>
                <div className="flex flex-wrap gap-2" role="group" aria-label="Estado del producto">
                    {CONDITIONS.map((value) => <button key={value} type="button" className="simple-chip simple-chip--soft" aria-pressed={condition === value} onClick={() => setCondition(value)}>{conditionLabel(value)}</button>)}
                </div>
                <button type="button" onClick={() => void handleAiAssist()} disabled={aiLoading || title.trim().length < 3} className="simple-chip simple-chip--soft justify-self-start">
                    <IconSparkles size={18} aria-hidden /> {aiLoading ? 'Escribiendo…' : 'Completar descripción y detalles'}
                </button>
                {aiNotice ? <PanelNotice tone="success">{aiNotice}</PanelNotice> : null}
            </section>

            <section className="simple-card p-5">
                <button type="button" onClick={() => setShowAdvanced((open) => !open)} aria-expanded={showAdvanced} className="flex min-h-11 w-full items-center justify-between gap-3 text-left">
                    <span>
                        <span className="block text-xl font-semibold tracking-tight">Más detalles</span>
                        <span className="block text-(--fg-muted)">Descripción, rebaja, colores y tallas</span>
                    </span>
                    <IconChevronDown size={22} className={`shrink-0 transition-transform ${showAdvanced ? 'rotate-180' : ''}`} aria-hidden />
                </button>

                {showAdvanced ? (
                    <div className="animate-scale-in mt-5 grid grid-cols-[minmax(0,1fr)] gap-5">
                        <PanelField label="Descripción"><textarea rows={5} value={description} onChange={(event) => setDescription(event.target.value)} placeholder="Materiales, medidas, qué incluye, garantía" className="form-textarea" /></PanelField>
                        <div className="grid gap-5 sm:grid-cols-2">
                            <PanelField label="Precio anterior, si está rebajado"><input type="number" min={0} inputMode="numeric" value={compareAtPriceClp} onChange={(event) => setCompareAtPriceClp(event.target.value)} className="form-input" /></PanelField>
                            <PanelField label="Tu código interno"><input type="text" value={sku} onChange={(event) => setSku(event.target.value)} className="form-input" /></PanelField>
                            <PanelField label="Quién lo ve">
                                <select value={status} onChange={(event) => setStatus(event.target.value as TiendaProductStatus)} className="form-select">
                                    <option value="active">Publicado</option>
                                    <option value="paused">Pausado</option>
                                    <option value="draft">Borrador</option>
                                </select>
                            </PanelField>
                            {collections.length > 0 ? (
                                <PanelField label="Colección">
                                    <select value={collectionId} onChange={(event) => setCollectionId(event.target.value)} className="form-select">
                                        <option value="">Ninguna</option>
                                        {collections.map((collection) => <option key={collection.id} value={collection.id}>{collection.name}</option>)}
                                    </select>
                                </PanelField>
                            ) : null}
                        </div>

                        <Group title="Características" action="Agregar" onAdd={() => setAttributes((prev) => [...prev, { key: '', value: '' }])}>
                            {attributes.map((attribute, index) => (
                                <div key={index} className="grid grid-cols-[1fr_1fr_auto] gap-2">
                                    <input type="text" value={attribute.key} onChange={(event) => patchAttribute(index, { key: event.target.value })} placeholder="Garantía" aria-label="Característica" className="form-input h-11 min-w-0" />
                                    <input type="text" value={attribute.value} onChange={(event) => patchAttribute(index, { value: event.target.value })} placeholder="12 meses" aria-label="Valor" className="form-input h-11 min-w-0" />
                                    <button type="button" aria-label="Quitar característica" onClick={() => setAttributes((prev) => prev.filter((_, i) => i !== index))} className="simple-round simple-round--muted"><IconTrash size={18} /></button>
                                </div>
                            ))}
                        </Group>

                        <Group title="Colores y tallas" detail="Desde el plan Pro." action="Agregar" onAdd={() => setVariants((prev) => [...prev, { title: '', color: '', size: '', imageUrl: '', stock: 3, priceClp: '' }])}>
                            {variants.map((variant, index) => (
                                <div key={variant.id ?? index} className="grid grid-cols-2 gap-3 rounded-[1.25rem] bg-(--bg-subtle) p-4 sm:grid-cols-4">
                                    <PanelField label="Color"><input type="text" value={variant.color} onChange={(event) => patchVariant(index, { color: event.target.value })} className="form-input min-w-0 bg-(--surface)!" /></PanelField>
                                    <PanelField label="Talla o formato"><input type="text" value={variant.size} onChange={(event) => patchVariant(index, { size: event.target.value })} className="form-input min-w-0 bg-(--surface)!" /></PanelField>
                                    <PanelField label="Stock"><input type="number" min={0} inputMode="numeric" value={variant.stock} onChange={(event) => patchVariant(index, { stock: Number(event.target.value) })} className="form-input min-w-0 bg-(--surface)!" /></PanelField>
                                    <PanelField label="Otro precio"><input type="number" min={0} inputMode="numeric" value={variant.priceClp} onChange={(event) => patchVariant(index, { priceClp: event.target.value })} placeholder="El mismo" className="form-input min-w-0 bg-(--surface)!" /></PanelField>
                                    <PanelField label="Nombre propio" className="col-span-2"><input type="text" value={variant.title} onChange={(event) => patchVariant(index, { title: event.target.value })} placeholder={[variant.color, variant.size].filter(Boolean).join(', ') || 'Opcional'} className="form-input min-w-0 bg-(--surface)!" /></PanelField>
                                    <div className="col-span-2 flex items-end gap-2">
                                        <PanelField label="Foto" className="min-w-0 flex-1">
                                            <select value={variant.imageUrl} onChange={(event) => patchVariant(index, { imageUrl: event.target.value })} className="form-select min-w-0 bg-(--surface)!">
                                                <option value="">La portada</option>
                                                {images.map((url, imageIndex) => <option key={url + imageIndex} value={url}>Foto {imageIndex + 1}</option>)}
                                            </select>
                                        </PanelField>
                                        <button type="button" aria-label="Quitar opción" onClick={() => setVariants((prev) => prev.filter((_, i) => i !== index))} className="simple-round"><IconTrash size={18} /></button>
                                    </div>
                                </div>
                            ))}
                        </Group>

                        <div className="flex items-end gap-2">
                            <PanelField label="Agregar una foto desde un enlace" className="min-w-0 flex-1"><input type="url" value={imageUrlInput} onChange={(event) => setImageUrlInput(event.target.value)} placeholder="https://" className="form-input" /></PanelField>
                            <button type="button" onClick={handleAddImageUrl} className="simple-chip simple-chip--soft" disabled={!imageUrlInput.trim()}>Agregar</button>
                        </div>
                    </div>
                ) : null}
            </section>

            {error ? <PanelNotice tone="error">{error}</PanelNotice> : null}
            <SimpleAction type="submit" disabled={submitting || uploading}>{submitting ? 'Guardando…' : editProductId ? 'Guardar cambios' : status === 'active' ? 'Publicar' : 'Guardar'}</SimpleAction>
            {editProductId ? <button type="button" className="simple-link justify-self-center" onClick={() => router.push('/panel/productos')}>Cancelar</button> : null}
        </form>
    );
}

function Group({ title, detail, action, onAdd, children }: { title: string; detail?: string; action: string; onAdd: () => void; children: React.ReactNode }) {
    return (
        <div className="grid grid-cols-[minmax(0,1fr)] gap-3 border-t border-(--border) pt-5">
            <div className="flex items-center justify-between gap-3">
                <div>
                    <h3 className="font-semibold">{title}</h3>
                    {detail ? <p className="text-sm text-(--fg-muted)">{detail}</p> : null}
                </div>
                <button type="button" onClick={onAdd} className="simple-chip simple-chip--soft"><IconPlus size={16} aria-hidden /> {action}</button>
            </div>
            {children}
        </div>
    );
}

export default function PublishProductPage() {
    return (
        <Suspense fallback={<PanelPageLoading />}>
            <PublicarProductoForm />
        </Suspense>
    );
}
