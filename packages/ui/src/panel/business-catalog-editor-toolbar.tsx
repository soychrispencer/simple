'use client';

import type { ReactNode } from 'react';
import { IconPlus } from '@tabler/icons-react';
import { PanelButton } from './panel-button.js';
import { PanelTitleAction } from './panel-title-action.js';

export type BusinessCatalogEditorToolbarProps = {
    summary?: ReactNode;
    actionLabel?: string;
    onAction?: () => void;
    hideAction?: boolean;
    actionDisabled?: boolean;
};

/** Resumen sobre la lista; el botón de crear va arriba, junto al título de la página. */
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
                <PanelTitleAction>
                    <PanelButton variant="primary" size="sm" className="h-11 px-5" onClick={onAction} disabled={actionDisabled}>
                        <IconPlus size={18} aria-hidden />
                        {actionLabel}
                    </PanelButton>
                </PanelTitleAction>
            ) : null}
        </>
    );
}
