import type { BusinessCatalogPromotionFormFieldsProps } from './business-catalog-promotion-form-fields.js';
import type { CatalogPromotionFormValues, CatalogServiceOption } from './business-catalog-form-types.js';
import type {
    CatalogEditorBaseProps,
    CatalogItemAdapter,
    CatalogItemEditorCopy,
    CatalogListItem,
    CatalogRowProps,
} from './business-catalog-item-editor-types.js';

export type BusinessCatalogPromotionListItem = CatalogListItem;

export type BusinessCatalogPromotionRowProps = Omit<CatalogRowProps, 'imageUrl'>;

export type BusinessCatalogPromotionAdapter<T extends BusinessCatalogPromotionListItem> = CatalogItemAdapter<
    T,
    CatalogPromotionFormValues,
    BusinessCatalogPromotionRowProps
>;

export type BusinessCatalogPromotionEditorCopy = CatalogItemEditorCopy;

export const DEFAULT_CATALOG_PROMOTION_EDITOR_COPY: Required<BusinessCatalogPromotionEditorCopy> = {
    actionLabel: 'Nueva promoción',
    loadingLabel: 'Cargando promociones…',
    loadErrorTitle: 'No se cargaron las promociones',
    emptyTitle: 'Sin promociones',
    emptyDescription: 'Publica ofertas temporales o descuentos para atraer más clientes.',
    archiveTitle: 'Archivar promoción',
    archiveMessage: (name) => `"${name}" se pausará y dejará de mostrarse. Podrás reactivarla con el interruptor.`,
    createTitle: 'Nueva promoción',
    editTitle: 'Editar promoción',
    createSubmitLabel: 'Crear promoción',
    editSubmitLabel: 'Guardar cambios',
    createdNotice: 'Promoción creada.',
    updatedNotice: 'Promoción actualizada.',
};

export type BusinessCatalogPromotionEditorProps<T extends BusinessCatalogPromotionListItem> = CatalogEditorBaseProps<
    T,
    CatalogPromotionFormValues,
    BusinessCatalogPromotionRowProps
> & {
    services?: CatalogServiceOption[];
    promotionFormFields?: Omit<BusinessCatalogPromotionFormFieldsProps, 'values' | 'onChange' | 'services'>;
    copy?: BusinessCatalogPromotionEditorCopy;
};
