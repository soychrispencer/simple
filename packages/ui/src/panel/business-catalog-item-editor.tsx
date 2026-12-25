'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { IconLoader2, IconPlus } from '@tabler/icons-react';
import { BusinessCatalogEditorToolbar } from './business-catalog-editor-toolbar.js';
import { BusinessCatalogInlineFormCard } from './business-catalog-inline-form-card.js';
import { BusinessCatalogServiceModal } from './business-catalog-service-modal.js';
import { BusinessServiceListRow } from './business-service-list-row.js';
import { PanelButton } from './panel-button.js';
import { PanelEmptyState } from './panel-display.js';
import { PanelNotice } from './panel-primitives.js';
import { usePanelConfirm } from './panel-confirm-provider.js';
import { useOptionalPanelUndo } from './panel-undo-provider.js';
import type { CatalogItemEditorProps, CatalogListItem } from './business-catalog-item-editor-types.js';

/** Lista, formulario, activar y archivar: la base común de packs y promociones. */
export function CatalogItemEditor<T extends CatalogListItem, V extends object>({
    adapter,
    emptyForm,
    resetKey = null,
    formLayout = 'inline',
    copy,
    messages,
    renderFields,
    onSaved,
    onNotice,
    onItemsChange,
    toolbarSummary,
    className = 'w-full space-y-6',
}: CatalogItemEditorProps<T, V>) {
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
    const [form, setForm] = useState(emptyForm);
    const [deletingId, setDeletingId] = useState<string | null>(null);
    const [togglingId, setTogglingId] = useState<string | null>(null);
    const onItemsChangeRef = useRef(onItemsChange);
    onItemsChangeRef.current = onItemsChange;

    const patchForm = <K extends keyof V>(key: K, value: V[K]) => {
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
            setListNotice(response.error ?? messages.toggleError);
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
                errorMessage: messages.archiveError,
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
            setListNotice(response.error ?? messages.archiveError);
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
            ? messages.emptySummary
            : messages.summary(items.filter((item) => item.isActive).length, items.length));

    const formTitle = editingId ? copy.editTitle : copy.createTitle;
    const submitLabel = editingId ? copy.editSubmitLabel : copy.createSubmitLabel;

    const formFields = (
        <>
            {formError ? (
                <div className="md:col-span-2">
                    <PanelNotice tone="error">{formError}</PanelNotice>
                </div>
            ) : null}
            {renderFields({ values: form, onChange: patchForm, onError: setFormError })}
        </>
    );

    return (
        <div className={className}>
            {/* Sin nada creado, el botón está en la tarjeta de abajo. */}
            {items.length === 0 ? null : <BusinessCatalogEditorToolbar
                actionLabel={copy.actionLabel}
                summary={summary}
                onAction={openCreate}
                hideAction={formOpen}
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
                    {formFields}
                </BusinessCatalogInlineFormCard>
            ) : null}

            {formOpen && formLayout === 'modal' ? (
                <BusinessCatalogServiceModal
                    open={formOpen}
                    title={formTitle}
                    onClose={closeForm}
                    actions={(
                        <>
                            <PanelButton variant="secondary" size="sm" onClick={closeForm}>Cancelar</PanelButton>
                            <PanelButton variant="accent" size="sm" onClick={() => void saveItem()} disabled={saving}>
                                {saving ? <IconLoader2 size={14} className="animate-spin" /> : null}
                                {submitLabel}
                            </PanelButton>
                        </>
                    )}
                >
                    {formFields}
                </BusinessCatalogServiceModal>
            ) : null}

            {items.length === 0 && !formOpen ? (
                <PanelEmptyState
                    title={copy.emptyTitle}
                    description={copy.emptyDescription}
                    action={<PanelButton variant="primary" onClick={openCreate}><IconPlus size={18} aria-hidden /> {copy.actionLabel}</PanelButton>}
                />
            ) : (
                <div className="simple-card px-5 py-2">
                    {items.map((item) => {
                        const row = adapter.getRowProps(item);
                        return (
                            <BusinessServiceListRow
                                key={item.id}
                                name={item.name}
                                meta={row.meta}
                                description={row.description}
                                imageUrl={row.imageUrl}
                                hideThumbnail={row.hideThumbnail}
                                statusBadge={row.statusBadge}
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
                    })}
                </div>
            )}
        </div>
    );
}
