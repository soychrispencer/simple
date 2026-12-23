'use client';

import { IconPlus, IconToolsKitchen2, IconTrash } from '@tabler/icons-react';
import { CURRENCY_MINOR_DIGITS, parseMoneyInput, type CurrencyCode } from '@simple/utils';
import { PanelButton, PanelSwitch } from '@simple/ui/panel';
import type { RestoModifierGroup, SetModifiersInput } from '@/lib/resto-api';

/**
 * Editor de extras y opciones del producto ("Tipo de leche: Entera, Avena +$500").
 * Trabaja sobre un borrador local; `toModifiersPayload` lo convierte en el body
 * de `PUT …/modifiers`. Los precios se escriben en pesos y viajan como enteros.
 */
export type DraftOption = { key: string; id?: string; name: string; price: string; productId: string | null };
export type DraftGroup = { key: string; id?: string; name: string; required: boolean; maxSelect: number; options: DraftOption[] };

let keySeed = 0;
const nextKey = () => `draft-${(keySeed += 1)}`;

function amountToInput(amountMinor: number, currency: string): string {
    if (amountMinor === 0) return '';
    const digits = CURRENCY_MINOR_DIGITS[currency as CurrencyCode] ?? 0;
    return digits === 0 ? String(amountMinor) : (amountMinor / 10 ** digits).toFixed(digits);
}

export function toDraftGroups(groups: RestoModifierGroup[], currency: string): DraftGroup[] {
    return groups.map((group) => ({
        key: nextKey(),
        id: group.id,
        name: group.name,
        required: group.minSelect > 0,
        maxSelect: group.maxSelect,
        options: group.options.map((option) => ({
            key: nextKey(),
            id: option.id,
            name: option.name,
            price: amountToInput(option.priceDeltaMinor, currency),
            productId: option.productId ?? null,
        })),
    }));
}

export type ModifiersPayloadResult =
    | { ok: true; groups: SetModifiersInput['groups'] }
    | { ok: false; message: string };

export function toModifiersPayload(drafts: DraftGroup[], currency: string): ModifiersPayloadResult {
    const groups: SetModifiersInput['groups'] = [];
    for (const [index, draft] of drafts.entries()) {
        const label = draft.name.trim() || `el grupo ${index + 1}`;
        if (!draft.name.trim()) return { ok: false, message: `Ponle nombre al grupo ${index + 1} (por ejemplo, "Tamaño").` };
        const options = [];
        for (const option of draft.options) {
            if (!option.name.trim()) {
                if (!option.price.trim()) continue; // fila vacía: se ignora
                return { ok: false, message: `Una opción de ${label} no tiene nombre.` };
            }
            let priceDeltaMinor = 0;
            if (option.price.trim()) {
                const parsed = parseMoneyInput(option.price, currency as CurrencyCode);
                if (!parsed || parsed.amountMinor < 0) return { ok: false, message: `Revisa el precio de "${option.name.trim()}".` };
                priceDeltaMinor = parsed.amountMinor;
            }
            options.push({ ...(option.id ? { id: option.id } : {}), name: option.name.trim(), priceDeltaMinor, productId: option.productId });
        }
        if (options.length === 0) return { ok: false, message: `Agrega al menos una opción en ${label}.` };
        const maxSelect = Math.min(Math.max(1, draft.maxSelect), options.length);
        groups.push({
            ...(draft.id ? { id: draft.id } : {}),
            name: draft.name.trim(),
            minSelect: draft.required ? 1 : 0,
            maxSelect,
            options,
        });
    }
    return { ok: true, groups };
}

/** Para saber si hay que llamar al command: compara el payload con lo guardado. */
export function sameModifiers(groups: SetModifiersInput['groups'], saved: RestoModifierGroup[]): boolean {
    const normalize = (list: SetModifiersInput['groups']) => JSON.stringify(list.map((group) => ({
        id: group.id ?? null,
        name: group.name,
        minSelect: group.minSelect,
        maxSelect: group.maxSelect,
        options: group.options.map((option) => ({ id: option.id ?? null, name: option.name, priceDeltaMinor: option.priceDeltaMinor, productId: option.productId ?? null })),
    })));
    return normalize(groups) === normalize(saved);
}

type Props = {
    groups: DraftGroup[];
    currency: string;
    /** Productos de la carta que pueden ir dentro de un combo. */
    products: Array<{ id: string; name: string }>;
    disabled?: boolean;
    onChange: (groups: DraftGroup[]) => void;
};

export function ModifierGroupsEditor({ groups, currency, products, disabled = false, onChange }: Props) {
    const decimal = (CURRENCY_MINOR_DIGITS[currency as CurrencyCode] ?? 0) > 0;

    function updateGroup(key: string, patch: Partial<DraftGroup>) {
        onChange(groups.map((group) => (group.key === key ? { ...group, ...patch } : group)));
    }

    function updateOption(groupKey: string, optionKey: string, patch: Partial<DraftOption>) {
        onChange(groups.map((group) => group.key !== groupKey ? group : {
            ...group,
            options: group.options.map((option) => (option.key === optionKey ? { ...option, ...patch } : option)),
        }));
    }

    function addGroup() {
        onChange([...groups, { key: nextKey(), name: '', required: false, maxSelect: 1, options: [{ key: nextKey(), name: '', price: '', productId: null }] }]);
    }

    return (
        <div className="grid gap-3">
            {groups.map((group, groupIndex) => (
                <fieldset
                    key={group.key}
                    className="grid gap-3 rounded-xl border p-4 border-border"
                    disabled={disabled}
                >
                    <legend className="sr-only">Grupo {groupIndex + 1}</legend>
                    <div className="flex items-start gap-2">
                        <input
                            className="form-input flex-1"
                            value={group.name}
                            onChange={(event) => updateGroup(group.key, { name: event.target.value })}
                            maxLength={80}
                            placeholder="Nombre del grupo, ej.: Tipo de leche"
                            aria-label={`Nombre del grupo ${groupIndex + 1}`}
                        />
                        <PanelButton
                            variant="ghost"
                            size="sm"
                            className="h-11 w-11 shrink-0 p-0!"
                            aria-label={`Quitar el grupo ${group.name || groupIndex + 1}`}
                            onClick={() => onChange(groups.filter((item) => item.key !== group.key))}
                        >
                            <IconTrash size={18} stroke={1.8} />
                        </PanelButton>
                    </div>

                    <div className="flex flex-wrap items-center gap-x-6 gap-y-3 text-sm">
                        <label className="inline-flex items-center gap-2">
                            <PanelSwitch
                                size="sm"
                                checked={group.required}
                                onChange={(required) => updateGroup(group.key, { required })}
                                ariaLabel="El cliente debe elegir al menos una"
                            />
                            <span>Obligatorio</span>
                        </label>
                        <label className="inline-flex items-center gap-2">
                            <span className="text-fg-secondary">Puede elegir hasta</span>
                            <input
                                type="number"
                                min={1}
                                max={20}
                                className="form-input h-9 w-16 px-2 text-center"
                                value={group.maxSelect}
                                onChange={(event) => updateGroup(group.key, { maxSelect: Math.max(1, Math.min(20, Number(event.target.value) || 1)) })}
                                aria-label="Máximo de opciones a elegir"
                            />
                        </label>
                    </div>

                    <ul className="grid gap-2">
                        {group.options.map((option, optionIndex) => (
                            <li key={option.key} className="flex items-center gap-2">
                                {option.productId ? <IconToolsKitchen2 size={18} stroke={1.7} className="shrink-0 text-fg-muted" role="img" aria-label="Producto de tu carta: usa su stock y su receta" /> : null}
                                <input
                                    className="form-input min-w-0 flex-1"
                                    value={option.name}
                                    onChange={(event) => updateOption(group.key, option.key, { name: event.target.value })}
                                    maxLength={80}
                                    placeholder={optionIndex === 0 ? 'Opción, ej.: Avena' : 'Otra opción'}
                                    aria-label={`Opción ${optionIndex + 1} de ${group.name || 'este grupo'}`}
                                />
                                <div className="relative w-28 shrink-0">
                                    <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm text-fg-muted">+</span>
                                    <input
                                        className="form-input w-full pl-6"
                                        inputMode={decimal ? 'decimal' : 'numeric'}
                                        value={option.price}
                                        onChange={(event) => updateOption(group.key, option.key, { price: event.target.value })}
                                        placeholder="0"
                                        aria-label={`Precio extra de ${option.name || `la opción ${optionIndex + 1}`} (${currency})`}
                                    />
                                </div>
                                <PanelButton
                                    variant="ghost"
                                    size="sm"
                                    className="h-11 w-11 shrink-0 p-0!"
                                    disabled={group.options.length === 1}
                                    aria-label={`Quitar ${option.name || `la opción ${optionIndex + 1}`}`}
                                    onClick={() => updateGroup(group.key, { options: group.options.filter((item) => item.key !== option.key) })}
                                >
                                    <IconTrash size={16} stroke={1.8} />
                                </PanelButton>
                            </li>
                        ))}
                    </ul>
                    <button
                        type="button"
                        className="inline-flex w-fit items-center gap-1.5 text-sm font-medium text-accent-ink"
                        onClick={() => updateGroup(group.key, { options: [...group.options, { key: nextKey(), name: '', price: '', productId: null }] })}
                    >
                        <IconPlus size={16} stroke={2} /> Agregar opción
                    </button>
                    {products.length ? (
                        <select
                            className="form-select w-full sm:w-72"
                            value=""
                            aria-label={`Agregar un producto de tu carta a ${group.name || 'este grupo'}`}
                            onChange={(event) => {
                                const product = products.find((item) => item.id === event.target.value);
                                if (product) updateGroup(group.key, { options: [...group.options.filter((option) => option.name.trim() || option.price.trim()), { key: nextKey(), name: product.name, price: '', productId: product.id }] });
                            }}
                        >
                            <option value="">Agregar un producto de tu carta</option>
                            {products.filter((product) => !group.options.some((option) => option.productId === product.id)).map((product) => <option key={product.id} value={product.id}>{product.name}</option>)}
                        </select>
                    ) : null}
                </fieldset>
            ))}

            {groups.length < 10 ? (
                <PanelButton variant="secondary" size="sm" className="h-10 w-full sm:w-fit" disabled={disabled} onClick={addGroup}>
                    <IconPlus size={16} stroke={2} /> {groups.length === 0 ? 'Agregar extras u opciones' : 'Agregar otro grupo'}
                </PanelButton>
            ) : null}
        </div>
    );
}
