'use client';

import { ALLERGEN_LABEL, DIET_LABEL } from '@/lib/diet';

/** Alérgenos: nada elegido = sin informar; “Ninguno” = el local lo revisó y no tiene. */
export function ProductDietFields({ allergens, diets, disabled, onAllergens, onDiets }: {
    allergens: string[] | null;
    diets: string[];
    disabled: boolean;
    onAllergens: (value: string[] | null) => void;
    onDiets: (value: string[]) => void;
}) {
    function toggleAllergen(item: string) {
        const next = allergens?.includes(item) ? allergens.filter((other) => other !== item) : [...(allergens ?? []), item];
        // Quitar el último no equivale a declarar que no tiene.
        onAllergens(next.length > 0 ? next : null);
    }
    return (
        <fieldset disabled={disabled} className="grid gap-5">
            <div className="flex flex-wrap gap-2" role="group" aria-label="Dietas">
                {Object.entries(DIET_LABEL).map(([id, label]) => (
                    <button key={id} type="button" className="rt-chip" aria-pressed={diets.includes(id)} onClick={() => onDiets(diets.includes(id) ? diets.filter((item) => item !== id) : [...diets, id])}>{label}</button>
                ))}
            </div>
            <div>
                <p className="mb-2 text-sm font-medium">Contiene</p>
                <div className="flex flex-wrap gap-2" role="group" aria-label="Alérgenos">
                    <button type="button" className="rt-chip" aria-pressed={allergens?.length === 0} onClick={() => onAllergens(allergens?.length === 0 ? null : [])}>Ninguno</button>
                    {Object.entries(ALLERGEN_LABEL).map(([id, label]) => (
                        <button key={id} type="button" className="rt-chip" aria-pressed={Boolean(allergens?.includes(id))} onClick={() => toggleAllergen(id)}>{label}</button>
                    ))}
                </div>
                <p className="mt-3 text-[13px] text-fg-muted">
                    {allergens === null ? 'Sin informar: tu carta pedirá consultar al personal.' : allergens.length === 0 ? 'Tu carta dirá que no contiene los alérgenos habituales.' : 'Se muestran en la ficha del producto y en los filtros.'}
                </p>
            </div>
        </fieldset>
    );
}
