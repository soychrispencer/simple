'use client';

import { CatalogItemEditor } from './business-catalog-item-editor.js';
import { BusinessCatalogPackFormFields } from './business-catalog-pack-form-fields.js';
import {
    DEFAULT_CATALOG_PACK_EDITOR_COPY,
    type BusinessCatalogPackEditorProps,
    type BusinessCatalogPackListItem,
} from './business-catalog-pack-editor-types.js';

const MESSAGES = {
    toggleError: 'No se pudo actualizar el pack.',
    archiveError: 'No se pudo archivar el pack.',
    emptySummary: 'Sin packs publicados',
    summary: (active: number, total: number) => `${active} activo${active === 1 ? '' : 's'} de ${total}`,
};

export function BusinessCatalogPackEditor<T extends BusinessCatalogPackListItem>({
    adapter,
    services = [],
    packFormFields,
    copy,
    ...editor
}: BusinessCatalogPackEditorProps<T>) {
    return (
        <CatalogItemEditor
            {...editor}
            adapter={adapter}
            copy={{ ...DEFAULT_CATALOG_PACK_EDITOR_COPY, ...copy }}
            messages={MESSAGES}
            renderFields={({ values, onChange, onError }) => (
                <BusinessCatalogPackFormFields
                    values={values}
                    onChange={onChange}
                    services={services}
                    onImageError={onError}
                    {...packFormFields}
                />
            )}
        />
    );
}
