'use client';

import { useMemo } from 'react';
import { CatalogItemEditor } from './business-catalog-item-editor.js';
import { BusinessCatalogPromotionFormFields } from './business-catalog-promotion-form-fields.js';
import {
    DEFAULT_CATALOG_PROMOTION_EDITOR_COPY,
    type BusinessCatalogPromotionEditorProps,
    type BusinessCatalogPromotionListItem,
} from './business-catalog-promotion-editor-types.js';

const MESSAGES = {
    toggleError: 'No se pudo actualizar la promoción.',
    archiveError: 'No se pudo archivar la promoción.',
    emptySummary: 'Sin promociones publicadas',
    summary: (active: number, total: number) => `${active} activa${active === 1 ? '' : 's'} de ${total}`,
};

export function BusinessCatalogPromotionEditor<T extends BusinessCatalogPromotionListItem>({
    adapter: baseAdapter,
    services = [],
    promotionFormFields,
    copy,
    ...editor
}: BusinessCatalogPromotionEditorProps<T>) {
    // Las promociones no llevan miniatura salvo que quien las usa la pida.
    const adapter = useMemo(() => ({
        ...baseAdapter,
        getRowProps: (item: T) => {
            const row = baseAdapter.getRowProps(item);
            return { ...row, hideThumbnail: row.hideThumbnail ?? true };
        },
    }), [baseAdapter]);

    return (
        <CatalogItemEditor
            {...editor}
            adapter={adapter}
            copy={{ ...DEFAULT_CATALOG_PROMOTION_EDITOR_COPY, ...copy }}
            messages={MESSAGES}
            renderFields={({ values, onChange }) => (
                <BusinessCatalogPromotionFormFields
                    values={values}
                    onChange={onChange}
                    services={services}
                    {...promotionFormFields}
                />
            )}
        />
    );
}
