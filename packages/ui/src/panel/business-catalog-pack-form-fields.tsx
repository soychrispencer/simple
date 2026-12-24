'use client';

import { formatClpInput, parseClpDigits } from '@simple/utils';
import { BusinessCatalogAppliesToField } from './business-catalog-applies-to-field.js';
import { BusinessCatalogImageField } from './business-catalog-image-field.js';
import { PanelField } from './panel-display.js';
import { PanelSwitch } from './panel-primitives.js';
import { PANEL_INPUT_CLASS } from './panel-form-classes.js';
import type { CatalogPackFormValues, CatalogServiceOption } from './business-catalog-form-types.js';

export type BusinessCatalogPackFormFieldsProps = {
    values: CatalogPackFormValues;
    onChange: <K extends keyof CatalogPackFormValues>(key: K, value: CatalogPackFormValues[K]) => void;
    services?: CatalogServiceOption[];
    sessionsLabel?: string;
    showImage?: boolean;
    showPromoPrice?: boolean;
    onImageError?: (message: string) => void;
    namePlaceholder?: string;
    /** Muestra la elección «Pack de sesiones» / «Membresía mensual». */
    allowMembership?: boolean;
};

export function BusinessCatalogPackFormFields({
    values,
    onChange,
    services = [],
    sessionsLabel = 'Sesiones incluidas',
    showImage = true,
    showPromoPrice = true,
    onImageError,
    namePlaceholder = 'Pack 3 sesiones',
    allowMembership = false,
}: BusinessCatalogPackFormFieldsProps) {
    const membership = allowMembership && values.kind === 'membership';
    return (
        <>
            {allowMembership ? (
                <PanelField label="Tipo" className="md:col-span-2">
                    <div role="radiogroup" aria-label="Tipo de pack" className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                        {([
                            { value: 'pack', title: 'Pack de sesiones', hint: 'Se paga una vez y se usa hasta agotar las sesiones.' },
                            { value: 'membership', title: 'Membresía mensual', hint: 'Se cobra cada mes y las sesiones se renuevan.' },
                        ] as const).map((option) => {
                            const selected = (values.kind ?? 'pack') === option.value;
                            return (
                                <button
                                    key={option.value}
                                    type="button"
                                    role="radio"
                                    aria-checked={selected}
                                    onClick={() => onChange('kind', option.value)}
                                    className={`rounded-xl border p-3 text-left transition-colors ${selected ? 'border-(--accent) bg-(--accent-subtle)' : 'border-(--border) hover:bg-(--bg-subtle)'}`}
                                >
                                    <span className="block text-sm font-semibold text-fg">{option.title}</span>
                                    <span className="mt-0.5 block text-xs text-fg-muted">{option.hint}</span>
                                </button>
                            );
                        })}
                    </div>
                </PanelField>
            ) : null}
            {showImage ? (
                <BusinessCatalogImageField
                    imageUrl={values.imageUrl}
                    onChange={(url) => onChange('imageUrl', url ?? '')}
                    onError={onImageError}
                />
            ) : null}
            <PanelField label="Nombre" required className="md:col-span-2">
                <input
                    type="text"
                    value={values.name}
                    onChange={(event) => onChange('name', event.target.value)}
                    placeholder={namePlaceholder}
                    className={PANEL_INPUT_CLASS}
                />
            </PanelField>
            <PanelField label="Descripción" className="md:col-span-2">
                <textarea
                    value={values.description}
                    onChange={(event) => onChange('description', event.target.value)}
                    rows={3}
                    className={`${PANEL_INPUT_CLASS} min-h-20`}
                />
            </PanelField>
            <PanelField label={membership ? 'Sesiones al mes' : sessionsLabel} required>
                <input
                    type="number"
                    min={1}
                    value={values.sessionsCount}
                    onChange={(event) => onChange('sessionsCount', event.target.value)}
                    className={PANEL_INPUT_CLASS}
                />
            </PanelField>
            {membership ? null : (
            <PanelField label="Validez (días)" hint="Opcional.">
                <input
                    type="number"
                    min={1}
                    value={values.validityDays}
                    onChange={(event) => onChange('validityDays', event.target.value)}
                    placeholder="90"
                    className={PANEL_INPUT_CLASS}
                />
            </PanelField>
            )}
            <PanelField label={membership ? 'Precio mensual (CLP)' : 'Precio (CLP)'} required>
                <input
                    type="text"
                    inputMode="numeric"
                    value={formatClpInput(values.price)}
                    onChange={(event) => onChange('price', parseClpDigits(event.target.value))}
                    placeholder="100.000"
                    className={PANEL_INPUT_CLASS}
                />
            </PanelField>
            {showPromoPrice ? (
                <PanelField label="Precio oferta (CLP)" hint="Opcional.">
                    <input
                        type="text"
                        inputMode="numeric"
                        value={formatClpInput(values.promoPrice)}
                        onChange={(event) => onChange('promoPrice', parseClpDigits(event.target.value))}
                        placeholder="Opcional"
                        className={PANEL_INPUT_CLASS}
                    />
                </PanelField>
            ) : null}
            <BusinessCatalogAppliesToField
                appliesTo={values.appliesTo}
                serviceIds={values.serviceIds}
                services={services}
                onAppliesToChange={(appliesTo) => onChange('appliesTo', appliesTo)}
                onServiceIdsChange={(serviceIds) => onChange('serviceIds', serviceIds)}
            />
            <PanelField label="Visible en perfil" className="md:col-span-2">
                <PanelSwitch
                    checked={values.isActive}
                    onChange={(checked) => onChange('isActive', checked)}
                    ariaLabel="Pack activo"
                    size="sm"
                />
            </PanelField>
        </>
    );
}
