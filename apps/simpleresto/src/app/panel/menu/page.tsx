'use client';

import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import Link from 'next/link';
import {
    IconArchive,
    IconClockDollar,
    IconNumber123,
    IconEye,
    IconEyeOff,
    IconExternalLink,
    IconPencil,
    IconPhoto,
    IconPlus,
    IconSearch,
    IconToolsKitchen2,
    IconLanguage,
    IconSparkles,
    IconTrash,
} from '@tabler/icons-react';
import { formatMoney, type CurrencyCode, resolveAppMediaUrl } from '@simple/utils';
import {
    FormError,
    PanelButton,
    PanelEmptyState,
    PanelNotice,
    PanelPageFrame,
    PanelSwitch,
    SkeletonList,
    usePanelConfirm,
    useToast,
} from '@simple/ui/panel';
import { PortionsModal } from '@/components/menu/portions-modal';
import { PriceRulesModal } from '@/components/menu/price-rules-modal';
import { scheduleLabel } from '@/components/ui/schedule-fields';
import { CategoryModal } from '@/components/menu/category-modal';
import { ImportMenuModal } from '@/components/menu/import-menu-modal';
import { TranslateMenuModal } from '@/components/menu/translate-menu-modal';
import { ProductFormModal } from '@/components/product-form-modal';
import { useResto } from '@/components/resto-context';
import { RestoPageHeader } from '@/components/ui/resto-page-header';
import { RowMenu } from '@/components/ui/row-menu';
import {
    createIdempotencyKey,
    restoCatalogApi,
    type RestoApiError,
    type RestoCatalog,
    type RestoCategory,
    type RestoProduct,
} from '@/lib/resto-api';
import { aiApi } from '@/lib/ai-api';
import { useIdempotentKey } from '@/lib/use-idempotent-key';

type LoadState = { status: 'loading' } | { status: 'error'; error: RestoApiError } | { status: 'ready'; catalog: RestoCatalog };

type Section = { category: RestoCategory | null; products: RestoProduct[] };
type Filter = 'all' | 'sellable' | 'soldout' | 'draft';

const FILTERS: Record<Filter, (product: RestoProduct) => boolean> = {
    all: () => true,
    sellable: (product) => product.sellable,
    soldout: (product) => product.status === 'published' && !product.available,
    draft: (product) => product.status === 'draft',
};

function normalize(value: string): string {
    return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
}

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
    const [editingCategory, setEditingCategory] = useState<RestoCategory | null>(null);
    const [assist, setAssist] = useState<'import' | 'translate' | 'prices' | null>(null);
    const [counting, setCounting] = useState<RestoProduct | null>(null);
    const [aiReady, setAiReady] = useState(false);
    const [filter, setFilter] = useState<Filter>('all');
    const [query, setQuery] = useState('');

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

    const aiOn = Boolean(activeLocation?.flags.ai) && canEdit;
    useEffect(() => {
        if (!locationId || !aiOn) return setAiReady(false);
        let cancelled = false;
        void aiApi.usage(locationId).then((result) => { if (!cancelled) setAiReady(result.ok && result.data.available); });
        return () => { cancelled = true; };
    }, [aiOn, locationId]);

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

    const visibleSections = useMemo<Section[]>(() => {
        const term = normalize(query.trim());
        const keep = (product: RestoProduct) => FILTERS[filter](product)
            && (!term || normalize(`${product.name} ${product.description ?? ''}`).includes(term));
        const filtering = filter !== 'all' || term.length > 0;
        return sections
            .map((section) => ({ ...section, products: section.products.filter(keep) }))
            .filter((section) => !filtering || section.products.length > 0);
    }, [sections, filter, query]);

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
                <RestoPageHeader title="Carta" />
                <div className="mt-8" role="status" aria-live="polite">
                    <span className="sr-only">Cargando tu carta…</span>
                    <SkeletonList />
                </div>
            </PanelPageFrame>
        );
    }

    if (state.status === 'error') {
        return (
            <PanelPageFrame>
                <RestoPageHeader title="Carta" />
                <PanelNotice tone="error" className="mt-8">{state.error.message}</PanelNotice>
                {state.error.code !== 'feature_disabled' ? (
                    <PanelButton className="mt-4" variant="secondary" onClick={() => { setState({ status: 'loading' }); void load(); }}>Reintentar</PanelButton>
                ) : null}
            </PanelPageFrame>
        );
    }

    const { catalog } = state;
    const currency = catalog.currency as CurrencyCode;
    const isEmpty = catalog.products.length === 0;
    const counts = {
        all: catalog.products.length,
        sellable: catalog.products.filter(FILTERS.sellable).length,
        soldout: catalog.products.filter(FILTERS.soldout).length,
        draft: catalog.products.filter(FILTERS.draft).length,
    };
    const publicMenuOn = Boolean(activeLocation.flags.public_menu && activeLocation.settings.publicMenu);

    const categoryForm = canEdit ? (
        <form onSubmit={handleCreateCategory} noValidate className="grid gap-2">
            <label htmlFor="new-category" className="sr-only">Nueva categoría</label>
            <div className="flex gap-2">
                <input
                    id="new-category"
                    className="form-input h-10 min-w-0 flex-1 text-sm"
                    value={newCategory}
                    onChange={(event) => setNewCategory(event.target.value)}
                    maxLength={80}
                    placeholder="Nueva categoría"
                    aria-invalid={Boolean(categoryError)}
                />
                <PanelButton type="submit" variant="secondary" loading={creatingCategory} className="h-10 w-10 shrink-0 p-0!" ariaLabel="Crear categoría">
                    <IconPlus size={18} />
                </PanelButton>
            </div>
            {categoryError ? <FormError>{categoryError}</FormError> : null}
        </form>
    ) : null;

    return (
        <PanelPageFrame>
            <RestoPageHeader
                title="Carta"
                actions={(
                    <>
                        {publicMenuOn ? (
                            <Link href={`/${activeLocation.slug}`} target="_blank" rel="noopener noreferrer" className="rp-ghost-link">
                                <IconExternalLink size={16} stroke={1.8} /> Ver menú público
                            </Link>
                        ) : null}
                        {canEdit && !isEmpty ? <RowMenu label="Más opciones de la carta" items={[{ label: 'Precios por horario', icon: <IconClockDollar size={16} stroke={1.8} />, onSelect: () => setAssist('prices') }, ...(aiReady ? [{ label: 'Agregar desde una foto', icon: <IconSparkles size={16} stroke={1.8} />, onSelect: () => setAssist('import') }] : []), ...(aiReady && activeLocation.settings.menuLanguages.length ? [{ label: 'Traducir lo que falta', icon: <IconLanguage size={16} stroke={1.8} />, onSelect: () => setAssist('translate') }] : [])]} /> : null}
                        {canEdit && !isEmpty ? (
                            <PanelButton variant="primary" className="h-11 px-4" onClick={() => setEditor({ product: null, categoryId: null })}>
                                <IconPlus size={18} /> Nuevo producto
                            </PanelButton>
                        ) : null}
                    </>
                )}
            />

            {!canEdit ? <PanelNotice tone="info" className="mt-6">Solo el dueño o un administrador puede editar la carta.</PanelNotice> : null}

            {isEmpty ? (
                <div className="rp-surface mt-8 overflow-hidden">
                    <div className="rp-empty-hero">
                        <PanelEmptyState
                            illustration={(
                                <span className="rp-empty-icon"><IconToolsKitchen2 size={28} stroke={1.6} /></span>
                            )}
                            title="Tu carta está vacía"
                            description="Agrega tu primer producto con su precio. Puedes sumar foto, categoría y opciones como tamaños o tipos de leche."
                            action={canEdit ? (
                                <div className="flex flex-wrap justify-center gap-2">
                                    {aiReady ? <PanelButton variant="primary" className="h-11 px-5" onClick={() => setAssist('import')}><IconSparkles size={18} /> Crear desde una foto</PanelButton> : null}
                                    <PanelButton variant={aiReady ? 'secondary' : 'primary'} className="h-11 px-5" onClick={() => setEditor({ product: null, categoryId: null })}><IconPlus size={18} /> Agregar producto</PanelButton>
                                </div>
                            ) : undefined}
                        />
                    </div>
                    {canEdit ? (
                        <div className="border-t px-6 py-5 border-border">
                            <p className="mb-2 text-sm font-medium">¿Prefieres partir por las categorías?</p>
                            <div className="max-w-sm">{categoryForm}</div>
                        </div>
                    ) : null}
                </div>
            ) : (
                <>
                    <div className="mt-8 grid gap-8 lg:grid-cols-[220px_minmax(0,1fr)]">
                        <aside className="hidden lg:block">
                            <div className="sticky top-6 grid gap-5">
                                <nav aria-label="Categorías">
                                    <p className="rp-eyebrow mb-2 px-3">Categorías</p>
                                    <ul className="grid gap-0.5">
                                        {sections.map(({ category, products }) => (
                                            <li key={category?.id ?? 'sin-categoria'}>
                                                <a href={`#cat-${category?.id ?? 'sin-categoria'}`} className="rp-rail-link">
                                                    <span className="truncate">{category?.name ?? 'Sin categoría'}</span>
                                                    <span className="tabular-nums text-fg-muted">{products.length}</span>
                                                </a>
                                            </li>
                                        ))}
                                    </ul>
                                </nav>
                                {categoryForm}
                            </div>
                        </aside>

                        <div className="min-w-0">
                            <div className="mb-6 flex flex-wrap items-center gap-3">
                            <label className="rp-search flex h-11 min-w-56 flex-1 items-center gap-2 px-3.5">
                                <IconSearch size={18} stroke={1.8} className="text-fg-muted" aria-hidden />
                                <input
                                    type="search"
                                    value={query}
                                    onChange={(event) => setQuery(event.target.value)}
                                    placeholder="Buscar producto"
                                    className="h-full min-w-0 flex-1 bg-transparent text-sm outline-none"
                                    aria-label="Buscar producto"
                                />
                            </label>
                            <div className="overflow-x-auto [scrollbar-width:none]"><div className="ro-segment" role="group" aria-label="Filtrar productos">
                                {([['all', 'Todos'], ['sellable', 'A la venta'], ['soldout', 'Agotados'], ['draft', 'Borradores']] as const).map(([id, label]) => (
                                    <button key={id} type="button" className="whitespace-nowrap" aria-selected={filter === id} aria-pressed={filter === id} onClick={() => setFilter(id)}>{label} <span className="ml-1 tabular-nums text-fg-muted">{counts[id]}</span></button>
                                ))}
                            </div></div>
                            </div>

                            {visibleSections.length === 0 ? (
                                <div className="rp-surface px-6 py-12 text-center">
                                    <p className="font-semibold">Nada por aquí</p>
                                    <p className="mt-1 text-sm text-fg-muted">Ningún producto coincide con la búsqueda o el filtro.</p>
                                </div>
                            ) : (
                                <div className="grid gap-8">
                                    {visibleSections.map(({ category, products }) => (
                                        <section key={category?.id ?? 'sin-categoria'} id={`cat-${category?.id ?? 'sin-categoria'}`} className="scroll-mt-6" aria-label={category?.name ?? 'Sin categoría'}>
                                            <div className="mb-3 flex items-center justify-between gap-3">
                                                <h2 className="flex items-baseline gap-2 text-lg font-semibold tracking-tight">
                                                    {category?.name ?? 'Sin categoría'}
                                                    <span className="text-sm font-normal tabular-nums text-fg-muted">{products.length}</span>
                                                    {category?.schedule ? <span className="font-sans text-sm font-normal text-fg-muted">{scheduleLabel(category.schedule)}</span> : null}
                                                </h2>
                                                {canEdit && category ? (
                                                    <div className="flex items-center gap-1">
                                                        <button type="button" className="rp-text-button" onClick={() => setEditor({ product: null, categoryId: category.id })}>
                                                            <IconPlus size={16} stroke={2} /> Agregar
                                                        </button>
                                                        <RowMenu
                                                            label={`Más acciones para ${category.name}`}
                                                            items={[{ label: 'Editar categoría', icon: <IconPencil size={16} stroke={1.8} />, onSelect: () => setEditingCategory(category) }, { label: 'Eliminar categoría', icon: <IconTrash size={16} stroke={1.8} />, tone: 'danger', onSelect: () => void handleArchiveCategory(category, products.length) }]}
                                                        />
                                                    </div>
                                                ) : null}
                                            </div>
                                            {products.length === 0 ? (
                                                <div className="rp-surface rp-dashed px-5 py-6 text-sm text-fg-muted">
                                                    Sin productos todavía.
                                                </div>
                                            ) : (
                                                <ul className="rp-surface rp-list">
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
                                                                product.status === 'published' ? 'Producto oculto del menú.' : 'Producto publicado.',
                                                            )}
                                                            onCount={() => setCounting(product)}
                                                            onArchive={() => void handleArchiveProduct(product)}
                                                        />
                                                    ))}
                                                </ul>
                                            )}
                                        </section>
                                    ))}
                                </div>
                            )}

                            {canEdit ? <div className="mt-8 lg:hidden">{categoryForm}</div> : null}
                        </div>
                    </div>
                </>
            )}

            {editingCategory ? (
                <CategoryModal
                    key={editingCategory.id}
                    locationId={locationId}
                    category={editingCategory}
                    languages={activeLocation.settings.menuLanguages}
                    stations={catalog.stations}
                    onClose={() => setEditingCategory(null)}
                    onSaved={(saved) => {
                        setState((prev) => (prev.status === 'ready'
                            ? { status: 'ready', catalog: { ...prev.catalog, categories: prev.catalog.categories.map((item) => (item.id === saved.id ? saved : item)) } }
                            : prev));
                        setEditingCategory(null);
                        toast('Categoría actualizada.', 'success');
                    }}
                    onConflict={() => {
                        setEditingCategory(null);
                        toast('La categoría cambió en otro dispositivo; actualizamos la carta.', 'warning');
                        void load();
                    }}
                />
            ) : null}
            <ProductFormModal
                languages={activeLocation.settings.menuLanguages}
                assist={aiReady}
                open={editor !== null}
                locationId={locationId}
                currency={catalog.currency}
                categories={catalog.categories}
                products={catalog.products}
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
            {assist === 'prices' ? <PriceRulesModal locationId={locationId} catalog={catalog} onClose={() => { setAssist(null); void load(); }} /> : null}
            {counting ? <PortionsModal key={counting.id} locationId={locationId} product={counting} onClose={() => setCounting(null)} onSaved={(product) => { replaceProduct(product); setCounting(null); }} /> : null}
            {assist === 'import' && locationId ? <ImportMenuModal locationId={locationId} currency={activeLocation.currency} onClose={() => setAssist(null)} onImported={(count) => { setAssist(null); toast(`Agregamos ${count} ${count === 1 ? 'producto' : 'productos'} a tu carta.`, 'success'); void load(); }} /> : null}
            {assist === 'translate' && locationId ? <TranslateMenuModal locationId={locationId} languages={activeLocation.settings.menuLanguages} onClose={() => setAssist(null)} onSaved={() => void load()} /> : null}
        </PanelPageFrame>
    );
}

function initials(name: string): string {
    return name.split(/\s+/).filter(Boolean).slice(0, 2).map((word) => word[0]?.toUpperCase() ?? '').join('');
}

function ProductRow({
    product,
    currency,
    canEdit,
    busy,
    onEdit,
    onToggleAvailable,
    onTogglePublished,
    onCount,
    onArchive,
}: {
    product: RestoProduct;
    currency: CurrencyCode;
    canEdit: boolean;
    busy: boolean;
    onEdit: () => void;
    onToggleAvailable: (available: boolean) => void;
    onTogglePublished: () => void;
    onCount: () => void;
    onArchive: () => void;
}) {
    const isPublished = product.status === 'published';
    const imageUrl = product.imageUrl ? resolveAppMediaUrl(product.imageUrl) ?? product.imageUrl : null;
    const status = !isPublished
        ? { label: 'Borrador', tone: 'muted' }
        : !product.price
            ? { label: 'Sin precio', tone: 'warning' }
            : !product.available
                ? { label: 'Agotado', tone: 'warning' }
                : { label: 'A la venta', tone: 'success' };
    const meta = [
        product.promo ? `${product.promo.name}: ${formatMoney({ amountMinor: product.promo.amountMinor, currency })} ahora` : null,
        product.remaining !== null && product.available ? `Quedan ${product.remaining}` : null,
        product.modifierGroups.length > 0 ? `${product.modifierGroups.length} ${product.modifierGroups.length === 1 ? 'grupo' : 'grupos'} de opciones` : null,
        product.description,
    ].filter(Boolean).join(', ');

    return (
        <li className="rp-row" data-busy={busy}>
            <button type="button" className="flex min-w-0 flex-1 items-center gap-4 text-left" onClick={canEdit ? onEdit : undefined} disabled={!canEdit}>
                {imageUrl ? (
                    <img src={imageUrl} alt="" className="rp-thumb" />
                ) : (
                    <span className="rp-thumb rp-thumb-empty" aria-hidden>{initials(product.name) || <IconPhoto size={18} />}</span>
                )}
                <span className="min-w-0 flex-1">
                    <span className="flex flex-wrap items-center gap-2">
                        <span className="truncate text-base font-medium">{product.name}</span>
                        {status.tone === 'success' ? null : <span className="rp-status" data-tone={status.tone}>{status.label}</span>}
                    </span>
                    {meta ? <span className="mt-0.5 line-clamp-1 block text-sm text-fg-muted">{meta}</span> : null}
                </span>
            </button>
            <div className="flex items-center justify-between gap-4 pl-16 sm:justify-end sm:pl-0">
                <span className="text-base sm:min-w-20 sm:text-right font-semibold tabular-nums">
                    {product.price ? formatMoney({ amountMinor: product.price.amountMinor, currency: product.price.currency as CurrencyCode }) : formatMoney({ amountMinor: 0, currency }).replace(/\d/g, '–')}
                </span>
                {canEdit ? (
                    <div className="flex items-center gap-2">
                        {isPublished ? (
                            <PanelSwitch checked={product.available} onChange={onToggleAvailable} disabled={busy} ariaLabel={`${product.name}: hay stock hoy`} size="sm" />
                        ) : (
                            <PanelButton size="sm" variant="secondary" onClick={onTogglePublished} disabled={busy}>Publicar</PanelButton>
                        )}
                        <RowMenu
                            label={`Más acciones para ${product.name}`}
                            disabled={busy}
                            items={[
                                { label: 'Editar', icon: <IconPencil size={16} stroke={1.8} />, onSelect: onEdit },
                                isPublished
                                    ? { label: 'Ocultar del menú', icon: <IconEyeOff size={16} stroke={1.8} />, onSelect: onTogglePublished }
                                    : { label: 'Publicar', icon: <IconEye size={16} stroke={1.8} />, onSelect: onTogglePublished },
                                ...(isPublished ? [{ label: 'Contar porciones', icon: <IconNumber123 size={16} stroke={1.8} />, onSelect: onCount }] : []),
                                { label: 'Archivar', icon: <IconArchive size={16} stroke={1.8} />, tone: 'danger', onSelect: onArchive },
                            ]}
                        />
                    </div>
                ) : null}
            </div>
        </li>
    );
}
