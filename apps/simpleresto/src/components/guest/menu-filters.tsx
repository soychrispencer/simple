'use client';

import { SheetFrame } from '@/components/public-menu/sheet-frame';
import { ALLERGEN_LABEL, DIET_LABEL, matchesDiet } from '@/lib/diet';
import { useT } from '@/lib/i18n';
import type { PublicMenuProduct } from '@/lib/public-menu';

export type MenuFilter = { diets: string[]; avoid: string[] };
export const NO_FILTER: MenuFilter = { diets: [], avoid: [] };
export const filterCount = (filter: MenuFilter) => filter.diets.length + filter.avoid.length;

/** Al evitar un alérgeno, un producto sin información no es seguro: queda fuera y se avisa. */
export function passesFilter(product: PublicMenuProduct, { diets, avoid }: MenuFilter): boolean {
    if (!diets.every((diet) => matchesDiet(product.diets, diet))) return false;
    return avoid.length === 0 || (product.allergens !== null && !product.allergens.some((item) => avoid.includes(item)));
}

const toggle = (list: string[], item: string) => (list.includes(item) ? list.filter((other) => other !== item) : [...list, item]);

export function MenuFilters({ filter, products, onChange, onClose }: { filter: MenuFilter; products: PublicMenuProduct[]; onChange: (filter: MenuFilter) => void; onClose: () => void }) {
    const t = useT();
    const diets = Object.keys(DIET_LABEL).filter((diet) => products.some((product) => matchesDiet(product.diets, diet)));
    const allergens = Object.keys(ALLERGEN_LABEL).filter((item) => products.some((product) => product.allergens?.includes(item)));
    const matching = products.filter((product) => passesFilter(product, filter)).length;
    const group = (title: string, items: string[], labels: Record<string, string>, key: keyof MenuFilter) => (items.length === 0 ? null : (
        <fieldset className="mt-6">
            <legend className="mb-3 text-sm font-semibold">{t(title)}</legend>
            <div className="flex flex-wrap gap-2">
                {items.map((item) => (
                    <button key={item} type="button" className="rt-chip" aria-pressed={filter[key].includes(item)} onClick={() => onChange({ ...filter, [key]: toggle(filter[key], item) })}>{t(labels[item])}</button>
                ))}
            </div>
        </fieldset>
    ));
    return (
        <SheetFrame label={t('Filtros')} onClose={onClose}>
            <div className="min-h-0 flex-1 overflow-y-auto px-6 pb-6 pt-7">
                <h2 className="font-display text-2xl font-semibold tracking-tight">{t('Filtros')}</h2>
                {group('Prefiero', diets, DIET_LABEL, 'diets')}
                {group('Evitar', allergens, ALLERGEN_LABEL, 'avoid')}
                <p className="mt-6 text-[13px] leading-relaxed text-fg-muted">{t('Si tienes una alergia, avisa siempre al personal: en la cocina puede haber trazas.')}</p>
            </div>
            <div className="rm-sheet-footer">
                {filterCount(filter) > 0 ? <button type="button" className="h-11 px-2 text-sm font-semibold underline underline-offset-4" onClick={() => onChange(NO_FILTER)}>{t('Quitar filtros')}</button> : null}
                <button type="button" className="rm-cta flex-1 justify-center" onClick={onClose}>{matching === 1 ? t('Ver 1 producto') : t('Ver {n} productos', { n: matching })}</button>
            </div>
        </SheetFrame>
    );
}
