import type { BusinessCatalogPackFormFieldsProps } from './business-catalog-pack-form-fields.js';
import type { CatalogPackFormValues, CatalogServiceOption } from './business-catalog-form-types.js';
import type {
    CatalogEditorBaseProps,
    CatalogItemAdapter,
    CatalogItemEditorCopy,
    CatalogListItem,
    CatalogRowProps,
} from './business-catalog-item-editor-types.js';

export type BusinessCatalogPackListItem = CatalogListItem;

export type BusinessCatalogPackRowProps = Pick<CatalogRowProps, 'meta' | 'description' | 'imageUrl'>;

export type BusinessCatalogPackAdapter<T extends BusinessCatalogPackListItem> = CatalogItemAdapter<
    T,
    CatalogPackFormValues,
    BusinessCatalogPackRowProps
>;

export type BusinessCatalogPackEditorCopy = CatalogItemEditorCopy;

export const DEFAULT_CATALOG_PACK_EDITOR_COPY: Required<BusinessCatalogPackEditorCopy> = {
    actionLabel: 'Nuevo pack',
    loadingLabel: 'Cargando packs…',
    loadErrorTitle: 'No se cargaron los packs',
    emptyTitle: 'Sin packs',
    emptyDescription: 'Crea un pack o bono para vender sesiones agrupadas.',
    archiveTitle: 'Archivar pack',
    archiveMessage: (name) => `"${name}" se pausará y dejará de mostrarse. Podrás reactivarlo con el interruptor.`,
    createTitle: 'Nuevo pack',
    editTitle: 'Editar pack',
    createSubmitLabel: 'Crear pack',
    editSubmitLabel: 'Guardar cambios',
    createdNotice: 'Pack creado.',
    updatedNotice: 'Pack actualizado.',
};

export type BusinessCatalogPackEditorProps<T extends BusinessCatalogPackListItem> = CatalogEditorBaseProps<
    T,
    CatalogPackFormValues,
    BusinessCatalogPackRowProps
> & {
    services?: CatalogServiceOption[];
    packFormFields?: Omit<BusinessCatalogPackFormFieldsProps, 'values' | 'onChange' | 'services' | 'onImageError'>;
    copy?: BusinessCatalogPackEditorCopy;
};
