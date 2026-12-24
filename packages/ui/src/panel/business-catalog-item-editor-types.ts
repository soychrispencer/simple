import type { ReactNode } from 'react';
import type { PanelStatusBadgeProps } from './panel-primitives.js';

export type CatalogListItem = {
    id: string;
    name: string;
    isActive: boolean;
};

export type CatalogRowProps = {
    meta: ReactNode | string;
    description?: string | null;
    imageUrl?: string | null;
    statusBadge?: Pick<PanelStatusBadgeProps, 'label' | 'tone'>;
    hideThumbnail?: boolean;
};

export type CatalogItemAdapter<T extends CatalogListItem, V, R = CatalogRowProps> = {
    load: () => Promise<{ ok: true; items: T[] } | { ok: false; error: string }>;
    save: (id: string | null, values: V) => Promise<{ ok: true } | { ok: false; error: string }>;
    toggle: (item: T) => Promise<{ ok: boolean; error?: string }>;
    remove: (item: T) => Promise<{ ok: boolean; error?: string }>;
    toForm: (item: T) => V;
    validate: (values: V) => string | null;
    getRowProps: (item: T) => R;
};

export type CatalogItemEditorCopy = {
    actionLabel?: string;
    loadingLabel?: string;
    loadErrorTitle?: string;
    emptyTitle?: string;
    emptyDescription?: string;
    archiveTitle?: string;
    archiveMessage?: (name: string) => string;
    createTitle?: string;
    editTitle?: string;
    createSubmitLabel?: string;
    editSubmitLabel?: string;
    createdNotice?: string;
    updatedNotice?: string;
};

export type CatalogItemEditorMessages = {
    toggleError: string;
    archiveError: string;
    emptySummary: string;
    summary: (active: number, total: number) => string;
};

/** Opciones que comparten el editor base y los editores de packs y promociones. */
export type CatalogEditorBaseProps<T extends CatalogListItem, V, R = CatalogRowProps> = {
    adapter: CatalogItemAdapter<T, V, R>;
    emptyForm: V;
    resetKey?: string | number | null;
    formLayout?: 'inline' | 'modal';
    onSaved?: () => void | Promise<void>;
    onNotice?: (message: string) => void;
    onItemsChange?: (items: T[]) => void;
    toolbarSummary?: (items: T[]) => string;
    className?: string;
};

export type CatalogItemEditorProps<T extends CatalogListItem, V> = CatalogEditorBaseProps<T, V> & {
    copy: Required<CatalogItemEditorCopy>;
    messages: CatalogItemEditorMessages;
    renderFields: (field: {
        values: V;
        onChange: <K extends keyof V>(key: K, value: V[K]) => void;
        onError: (message: string | null) => void;
    }) => ReactNode;
};
