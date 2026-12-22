'use client';

import { ALLERGEN_LABEL, DIET_LABEL } from '@/lib/diet';
import { useT } from '@/lib/i18n';
import type { PublicMenuProduct } from '@/lib/public-menu';

/** Dietas y alérgenos en la ficha. Sin información del local se dice así, nunca se asume que es seguro. */
export function ProductFacts({ product }: { product: PublicMenuProduct }) {
    const t = useT();
    const { allergens, diets } = product;
    return (
        <div className="mt-4 grid gap-2">
            {diets.length > 0 ? <div className="flex flex-wrap gap-1.5">{diets.map((diet) => <span key={diet} className="rm-tag">{t(DIET_LABEL[diet] ?? diet)}</span>)}</div> : null}
            <p className="text-[13px] text-fg-muted">
                {allergens === null ? t('Alérgenos sin informar: consulta al personal.')
                    : allergens.length === 0 ? t('El local informa que no contiene los alérgenos habituales.')
                        : t('Contiene: {list}', { list: allergens.map((item) => t(ALLERGEN_LABEL[item] ?? item).toLowerCase()).join(', ') })}
            </p>
        </div>
    );
}
