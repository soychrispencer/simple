'use client';

import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { CURRENCY_MINOR_DIGITS, formatMoney, parseMoneyInput, type CurrencyCode } from '@simple/utils';
import { FormError, PanelButton, PanelField, PanelNotice, PanelScrollModal, PanelSelect, PanelSwitch } from '@simple/ui/panel';
import {
    createIdempotencyKey,
    restoCatalogApi,
    type RestoApiError,
    type RestoCategory,
    type RestoProduct,
} from '@/lib/resto-api';
import { useIdempotentKey } from '@/lib/use-idempotent-key';

type Props = {
    open: boolean;
    locationId: string;
    currency: string;
    categories: RestoCategory[];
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

export function ProductFormModal({ open, locationId, currency, categories, product, defaultCategoryId, onClose, onSaved, onConflict }: Props) {
    const createKey = useIdempotentKey('create-product');
    const updateKey = useIdempotentKey('update-product');

    const [name, setName] = useState('');
    const [description, setDescription] = useState('');
    const [categoryId, setCategoryId] = useState(NO_CATEGORY);
    const [price, setPrice] = useState('');
    const [publish, setPublish] = useState(true);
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

    async function handleSubmit(event: FormEvent) {
        event.preventDefault();
        if (saving) return;
        const nextErrors: Record<string, string> = {};
        if (name.trim().length < 2) nextErrors.name = 'Escribe el nombre del producto.';
        if (!parsedPrice || parsedPrice.amountMinor < 0) nextErrors.amountMinor = 'Escribe un precio válido.';
        setFieldErrors(nextErrors);
        if (Object.keys(nextErrors).length > 0 || !parsedPrice) return;

        setSaving(true);
        setError(null);
        const category = categoryId || null;

        if (!product) {
            const body = {
                name: name.trim(),
                description: description.trim() || null,
                categoryId: category,
                amountMinor: parsedPrice.amountMinor,
                publish,
            };
            const result = await restoCatalogApi.createProduct(locationId, body, createKey.keyFor(body));
            setSaving(false);
            if (!result.ok) return handleFailure(result.error);
            createKey.reset();
            onSaved(result.data);
            return;
        }

        // Edición: datos del producto (con versión) y precio del local son commands distintos.
        let latest = product;
        const changes: { name?: string; description?: string | null; categoryId?: string | null } = {};
        if (name.trim() !== product.name) changes.name = name.trim();
        if ((description.trim() || null) !== product.description) changes.description = description.trim() || null;
        if (category !== product.categoryId) changes.categoryId = category;
        const priceChanged = parsedPrice.amountMinor !== product.price?.amountMinor;
        if (Object.keys(changes).length === 0 && !priceChanged) {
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
        setSaving(false);
        onSaved(latest);
    }

    return (
        <PanelScrollModal
            open={open}
            onClose={() => (saving ? undefined : onClose())}
            title={product ? 'Editar producto' : 'Nuevo producto'}
            size="md"
            footer={(
                <div className="flex w-full flex-col-reverse gap-2 sm:flex-row sm:justify-end">
                    <PanelButton variant="secondary" onClick={onClose} disabled={saving} className="h-11 w-full sm:w-auto">Cancelar</PanelButton>
                    <PanelButton type="submit" variant="primary" loading={saving} className="h-11 w-full sm:w-auto" onClick={(event) => void handleSubmit(event)}>
                        {product ? 'Guardar' : 'Crear producto'}
                    </PanelButton>
                </div>
            )}
        >
            <form onSubmit={handleSubmit} noValidate className="grid gap-5">
                <PanelField label="Nombre" required>
                    <input
                        className="form-input"
                        value={name}
                        onChange={(event) => setName(event.target.value)}
                        maxLength={120}
                        placeholder="Ej.: Latte"
                        autoFocus
                        aria-invalid={Boolean(fieldErrors.name)}
                    />
                    {fieldErrors.name ? <FormError className="mt-1.5">{fieldErrors.name}</FormError> : null}
                </PanelField>

                <div className="grid gap-5 sm:grid-cols-2">
                    <PanelField label={`Precio (${currency})`} required hint={parsedPrice ? formatMoney(parsedPrice) : 'Precio de venta en este local'}>
                        <input
                            className="form-input"
                            inputMode={(CURRENCY_MINOR_DIGITS[currency as CurrencyCode] ?? 0) === 0 ? 'numeric' : 'decimal'}
                            value={price}
                            onChange={(event) => setPrice(event.target.value)}
                            placeholder="3500"
                            aria-invalid={Boolean(fieldErrors.amountMinor)}
                        />
                        {fieldErrors.amountMinor ? <FormError className="mt-1.5">{fieldErrors.amountMinor}</FormError> : null}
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

                <PanelField label="Descripción" hint="Opcional · hasta 500 caracteres">
                    <textarea
                        className="form-input min-h-20 py-2"
                        value={description}
                        onChange={(event) => setDescription(event.target.value)}
                        maxLength={500}
                        rows={3}
                        placeholder="Ingredientes, tamaño o lo que ayude a elegir"
                    />
                </PanelField>

                {!product ? (
                    <div className="flex items-center justify-between gap-4 rounded-xl border px-4 py-3" style={{ borderColor: 'var(--border)' }}>
                        <div>
                            <p className="text-sm font-medium">Disponible para vender</p>
                            <p className="text-xs" style={{ color: 'var(--fg-muted)' }}>Si lo apagas, queda como borrador.</p>
                        </div>
                        <PanelSwitch checked={publish} onChange={setPublish} ariaLabel="Disponible para vender" />
                    </div>
                ) : null}

                {error ? <PanelNotice tone="error">{error}</PanelNotice> : null}
            </form>
        </PanelScrollModal>
    );
}
