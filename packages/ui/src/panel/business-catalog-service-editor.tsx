'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { IconLoader2, IconPlus } from '@tabler/icons-react';
import { BusinessCatalogEditorToolbar } from './business-catalog-editor-toolbar.js';
import { BusinessCatalogInlineFormCard } from './business-catalog-inline-form-card.js';
import { BusinessCatalogServiceFormFields, type BusinessCatalogServiceFormValues } from './business-catalog-service-form-fields.js';
import { BusinessCatalogServiceModal } from './business-catalog-service-modal.js';
import { BusinessServiceListRow } from './business-service-list-row.js';
import { PanelButton } from './panel-button.js';
import { PanelButtonLink } from './panel-button-link.js';
import { PanelEmptyState } from './panel-display.js';
import { PanelNotice } from './panel-primitives.js';
import { usePanelConfirm } from './panel-confirm-provider.js';
import { useOptionalPanelUndo } from './panel-undo-provider.js';
import {
    DEFAULT_CATALOG_SERVICE_EDITOR_COPY,
    type BusinessCatalogServiceEditorProps,
    type BusinessCatalogServiceListItem,
} from './business-catalog-service-editor-types.js';

export function BusinessCatalogServiceEditor<
    T extends BusinessCatalogServiceListItem,
    TForm extends BusinessCatalogServiceFormValues = BusinessCatalogServiceFormValues,
>({
    adapter,
    emptyForm,
    resetKey = null,
    formLayout = 'modal',
    formFieldsProps,
    resolveFormFieldsProps,
    copy: copyInput,
    onSaved,
    onNotice,
    onItemsChange,
    toolbarSummary,
    createHref,
    createActionDisabled = false,
    className = 'w-full space-y-6',
}: BusinessCatalogServiceEditorProps<T, TForm>) {
    const copy = { ...DEFAULT_CATALOG_SERVICE_EDITOR_COPY, ...copyInput };
    const { confirm } = usePanelConfirm();
    const undo = useOptionalPanelUndo();
    const [items, setItems] = useState<T[]>([]);
    const [loading, setLoading] = useState(true);
    const [loadError, setLoadError] = useState('');
    const [saving, setSaving] = useState(false);
    const [formError, setFormError] = useState<string | null>(null);
    const [listNotice, setListNotice] = useState<string | null>(null);
    const [formOpen, setFormOpen] = useState(false);
    const [editingId, setEditingId] = useState<string | null>(null);
    const [form, setForm] = useState<TForm>(emptyForm);
    const [deletingId, setDeletingId] = useState<string | null>(null);
    const [togglingId, setTogglingId] = useState<string | null>(null);
    const onItemsChangeRef = useRef(onItemsChange);
    onItemsChangeRef.current = onItemsChange;

    const patchForm = <K extends keyof TForm>(key: K, value: TForm[K]) => {
        setForm((prev) => ({ ...prev, [key]: value }));
    };

    const loadItems = useCallback(async () => {
        setLoading(true);
        setLoadError('');
        const response = await adapter.load();
        if (!response.ok) {
            setItems([]);
            setLoadError(response.error);
            onItemsChangeRef.current?.([]);
            setLoading(false);
            return;
        }
        setItems(response.items);
        onItemsChangeRef.current?.(response.items);
        setLoading(false);
    }, [adapter]);

    useEffect(() => {
        void loadItems();
    }, [loadItems, resetKey]);

    useEffect(() => {
        setFormOpen(false);
        setEditingId(null);
        setForm(emptyForm);
        setFormError(null);
        setListNotice(null);
    }, [resetKey, emptyForm]);

    function closeForm() {
        setFormOpen(false);
        setEditingId(null);
        setForm(emptyForm);
        setFormError(null);
    }

    function openCreate() {
        setEditingId(null);
        setForm(emptyForm);
        setFormError(null);
        setFormOpen(true);
    }

    function openEdit(item: T) {
        setEditingId(item.id);
        setForm(adapter.toForm(item));
        setFormError(null);
        setFormOpen(true);
    }

    async function saveItem() {
        const validationError = adapter.validate(form);
        if (validationError) {
            setFormError(validationError);
            return;
        }
        setSaving(true);
        setFormError(null);
        const response = await adapter.save(editingId, form);
        setSaving(false);
        if (!response.ok) {
            setFormError(response.error);
            return;
        }
        onNotice?.(editingId ? copy.updatedNotice : copy.createdNotice);
        closeForm();
        await loadItems();
        await onSaved?.();
    }

    async function toggleItem(item: T) {
        setTogglingId(item.id);
        const response = await adapter.toggle(item);
        setTogglingId(null);
        if (!response.ok) {
            setListNotice(response.error ?? 'No se pudo actualizar el servicio.');
            return;
        }
        await loadItems();
        await onSaved?.();
    }

    async function removeItem(item: T) {
        // Con «Deshacer» disponible no se pregunta: se archiva al terminar el plazo.
        if (undo) {
            const snapshot = items;
            if (editingId === item.id) closeForm();
            setItems((prev) => prev.filter((entry) => entry.id !== item.id));
            undo.run({
                message: `Archivaste «${item.name}»`,
                commit: () => adapter.remove(item),
                revert: () => setItems(snapshot),
                onCommitted: () => {
                    void loadItems();
                    void onSaved?.();
                },
                errorMessage: 'No se pudo archivar el servicio.',
            });
            return;
        }
        const confirmed = await confirm({
            title: copy.archiveTitle,
            message: copy.archiveMessage(item.name),
            confirmLabel: 'Archivar',
            tone: 'danger',
        });
        if (!confirmed) return;
        setDeletingId(item.id);
        const response = await adapter.remove(item);
        setDeletingId(null);
        if (!response.ok) {
            setListNotice(response.error ?? 'No se pudo archivar el servicio.');
            return;
        }
        if (editingId === item.id) closeForm();
        await loadItems();
        await onSaved?.();
    }

    if (loading) {
        return (
            <p className="flex items-center gap-2 text-sm text-fg-muted">
                <IconLoader2 size={16} className="animate-spin" />
                {copy.loadingLabel}
            </p>
        );
    }

    if (loadError) {
        return (
            <PanelEmptyState
                title={copy.loadErrorTitle}
                description={loadError}
                action={
                    <PanelButton variant="secondary" size="sm" onClick={() => void loadItems()}>
                        Reintentar
                    </PanelButton>
                }
            />
        );
    }

    const summary = toolbarSummary?.(items)
        ?? (items.length === 0
            ? 'Sin servicios publicados'
            : `${items.filter((item) => item.isActive).length} activo${items.filter((item) => item.isActive).length === 1 ? '' : 's'} de ${items.length}`);

    const formTitle = editingId ? copy.editTitle : copy.createTitle;
    const submitLabel = saving
        ? 'Guardando…'
        : (editingId ? copy.editSubmitLabel : copy.createSubmitLabel);

    const resolvedFormFieldsProps = resolveFormFieldsProps?.({ form, setForm }) ?? formFieldsProps;

    const serviceFields = (
        <>
            {formError ? (
                <div className="md:col-span-2">
                    <PanelNotice tone="error">{formError}</PanelNotice>
                </div>
            ) : null}
            <BusinessCatalogServiceFormFields
                values={form}
                onChange={patchForm}
                onImageError={setFormError}
                {...resolvedFormFieldsProps}
            />
        </>
    );

    const isEmpty = items.length === 0 && !formOpen;
    // Mis publicaciones (createHref): crear solo con el + Publicar del header de la app.
    const manageOnly = Boolean(createHref);
    const emptyAction = manageOnly ? (
        <PanelButtonLink variant="primary" href={createHref!}><IconPlus size={18} aria-hidden /> Publicar</PanelButtonLink>
    ) : (
        <PanelButton type="button" variant="primary" onClick={openCreate} disabled={createActionDisabled}>
            <IconPlus size={16} />
            {copy.actionLabel}
        </PanelButton>
    );

    return (
        <div className={className}>
            {/* Sin servicios, el botón está en la tarjeta de abajo. */}
            {isEmpty ? null : <BusinessCatalogEditorToolbar
                summary={summary}
                actionLabel={copy.actionLabel}
                onAction={manageOnly ? undefined : openCreate}
                hideAction={formOpen || manageOnly}
                actionDisabled={createActionDisabled}
            />}
            {listNotice ? <PanelNotice tone="warning">{listNotice}</PanelNotice> : null}

            {formOpen && formLayout === 'inline' ? (
                <BusinessCatalogInlineFormCard
                    title={formTitle}
                    saving={saving}
                    submitLabel={submitLabel}
                    onSubmit={() => void saveItem()}
                    onCancel={closeForm}
                >
                    {serviceFields}
                </BusinessCatalogInlineFormCard>
            ) : null}

            {formOpen && formLayout === 'modal' ? (
                <BusinessCatalogServiceModal
                    open={formOpen}
                    title={formTitle}
                    description={copy.modalDescription}
                    onClose={closeForm}
                    actions={(
                        <>
                            <PanelButton variant="secondary" onClick={closeForm}>Cancelar</PanelButton>
                            <PanelButton variant="accent" onClick={() => void saveItem()} disabled={saving}>
                                {saving ? <IconLoader2 size={14} className="animate-spin" /> : null}
                                {submitLabel}
                            </PanelButton>
                        </>
                    )}
                >
                    {serviceFields}
                </BusinessCatalogServiceModal>
            ) : null}

            {isEmpty ? (
                <PanelEmptyState
                    title={copy.emptyTitle}
                    description={copy.emptyDescription}
                    action={emptyAction}
                />
            ) : (
                <div className="simple-card px-5 py-2">
                    {items.map((item) => {
                        const row = adapter.getRowProps(item);
                        const listRow = (
                            <BusinessServiceListRow
                                key={item.id}
                                name={item.name}
                                meta={row.meta}
                                description={row.description}
                                imageUrl={row.imageUrl}
                                accentColor={row.accentColor}
                                emptyThumbnail={row.emptyThumbnail}
                                isActive={item.isActive}
                                isEditing={editingId === item.id && formOpen}
                                toggling={togglingId === item.id}
                                deleting={deletingId === item.id}
                                actionsDisabled={formOpen && editingId !== item.id}
                                onToggle={() => void toggleItem(item)}
                                onEdit={() => openEdit(item)}
                                onDelete={() => void removeItem(item)}
                            />
                        );
                        if (!row.footer) return listRow;
                        return (
                            <div key={item.id} className="space-y-1">
                                {listRow}
                                {row.footer}
                            </div>
                        );
                    })}
                </div>
            )}
        </div>
    );
}
