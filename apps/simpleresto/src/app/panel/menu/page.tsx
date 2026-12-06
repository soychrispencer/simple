'use client';

import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { IconPlus, IconToolsKitchen2 } from '@tabler/icons-react';
import { formatMoney, type CurrencyCode } from '@simple/utils';
import {
    FormError,
    PanelButton,
    PanelCard,
    PanelEmptyState,
    PanelNotice,
    PanelPageFrame,
    PanelPageHeader,
    PanelStatusBadge,
    PanelSwitch,
    SkeletonList,
    usePanelConfirm,
    useToast,
} from '@simple/ui/panel';
import { ProductFormModal } from '@/components/product-form-modal';
import { useResto } from '@/components/resto-context';
import {
    createIdempotencyKey,
    restoCatalogApi,
    type RestoApiError,
    type RestoCatalog,
    type RestoCategory,
    type RestoProduct,
} from '@/lib/resto-api';
import { useIdempotentKey } from '@/lib/use-idempotent-key';

type LoadState = { status: 'loading' } | { status: 'error'; error: RestoApiError } | { status: 'ready'; catalog: RestoCatalog };

type Section = { category: RestoCategory | null; products: RestoProduct[] };

export default function MenuPage() {
    const { activeLocation, can } = useResto();
    const { toast } = useToast();
    const { confirm } = usePanelConfirm();
    const categoryKey = useIdempotentKey('create-category');

    const [state, setState] = useState<LoadState>({ status: 'loading' });
    const [editor, setEditor] = useState<{ product: RestoProduct | null; categoryId: string | null } | null>(null);
    const [pendingId, setPendingId] = useState<string | null>(null);
    const [newCategory, setNewCategory] = useState('');
    const [categoryError, setCategoryError] = useState<string | null>(null);
    const [creatingCategory, setCreatingCategory] = useState(false);

    const locationId = activeLocation?.id ?? null;
    const canEdit = can('catalog:write');

    const load = useCallback(async () => {
        if (!locationId) return;
        const result = await restoCatalogApi.get(locationId);
        setState(result.ok ? { status: 'ready', catalog: result.data } : { status: 'error', error: result.error });
    }, [locationId]);

    useEffect(() => {
        void load();
    }, [load]);

    const sections = useMemo<Section[]>(() => {
        if (state.status !== 'ready') return [];
        const { categories, products } = state.catalog;
        const grouped: Section[] = categories.map((category) => ({
            category,
            products: products.filter((product) => product.categoryId === category.id),
        }));
        const loose = products.filter((product) => !product.categoryId || !categories.some((category) => category.id === product.categoryId));
        if (loose.length > 0) grouped.push({ category: null, products: loose });
        return grouped;
    }, [state]);

    function replaceProduct(product: RestoProduct) {
        setState((prev) => {
            if (prev.status !== 'ready') return prev;
            const exists = prev.catalog.products.some((item) => item.id === product.id);
            const products = product.status === 'archived'
                ? prev.catalog.products.filter((item) => item.id !== product.id)
                : exists
                    ? prev.catalog.products.map((item) => (item.id === product.id ? product : item))
                    : [...prev.catalog.products, product];
            return { status: 'ready', catalog: { ...prev.catalog, products } };
        });
    }

    async function runProductAction(product: RestoProduct, action: () => Promise<{ ok: true; data: RestoProduct } | { ok: false; error: RestoApiError }>, success?: string) {
        if (pendingId) return;
        setPendingId(product.id);
        const result = await action();
        setPendingId(null);
        if (!result.ok) {
            toast(result.error.code === 'version_conflict' ? 'El producto cambió en otro dispositivo; actualizamos la carta.' : result.error.message, 'error');
            void load();
            return;
        }
        replaceProduct(result.data);
        if (success) toast(success, 'success');
    }

    async function handleCreateCategory(event: FormEvent) {
        event.preventDefault();
        if (!locationId || creatingCategory) return;
        const name = newCategory.trim();
        if (!name) {
            setCategoryError('Escribe el nombre de la categoría.');
            return;
        }
        setCreatingCategory(true);
        setCategoryError(null);
        const result = await restoCatalogApi.createCategory(locationId, name, categoryKey.keyFor({ name }));
        setCreatingCategory(false);
        if (!result.ok) {
            setCategoryError(result.error.details?.fieldErrors?.name ?? result.error.message);
            return;
        }
        categoryKey.reset();
        setNewCategory('');
        toast(`Categoría "${result.data.name}" creada.`, 'success');
        setState((prev) => (prev.status === 'ready'
            ? { status: 'ready', catalog: { ...prev.catalog, categories: [...prev.catalog.categories, result.data] } }
            : prev));
    }

    async function handleArchiveCategory(category: RestoCategory, productCount: number) {
        if (!locationId) return;
        if (productCount > 0) {
            toast('Mueve o archiva los productos de esta categoría antes de eliminarla.', 'warning');
            return;
        }
        const accepted = await confirm({ title: `¿Eliminar "${category.name}"?`, message: 'La categoría deja de aparecer en tu carta.', confirmLabel: 'Eliminar', tone: 'danger' });
        if (!accepted) return;
        const result = await restoCatalogApi.archiveCategory(locationId, category.id, category.version, createIdempotencyKey('archive-category'));
        if (!result.ok) {
            toast(result.error.message, 'error');
            void load();
            return;
        }
        setState((prev) => (prev.status === 'ready'
            ? { status: 'ready', catalog: { ...prev.catalog, categories: prev.catalog.categories.filter((item) => item.id !== category.id) } }
            : prev));
    }

    async function handleArchiveProduct(product: RestoProduct) {
        if (!locationId) return;
        const accepted = await confirm({ title: `¿Archivar "${product.name}"?`, message: 'Deja de aparecer en la carta. Las ventas pasadas no cambian.', confirmLabel: 'Archivar', tone: 'danger' });
        if (!accepted) return;
        await runProductAction(product, () => restoCatalogApi.setStatus(locationId, product.id, 'archive', product.version, createIdempotencyKey('archive-product')), 'Producto archivado.');
    }

    if (!activeLocation || !locationId) return null;

    if (state.status === 'loading') {
        return (
            <PanelPageFrame>
                <PanelPageHeader title="Menú" />
                <div className="mt-6" role="status" aria-live="polite">
                    <span className="sr-only">Cargando tu carta…</span>
                    <SkeletonList />
                </div>
            </PanelPageFrame>
        );
    }

    if (state.status === 'error') {
        return (
            <PanelPageFrame>
                <PanelPageHeader title="Menú" />
                <PanelNotice tone="error" className="mt-6">{state.error.message}</PanelNotice>
                {state.error.code !== 'feature_disabled' ? (
                    <PanelButton className="mt-4" variant="secondary" onClick={() => { setState({ status: 'loading' }); void load(); }}>Reintentar</PanelButton>
                ) : null}
            </PanelPageFrame>
        );
    }

    const { catalog } = state;
    const currency = catalog.currency as CurrencyCode;
    const isEmpty = catalog.products.length === 0;
    const sellableCount = catalog.products.filter((product) => product.sellable).length;

    return (
        <PanelPageFrame>
            <PanelPageHeader
                title="Menú"
                description={isEmpty
                    ? `Lo que vendes en ${activeLocation.name}.`
                    : `${catalog.products.length} ${catalog.products.length === 1 ? 'producto' : 'productos'} · ${sellableCount} a la venta en ${activeLocation.name}.`}
                actions={canEdit && !isEmpty ? (
                    <PanelButton variant="primary" className="h-11 px-4" onClick={() => setEditor({ product: null, categoryId: null })}>
                        <IconPlus size={18} /> Nuevo producto
                    </PanelButton>
                ) : null}
            />

            {!canEdit ? <PanelNotice tone="info" className="mt-4">Solo el dueño o un administrador puede editar la carta.</PanelNotice> : null}

            {isEmpty ? (
                <PanelCard className="mt-6">
                    <PanelEmptyState
                        illustration={<IconToolsKitchen2 size={36} stroke={1.5} style={{ color: 'var(--accent-ink)' }} />}
                        title="Tu carta está vacía"
                        description="Agrega tu primer producto con su precio. Después podrás ordenarlos en categorías."
                        action={canEdit ? (
                            <PanelButton variant="primary" className="h-11 px-5" onClick={() => setEditor({ product: null, categoryId: null })}>
                                <IconPlus size={18} /> Agregar producto
                            </PanelButton>
                        ) : undefined}
                    />
                </PanelCard>
            ) : (
                <div className="mt-6 grid gap-6">
                    {sections.map(({ category, products }) => (
                        <section key={category?.id ?? 'sin-categoria'} aria-label={category?.name ?? 'Sin categoría'}>
                            <div className="mb-2 flex items-center justify-between gap-3 px-1">
                                <h2 className="text-sm font-semibold uppercase tracking-wide" style={{ color: 'var(--fg-muted)' }}>
                                    {category?.name ?? 'Sin categoría'} <span className="font-normal">· {products.length}</span>
                                </h2>
                                {canEdit && category ? (
                                    <div className="flex items-center gap-1">
                                        <button type="button" className="rounded-lg px-2 py-1 text-sm font-medium" style={{ color: 'var(--accent-ink)' }} onClick={() => setEditor({ product: null, categoryId: category.id })}>
                                            Agregar
                                        </button>
                                        <button type="button" className="rounded-lg px-2 py-1 text-sm" style={{ color: 'var(--fg-muted)' }} onClick={() => void handleArchiveCategory(category, products.length)}>
                                            Eliminar
                                        </button>
                                    </div>
                                ) : null}
                            </div>
                            <PanelCard size="sm">
                                {products.length === 0 ? (
                                    <p className="py-2 text-sm" style={{ color: 'var(--fg-muted)' }}>Sin productos todavía.</p>
                                ) : (
                                    <ul className="divide-y" style={{ borderColor: 'var(--border)' }}>
                                        {products.map((product) => (
                                            <ProductRow
                                                key={product.id}
                                                product={product}
                                                currency={currency}
                                                canEdit={canEdit}
                                                busy={pendingId === product.id}
                                                onEdit={() => setEditor({ product, categoryId: product.categoryId })}
                                                onToggleAvailable={(available) => void runProductAction(product, () => restoCatalogApi.setAvailability(locationId, product.id, available, createIdempotencyKey('set-availability')))}
                                                onTogglePublished={() => void runProductAction(
                                                    product,
                                                    () => restoCatalogApi.setStatus(locationId, product.id, product.status === 'published' ? 'unpublish' : 'publish', product.version, createIdempotencyKey('product-status')),
                                                )}
                                                onArchive={() => void handleArchiveProduct(product)}
                                            />
                                        ))}
                                    </ul>
                                )}
                            </PanelCard>
                        </section>
                    ))}
                </div>
            )}

            {canEdit ? (
                <PanelCard className="mt-6" tone="subtle">
                    <form onSubmit={handleCreateCategory} noValidate className="flex flex-col gap-2 sm:flex-row sm:items-start">
                        <div className="min-w-0 flex-1">
                            <label htmlFor="new-category" className="sr-only">Nueva categoría</label>
                            <input
                                id="new-category"
                                className="form-input"
                                value={newCategory}
                                onChange={(event) => setNewCategory(event.target.value)}
                                maxLength={80}
                                placeholder="Nueva categoría, p. ej. Cafés o Postres"
                                aria-invalid={Boolean(categoryError)}
                            />
                            {categoryError ? <FormError className="mt-1.5">{categoryError}</FormError> : null}
                        </div>
                        <PanelButton type="submit" variant="secondary" loading={creatingCategory} className="h-11 w-full px-4 sm:w-auto">
                            Crear categoría
                        </PanelButton>
                    </form>
                </PanelCard>
            ) : null}

            <ProductFormModal
                open={editor !== null}
                locationId={locationId}
                currency={catalog.currency}
                categories={catalog.categories}
                product={editor?.product ?? null}
                defaultCategoryId={editor?.categoryId ?? null}
                onClose={() => setEditor(null)}
                onSaved={(product) => {
                    replaceProduct(product);
                    setEditor(null);
                    toast(editor?.product ? 'Producto actualizado.' : `${product.name} está en tu carta.`, 'success');
                }}
                onConflict={() => {
                    setEditor(null);
                    void load();
                }}
            />
        </PanelPageFrame>
    );
}

function ProductRow({
    product,
    currency,
    canEdit,
    busy,
    onEdit,
    onToggleAvailable,
    onTogglePublished,
    onArchive,
}: {
    product: RestoProduct;
    currency: CurrencyCode;
    canEdit: boolean;
    busy: boolean;
    onEdit: () => void;
    onToggleAvailable: (available: boolean) => void;
    onTogglePublished: () => void;
    onArchive: () => void;
}) {
    const isPublished = product.status === 'published';
    return (
        <li className="flex flex-col gap-3 py-3 first:pt-1 last:pb-1 sm:flex-row sm:items-center">
            <button type="button" className="min-w-0 flex-1 text-left" onClick={canEdit ? onEdit : undefined} disabled={!canEdit}>
                <div className="flex flex-wrap items-center gap-2">
                    <span className="font-medium">{product.name}</span>
                    {!isPublished ? <PanelStatusBadge label="Borrador" tone="neutral" size="xs" /> : null}
                    {isPublished && !product.available ? <PanelStatusBadge label="Agotado" tone="warning" size="xs" /> : null}
                    {isPublished && !product.price ? <PanelStatusBadge label="Sin precio" tone="warning" size="xs" /> : null}
                </div>
                {product.description ? (
                    <p className="mt-0.5 line-clamp-1 text-sm" style={{ color: 'var(--fg-muted)' }}>{product.description}</p>
                ) : null}
            </button>
            <div className="flex items-center justify-between gap-4 sm:justify-end">
                <span className="text-base font-semibold tabular-nums">
                    {product.price ? formatMoney({ amountMinor: product.price.amountMinor, currency: product.price.currency as CurrencyCode }) : formatMoney({ amountMinor: 0, currency }).replace(/\d/g, '–')}
                </span>
                {canEdit ? (
                    <div className="flex items-center gap-3">
                        {isPublished ? (
                            <label className="flex items-center gap-2 text-sm" style={{ color: 'var(--fg-muted)' }}>
                                <span className="hidden sm:inline">Hay stock</span>
                                <PanelSwitch checked={product.available} onChange={onToggleAvailable} disabled={busy} ariaLabel={`${product.name}: hay stock`} size="sm" />
                            </label>
                        ) : null}
                        <PanelButton size="sm" variant="secondary" onClick={onTogglePublished} disabled={busy}>
                            {isPublished ? 'Ocultar' : 'Publicar'}
                        </PanelButton>
                        <button type="button" className="text-sm" style={{ color: 'var(--fg-muted)' }} onClick={onArchive} disabled={busy}>
                            Archivar
                        </button>
                    </div>
                ) : null}
            </div>
        </li>
    );
}
