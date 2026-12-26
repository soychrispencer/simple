'use client';

import type { ReactNode } from 'react';
import { IconPlus } from '@tabler/icons-react';
import { PanelSectionAction } from './panel-section-action.js';

export type BusinessCatalogEditorToolbarProps = {
    summary?: ReactNode;
    actionLabel?: string;
    onAction?: () => void;
    hideAction?: boolean;
    actionDisabled?: boolean;
};

/** Resumen sobre la lista; el botón de crear va en la fila de la sección. */
export function BusinessCatalogEditorToolbar({
    summary,
    actionLabel = 'Nuevo servicio',
    onAction,
    hideAction = false,
    actionDisabled = false,
}: BusinessCatalogEditorToolbarProps) {
    return (
        <>
            {summary ? <p className="text-sm text-fg-muted">{summary}</p> : null}
            {!hideAction && onAction ? (
                <PanelSectionAction>
                    <button type="button" className="simple-chip" onClick={onAction} disabled={actionDisabled}>
                        <IconPlus size={18} aria-hidden />
                        {actionLabel}
                    </button>
                </PanelSectionAction>
            ) : null}
        </>
    );
}
