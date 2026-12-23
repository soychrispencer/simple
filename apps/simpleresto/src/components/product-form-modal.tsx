'use client';

import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { CURRENCY_MINOR_DIGITS, formatMoney, parseMoneyInput, resolveAppMediaUrl, type CurrencyCode } from '@simple/utils';
import { BusinessCatalogImageField, FormError, PanelButton, PanelField, PanelNotice, PanelScrollModal, PanelSelect, PanelSwitch } from '@simple/ui/panel';
import {
    ModifierGroupsEditor,
    sameModifiers,
    toDraftGroups,
    toModifiersPayload,
    type DraftGroup,
} from '@/components/modifier-groups-editor';
import {
    createIdempotencyKey,
    restoCatalogApi,
    type RestoApiError,
    type RestoCategory,
    type RestoProduct,
    type RestoTranslations,
    type UpdateProductInput,
} from '@/lib/resto-api';
import { ProductDietFields } from '@/components/menu/product-diet-fields';
import { aiApi } from '@/lib/ai-api';
import { cleanTranslations, ProductTranslations } from '@/components/menu/product-translations';
import { FieldControl } from '@/components/ui/field-control';
import { useIdempotentKey } from '@/lib/use-idempotent-key';

type Props = {
    open: boolean;
    locationId: string;
    currency: string;
    categories: RestoCategory[];
    products: RestoProduct[];
    /** Idiomas que ofrece la carta, además del español. */
    languages: Array<'en' | 'pt'>;
    /** Ofrece escribir y traducir con IA. */
    assist: boolean;
    /** Producto a editar; sin él, el modal crea uno nuevo. */
    product: RestoProduct | null;
    defaultCategoryId?: string | null;
    onClose: () => void;
    onSaved: (product: RestoProduct) => void;
    /** El producto cambió en otro lado: el padre recarga la carta. */
    onConflict: () => void;
};

const NO_CATEGORY = '';

/** Muestra el monto en la unidad que la persona escribe (pesos, no "minor units"). */
function amountToInput(amountMinor: number, currency: string): string {
    const digits = CURRENCY_MINOR_DIGITS[currency as CurrencyCode] ?? 0;
    return digits === 0 ? String(amountMinor) : (amountMinor / 10 ** digits).toFixed(digits);
}

export function ProductFormModal({ open, locationId, currency, categories, products, languages, assist, product, defaultCategoryId, onClose, onSaved, onConflict }: Props) {
    const createKey = useIdempotentKey('create-product');
    const updateKey = useIdempotentKey('update-product');
    const modifiersKey = useIdempotentKey('set-modifiers');

    const [name, setName] = useState('');
    const [description, setDescription] = useState('');
    const [categoryId, setCategoryId] = useState(NO_CATEGORY);
    const [price, setPrice] = useState('');
    const [publish, setPublish] = useState(true);
    const [imageUrl, setImageUrl] = useState<string | null>(null);
    const [allergens, setAllergens] = useState<string[] | null>(null);
    const [diets, setDiets] = useState<string[]>([]);
    const [translations, setTranslations] = useState<RestoTranslations>({});
    const [modifierDrafts, setModifierDrafts] = useState<DraftGroup[]>([]);
    const [draft, setDraft] = useState<{ aiRunId: string; before: string } | null>(null);
    const [writing, setWriting] = useState(false);
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

    useEffect(() => {
        if (!open) return;
        setName(product?.name ?? '');
        setDescription(product?.description ?? '');
        setCategoryId(product ? product.categoryId ?? NO_CATEGORY : defaultCategoryId ?? NO_CATEGORY);
        setPrice(product?.price ? amountToInput(product.price.amountMinor, currency) : '');
        setPublish(true);
        setImageUrl(product?.imageUrl ?? null);
        setDraft(null);
        setAllergens(product?.allergens ?? null);
        setDiets(product?.diets ?? []);
        setTranslations(product?.translations ?? {});
        setModifierDrafts(toDraftGroups(product?.modifierGroups ?? [], currency));
        setError(null);
        setFieldErrors({});
    }, [open, product, defaultCategoryId, currency]);

    const parsedPrice = useMemo(() => {
        try {
            return parseMoneyInput(price, currency as CurrencyCode);
        } catch {
            return null;
        }
    }, [price, currency]);

    function handleFailure(failure: RestoApiError) {
        if (failure.code === 'version_conflict') {
            setError('Este producto cambió en otro dispositivo. Cargamos la versión actual; revisa y vuelve a guardar.');
            onConflict();
            return;
        }
        setError(failure.message);
        setFieldErrors(failure.details?.fieldErrors ?? {});
    }

    async function writeDescription() {
        if (name.trim().length < 2) return setFieldErrors({ name: 'Escribe primero el nombre.' });
        setWriting(true);
        setError(null);
        const result = await aiApi.describe(locationId, { productId: product?.id ?? null, name: name.trim(), description: description.trim() || null, details: modifierDrafts.map((group) => group.name.trim()).filter(Boolean).join(', ').slice(0, 300) || null });
        setWriting(false);
        if (!result.ok) return setError(result.error.message);
        setDraft({ aiRunId: result.data.aiRunId, before: description });
        setDescription(result.data.description);
    }
    function settleDraft(keep: boolean) {
        if (!draft) return;
        void aiApi.decide(locationId, draft.aiRunId, keep ? 'accepted' : 'discarded');
        if (!keep) setDescription(draft.before);
        setDraft(null);
    }

    async function handleSubmit(event: FormEvent) {
        event.preventDefault();
        if (saving) return;
        const nextErrors: Record<string, string> = {};
        if (name.trim().length < 2) nextErrors.name = 'Escribe el nombre del producto.';
        if (!parsedPrice || parsedPrice.amountMinor < 0) nextErrors.amountMinor = 'Escribe un precio válido.';
        const modifiers = toModifiersPayload(modifierDrafts, currency);
        if (!modifiers.ok) nextErrors.modifiers = modifiers.message;
        setFieldErrors(nextErrors);
        if (Object.keys(nextErrors).length > 0 || !parsedPrice || !modifiers.ok) return;

        setSaving(true);
        setError(null);
        const category = categoryId || null;

        if (!product) {
            const body = {
                name: name.trim(),
                description: description.trim() || null,
                categoryId: category,
                amountMinor: parsedPrice.amountMinor,
                imageUrl,
                publish,
                allergens,
                diets,
            };
            const result = await restoCatalogApi.createProduct(locationId, body, createKey.keyFor(body));
            if (!result.ok) {
                setSaving(false);
                return handleFailure(result.error);
            }
            createKey.reset();
            let created = result.data;
            if (modifiers.groups.length > 0) {
                const modifiersBody = { expectedVersion: created.version, groups: modifiers.groups };
                const saved = await restoCatalogApi.setModifiers(locationId, created.id, modifiersBody, modifiersKey.keyFor({ productId: created.id, ...modifiersBody }));
                if (!saved.ok) {
                    setSaving(false);
                    onSaved(created);
                    setError(`Creamos el producto, pero no pudimos guardar sus opciones: ${saved.error.message} Edítalo para agregarlas.`);
                    return;
                }
                modifiersKey.reset();
                created = saved.data;
            }
            setSaving(false);
            onSaved(created);
            return;
        }

        // Edición: datos del producto (con versión) y precio del local son commands distintos.
        let latest = product;
        const changes: Omit<UpdateProductInput, 'expectedVersion'> = {};
        const sameList = (a: string[] | null, b: string[] | null) => JSON.stringify(a && [...a].sort()) === JSON.stringify(b && [...b].sort());
        if (name.trim() !== product.name) changes.name = name.trim();
        if ((description.trim() || null) !== product.description) changes.description = description.trim() || null;
        if (category !== product.categoryId) changes.categoryId = category;
        if (imageUrl !== product.imageUrl) changes.imageUrl = imageUrl;
        if (!sameList(allergens, product.allergens)) changes.allergens = allergens;
        if (!sameList(diets, product.diets)) changes.diets = diets;
        const nextTranslations = cleanTranslations(translations);
        if (JSON.stringify(nextTranslations) !== JSON.stringify(cleanTranslations(product.translations))) changes.translations = nextTranslations;
        const priceChanged = parsedPrice.amountMinor !== product.price?.amountMinor;
        const modifiersChanged = !sameModifiers(modifiers.groups, product.modifierGroups);
        if (Object.keys(changes).length === 0 && !priceChanged && !modifiersChanged) {
            setSaving(false);
            onClose();
            return;
        }
        if (Object.keys(changes).length > 0) {
            const body = { expectedVersion: product.version, ...changes };
            const result = await restoCatalogApi.updateProduct(locationId, product.id, body, updateKey.keyFor(body));
            if (!result.ok) {
                setSaving(false);
                return handleFailure(result.error);
            }
            updateKey.reset();
            latest = result.data;
        }
        if (priceChanged) {
            const result = await restoCatalogApi.setOffer(locationId, product.id, parsedPrice.amountMinor, createIdempotencyKey('set-offer'));
            if (!result.ok) {
                setSaving(false);
                onSaved(latest);
                return handleFailure(result.error);
            }
            latest = result.data;
        }
        if (modifiersChanged) {
            const body = { expectedVersion: latest.version, groups: modifiers.groups };
            const result = await restoCatalogApi.setModifiers(locationId, product.id, body, modifiersKey.keyFor({ productId: product.id, ...body }));
            if (!result.ok) {
                setSaving(false);
                onSaved(latest);
                return handleFailure(result.error);
            }
            modifiersKey.reset();
            latest = result.data;
        }
        setSaving(false);
        onSaved(latest);
    }

    const previewImage = imageUrl ? resolveAppMediaUrl(imageUrl) ?? imageUrl : null;
    const previewOptions = modifierDrafts.filter((group) => group.name.trim()).length;

    return (
        <PanelScrollModal
            open={open}
            onClose={() => (saving ? undefined : onClose())}
            title={product ? 'Editar producto' : 'Nuevo producto'}
            size="3xl"
            footer={(
                <div className="flex w-full flex-col-reverse gap-2 sm:flex-row sm:items-center sm:justify-between">
                    <p className="hidden text-xs sm:block text-fg-muted">
                        {product ? 'Los cambios se ven al instante en tu menú público.' : 'Podrás editarlo cuando quieras.'}
                    </p>
                    <div className="flex flex-col-reverse gap-2 sm:flex-row">
                        <PanelButton variant="secondary" onClick={onClose} disabled={saving} className="h-11 w-full sm:w-auto">Cancelar</PanelButton>
                        <PanelButton type="submit" variant="primary" loading={saving} className="h-11 w-full px-5 sm:w-auto" onClick={(event) => void handleSubmit(event)}>
                            {product ? 'Guardar cambios' : 'Crear producto'}
                        </PanelButton>
                    </div>
                </div>
            )}
        >
            <form onSubmit={handleSubmit} noValidate className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_280px]">
                <div className="grid min-w-0 content-start gap-8">
                    <section className="grid gap-5">
                        <div>
                            <h3 className="text-sm font-semibold">Lo básico</h3>
                            <p className="text-xs text-fg-muted">Nombre, precio en este local y dónde aparece en la carta.</p>
                        </div>
                        <PanelField label="Nombre" required>
                            <FieldControl error={fieldErrors.name}>
                                <input
                                className="form-input"
                                value={name}
                                onChange={(event) => setName(event.target.value)}
                                maxLength={120}
                                placeholder="Ej.: Latte"
                                autoFocus
                                aria-invalid={Boolean(fieldErrors.name)}
                            />
                            </FieldControl>
                        </PanelField>

                        <div className="grid gap-5 sm:grid-cols-2">
                            <PanelField label={`Precio (${currency})`} required hint={parsedPrice ? formatMoney(parsedPrice) : 'Precio de venta en este local'}>
                                <FieldControl error={fieldErrors.amountMinor}>
                                    <input
                                    className="form-input text-base font-semibold tabular-nums"
                                    inputMode={(CURRENCY_MINOR_DIGITS[currency as CurrencyCode] ?? 0) === 0 ? 'numeric' : 'decimal'}
                                    value={price}
                                    onChange={(event) => setPrice(event.target.value)}
                                    placeholder="3500"
                                    aria-invalid={Boolean(fieldErrors.amountMinor)}
                                />
                                </FieldControl>
                            </PanelField>
                            <PanelField label="Categoría">
                                <PanelSelect value={categoryId} onChange={(event) => setCategoryId(event.target.value)} aria-label="Categoría">
                                    <option value={NO_CATEGORY}>Sin categoría</option>
                                    {categories.map((category) => (
                                        <option key={category.id} value={category.id}>{category.name}</option>
                                    ))}
                                </PanelSelect>
                            </PanelField>
                        </div>

                        <PanelField label="Descripción" hint={`${description.length}/500 · ingredientes, tamaño o lo que ayude a elegir`}>
                            <textarea
                                className="form-input min-h-24 py-2.5"
                                value={description}
                                onChange={(event) => setDescription(event.target.value)}
                                maxLength={500}
                                rows={3}
                                placeholder="Ej.: Espresso doble con leche vaporizada y espuma sedosa."
                            />
                        </PanelField>
                        {assist ? (
                            <div className="-mt-2 flex flex-wrap items-center gap-2">
                                {draft ? <><PanelButton type="button" variant="secondary" className="h-10 px-4" onClick={() => settleDraft(true)}>Usar esta</PanelButton><PanelButton type="button" variant="secondary" className="h-10 px-4" onClick={() => settleDraft(false)}>Volver a la anterior</PanelButton><span className="text-[13px] text-fg-muted">Revisa que todo sea cierto.</span></>
                                    : <PanelButton type="button" variant="secondary" className="h-10 px-4" loading={writing} disabled={saving} onClick={() => void writeDescription()}>{description.trim() ? 'Mejorar con IA' : 'Escribir con IA'}</PanelButton>}
                            </div>
                        ) : null}
                    </section>

                    <section className="grid gap-4 border-t pt-8 border-border">
                        <div>
                            <h3 className="text-sm font-semibold">Extras y opciones</h3>
                            <p className="text-xs text-fg-muted">Tamaños, tipos de leche o agregados. Cada opción puede sumar al precio.</p>
                        </div>
                        <ModifierGroupsEditor groups={modifierDrafts} currency={currency} products={products.filter((item) => item.id !== product?.id)} disabled={saving} onChange={setModifierDrafts} />
                        {fieldErrors.modifiers ? <FormError>{fieldErrors.modifiers}</FormError> : null}
                    </section>

                    <section className="grid gap-4 border-t pt-8 border-border">
                        <div>
                            <h3 className="text-sm font-semibold">Dietas y alérgenos</h3>
                            <p className="text-xs text-fg-muted">Tus clientes filtran la carta con esto. Marca solo lo que sabes con certeza.</p>
                        </div>
                        <ProductDietFields allergens={allergens} diets={diets} disabled={saving} onAllergens={setAllergens} onDiets={setDiets} />
                    </section>

                    {product && languages.length > 0 ? (
                        <section className="grid gap-4 border-t pt-8 border-border">
                            <div>
                                <h3 className="text-sm font-semibold">Traducciones</h3>
                                <p className="text-xs text-fg-muted">La cocina siempre recibe el pedido en español.</p>
                            </div>
                            <ProductTranslations product={product} assistLocationId={assist ? locationId : null} languages={languages} value={translations} disabled={saving} onChange={setTranslations} />
                        </section>
                    ) : null}

                    {!product ? (
                        <div className="flex items-center justify-between gap-4 rounded-2xl border px-4 py-3.5 border-border">
                            <div>
                                <p className="text-sm font-medium">Publicar al crear</p>
                                <p className="text-xs text-fg-muted">Si lo apagas, queda como borrador y no aparece en el menú.</p>
                            </div>
                            <PanelSwitch checked={publish} onChange={setPublish} ariaLabel="Publicar al crear" />
                        </div>
                    ) : null}

                    {error ? <PanelNotice tone="error">{error}</PanelNotice> : null}
                </div>

                <aside className="grid content-start gap-6 lg:sticky lg:top-0">
                    {/* El campo trae md:col-span-2; el div evita que parta la grilla en dos columnas. */}
                    <div className="rp-photo-field">
                        <BusinessCatalogImageField
                            label="Foto"
                            hint="Cuadrada o 4:3. La recortas y se guarda optimizada."
                            imageUrl={imageUrl}
                            disabled={saving}
                            onChange={setImageUrl}
                            onError={(message) => setError(message)}
                        />
                    </div>
                    <div>
                        <p className="rp-eyebrow mb-2">Así se verá</p>
                        <div className="rp-surface flex gap-3 p-3.5">
                            <div className="min-w-0 flex-1">
                                <p className="truncate text-sm font-semibold">{name.trim() || 'Nombre del producto'}</p>
                                <p className="mt-0.5 line-clamp-2 text-xs leading-relaxed text-fg-secondary">
                                    {description.trim() || 'La descripción aparece aquí.'}
                                </p>
                                <p className="mt-2 flex items-center gap-1.5 text-sm font-semibold tabular-nums">
                                    {parsedPrice ? formatMoney(parsedPrice) : '—'}
                                    {previewOptions > 0 ? <span className="rm-tag">Personalizable</span> : null}
                                </p>
                            </div>
                            {previewImage ? <img src={previewImage} alt="" className="h-16 w-16 shrink-0 rounded-xl object-cover" /> : null}
                        </div>
                    </div>
                </aside>
            </form>
        </PanelScrollModal>
    );
}
