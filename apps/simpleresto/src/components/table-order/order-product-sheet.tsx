'use client';

import { useRef, useState } from 'react';
import { MediaImage } from '@simple/ui/content';
import { groupRule, LeftTag, money, ProductPrice } from '@/components/public-menu/menu-browser';
import { SheetFrame } from '@/components/public-menu/sheet-frame';
import { ProductFacts } from '@/components/guest/product-facts';
import { useT } from '@/lib/i18n';
import type { PublicMenuProduct, PublicModifierGroup } from '@/lib/public-menu';
import { QuantityStepper } from './quantity-stepper';
import type { CartLine } from './use-order-cart';

/** Ficha del producto para pedir: opciones, cantidad y nota para la cocina. */
export function OrderProductSheet({
    product,
    cartFull,
    onAdd,
    onClose,
}: {
    product: PublicMenuProduct;
    cartFull: boolean;
    onAdd: (item: Omit<CartLine, 'id'>) => void;
    onClose: () => void;
}) {
    const t = useT();
    const [selection, setSelection] = useState<Record<string, string[]>>({});
    const [quantity, setQuantity] = useState(1);
    const [note, setNote] = useState('');
    const [showMissing, setShowMissing] = useState(false);
    const bodyRef = useRef<HTMLDivElement>(null);
    const chosen = (group: PublicModifierGroup) => selection[group.id] ?? [];
    const isMissing = (group: PublicModifierGroup) => chosen(group).length < group.minSelect;

    const optionsDelta = product.modifierGroups.reduce((sum, group) => sum + group.options
        .filter((option) => chosen(group).includes(option.id))
        .reduce((groupSum, option) => groupSum + option.priceDeltaMinor, 0), 0);
    const estimate = (product.price.amountMinor + optionsDelta) * quantity;

    function toggle(group: PublicModifierGroup, optionId: string) {
        setSelection((current) => {
            const selected = current[group.id] ?? [];
            if (selected.includes(optionId)) {
                // En una elección obligatoria única se cambia de opción, no se deja vacía.
                if (group.maxSelect === 1 && group.minSelect === 1) return current;
                return { ...current, [group.id]: selected.filter((id) => id !== optionId) };
            }
            if (group.maxSelect === 1) return { ...current, [group.id]: [optionId] };
            if (selected.length >= group.maxSelect) return current;
            return { ...current, [group.id]: [...selected, optionId] };
        });
    }

    function handleAdd() {
        const missing = product.modifierGroups.find(isMissing);
        if (missing) {
            setShowMissing(true);
            bodyRef.current?.querySelector(`[data-group="${missing.id}"]`)?.scrollIntoView({ block: 'center', behavior: 'smooth' });
            return;
        }
        onAdd({
            productId: product.id,
            optionIds: product.modifierGroups.flatMap(chosen),
            quantity,
            note: note.trim() || null,
        });
        onClose();
    }

    return (
        <SheetFrame label={product.name} onClose={onClose}>
            <div ref={bodyRef} className="min-h-0 flex-1 overflow-y-auto">
                {product.imageUrl ? <MediaImage src={product.imageUrl} alt="" loading="eager" sizes="(max-width: 640px) 100vw, 32rem" className="aspect-[4/3] w-full object-cover" /> : <div className="h-10" />}
                <div className="px-6 pb-6 pt-5">
                    <h2 className="pr-10 text-2xl font-semibold tracking-tight">{product.name}</h2>
                    <p className="mt-2 flex flex-wrap items-center gap-2 text-lg font-semibold tabular-nums"><span><ProductPrice product={product} /></span>{product.promo ? <span className="rm-tag">{product.promo}</span> : null}<LeftTag product={product} /></p>
                    {product.description ? <p className="mt-3 text-base leading-relaxed text-fg-secondary">{product.description}</p> : null}
                    <ProductFacts product={product} />

                    {product.modifierGroups.map((group) => {
                        const single = group.maxSelect === 1;
                        const missing = showMissing && isMissing(group);
                        const atMax = !single && chosen(group).length >= group.maxSelect;
                        return (
                            <fieldset key={group.id} data-group={group.id} className="mt-6">
                                <legend className="flex w-full items-baseline justify-between gap-3">
                                    <span className="text-sm font-semibold">{group.name}</span>
                                    <span className="rm-tag" data-error={missing}>{missing ? t('Falta elegir') : groupRule(group, t)}</span>
                                </legend>
                                <div className="rm-options mt-2 overflow-hidden rounded-2xl" data-error={missing}>
                                    {group.options.map((option) => {
                                        const checked = chosen(group).includes(option.id);
                                        return (
                                            <label key={option.id} className="rm-option" data-checked={checked}>
                                                <input
                                                    type={single && group.minSelect === 1 ? 'radio' : 'checkbox'}
                                                    name={group.id}
                                                    checked={checked}
                                                    disabled={option.available === false || (atMax && !checked)}
                                                    onChange={() => toggle(group, option.id)}
                                                />
                                                <span className="flex-1">{option.name}</span>
                                                <span className="tabular-nums text-fg-secondary">
                                                    {option.available === false ? t('Agotado hoy') : option.priceDeltaMinor > 0 ? `+${money(option.priceDeltaMinor, product.price.currency)}` : t('Incluido')}
                                                </span>
                                            </label>
                                        );
                                    })}
                                </div>
                            </fieldset>
                        );
                    })}

                    {product.available ? (
                        <label className="mt-6 block">
                            <span className="text-sm font-semibold">{t('Nota para la cocina')}</span>
                            <textarea
                                className="form-input mt-2 min-h-20 resize-none py-3"
                                value={note}
                                onChange={(event) => setNote(event.target.value)}
                                maxLength={140}
                                placeholder={t('Ej.: sin azúcar, bien caliente')}
                            />
                        </label>
                    ) : null}
                </div>
            </div>
            <div className="rm-sheet-footer">
                {product.available ? (
                    <>
                        <QuantityStepper value={quantity} label={product.name} onChange={setQuantity} />
                        <button type="button" className="rm-cta flex-1" onClick={handleAdd} disabled={cartFull}>
                            {cartFull ? t('El pedido llegó al máximo') : <>{t('Agregar')} <span className="tabular-nums">{money(estimate, product.price.currency)}</span></>}
                        </button>
                    </>
                ) : (
                    <p className="w-full py-2 text-center text-sm font-semibold text-fg-secondary">{t('Agotado hoy')}</p>
                )}
            </div>
        </SheetFrame>
    );
}
