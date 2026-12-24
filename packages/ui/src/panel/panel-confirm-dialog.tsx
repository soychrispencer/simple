'use client';

import type { ReactNode } from 'react';
import { IconAlertTriangle } from '@tabler/icons-react';
import { joinClasses } from '../shared/join-classes';
import { PanelButton } from './panel-button';
import { PanelScrollShell } from './panel-scroll-modal';

export type PanelConfirmDialogProps = {
    open: boolean;
    title: string;
    message: string;
    confirmLabel?: string;
    cancelLabel?: string;
    tone?: 'danger' | 'default';
    busy?: boolean;
    onConfirm: () => void;
    onClose: () => void;
    children?: ReactNode;
};

export function PanelConfirmDialog({
    open,
    title,
    message,
    confirmLabel = 'Confirmar',
    cancelLabel = 'Cancelar',
    tone = 'default',
    busy = false,
    onConfirm,
    onClose,
    children,
}: PanelConfirmDialogProps) {
    const iconWrapClass =
        tone === 'danger'
            ? 'bg-[color-mix(in_oklab,var(--color-error)_12%,transparent)] text-(--color-error)'
            : 'bg-[color-mix(in_oklab,var(--accent)_14%,transparent)] text-accent-ink';

    return (
        <PanelScrollShell
            open={open}
            ariaLabel={title}
            onClose={() => { if (!busy) onClose(); }}
            size="md"
            zIndexClass="z-[100]"
        >
            <div className="pb-[env(safe-area-inset-bottom)]">
                <div className="mb-5 flex items-start gap-3">
                    <div
                        className={joinClasses(
                            'flex h-10 w-10 shrink-0 items-center justify-center rounded-xl',
                            iconWrapClass,
                        )}
                        aria-hidden
                    >
                        <IconAlertTriangle size={20} stroke={1.75} />
                    </div>
                    <div className="min-w-0">
                        <h2 className="text-base font-semibold text-(--fg)">
                            {title}
                        </h2>
                        <p className="mt-1.5 text-sm leading-snug text-(--fg-muted)">
                            {message}
                        </p>
                    </div>
                </div>
                {children ? <div className="mb-5">{children}</div> : null}
                <div className="modal-actions">
                    <PanelButton variant="secondary" disabled={busy} onClick={onClose}>
                        {cancelLabel}
                    </PanelButton>
                    <PanelButton
                        variant={tone === 'danger' ? 'danger' : 'primary'}
                        disabled={busy}
                        onClick={onConfirm}
                    >
                        {confirmLabel}
                    </PanelButton>
                </div>
            </div>
        </PanelScrollShell>
    );
}
