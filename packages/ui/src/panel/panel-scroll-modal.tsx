'use client';

import type { ReactNode } from 'react';
import { useEffect, useId, useRef } from 'react';
import { IconX } from '@tabler/icons-react';
import { joinClasses } from '../shared/join-classes.js';

export type PanelScrollModalSize = 'sm' | 'md' | 'lg' | 'xl' | '2xl' | '3xl' | '5xl' | '6xl';
export type PanelScrollModalHeight = 'default' | 'tall';

type PanelScrollFrameProps = {
    open?: boolean;
    onClose: () => void;
    children: ReactNode;
    footer?: ReactNode;
    size?: PanelScrollModalSize;
    height?: PanelScrollModalHeight;
    zIndexClass?: string;
    overlayClassName?: string;
    panelClassName?: string;
    bodyClassName?: string;
    showMobileHandle?: boolean;
    lockBodyScroll?: boolean;
    labelledBy?: string;
    ariaLabel?: string;
    header?: ReactNode;
    constrainContent?: boolean;
};

const SIZE_CLASS: Record<PanelScrollModalSize, string> = {
    sm: 'max-w-sm',
    md: 'max-w-md',
    lg: 'max-w-lg',
    xl: 'max-w-xl',
    '2xl': 'max-w-2xl',
    '3xl': 'max-w-3xl',
    '5xl': 'max-w-5xl',
    '6xl': 'max-w-6xl',
};

const HEIGHT_CLASS: Record<PanelScrollModalHeight, string> = {
    default: 'max-h-[min(92dvh,40rem)] sm:max-h-[min(88vh,40rem)]',
    tall: 'max-h-[min(92dvh,52rem)] sm:max-h-[min(90vh,52rem)]',
};

const panelModalStack: HTMLElement[] = [];

function PanelScrollFrame({
    open = true,
    onClose,
    children,
    footer,
    size = 'lg',
    height = 'default',
    zIndexClass = 'z-[80]',
    overlayClassName,
    panelClassName,
    bodyClassName,
    showMobileHandle = true,
    lockBodyScroll = true,
    labelledBy,
    ariaLabel,
    header,
    constrainContent = false,
}: PanelScrollFrameProps) {
    const dialogRef = useRef<HTMLDivElement>(null);
    const onCloseRef = useRef(onClose);

    useEffect(() => {
        onCloseRef.current = onClose;
    }, [onClose]);

    useEffect(() => {
        if (!open || !lockBodyScroll) return;
        const previousOverflow = document.body.style.overflow;
        document.body.style.overflow = 'hidden';
        return () => {
            document.body.style.overflow = previousOverflow;
        };
    }, [lockBodyScroll, open]);

    useEffect(() => {
        if (!open) return;
        const handleKeyDown = (event: KeyboardEvent) => {
            if (panelModalStack[panelModalStack.length - 1] !== dialogRef.current) return;
            if (event.key === 'Escape') onCloseRef.current();
        };
        window.addEventListener('keydown', handleKeyDown);
        return () => window.removeEventListener('keydown', handleKeyDown);
    }, [open]);

    useEffect(() => {
        if (!open) return;
        const previouslyFocused = document.activeElement instanceof HTMLElement
            ? document.activeElement
            : null;
        const dialog = dialogRef.current;
        if (!dialog) return;
        panelModalStack.push(dialog);
        const selector = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';
        const getFocusable = () => Array.from(dialog.querySelectorAll<HTMLElement>(selector))
            .filter((element) => element.getAttribute('aria-hidden') !== 'true' && element.offsetParent !== null);
        const focusables = getFocusable();
        (focusables[0] ?? dialog).focus();

        const trapFocus = (event: KeyboardEvent) => {
            if (event.key !== 'Tab' || panelModalStack[panelModalStack.length - 1] !== dialog) return;
            const current = getFocusable();
            if (current.length === 0) {
                event.preventDefault();
                dialog.focus();
                return;
            }
            const first = current[0];
            const last = current[current.length - 1];
            if (event.shiftKey && (document.activeElement === first || !dialog.contains(document.activeElement))) {
                event.preventDefault();
                last.focus();
            } else if (!event.shiftKey && (document.activeElement === last || !dialog.contains(document.activeElement))) {
                event.preventDefault();
                first.focus();
            }
        };

        document.addEventListener('keydown', trapFocus);
        return () => {
            document.removeEventListener('keydown', trapFocus);
            const stackIndex = panelModalStack.lastIndexOf(dialog);
            if (stackIndex >= 0) panelModalStack.splice(stackIndex, 1);
            if (previouslyFocused?.isConnected) previouslyFocused.focus();
        };
    }, [open]);

    if (!open) return null;

    return (
        <div className={joinClasses('fixed inset-0 m-0 flex items-end justify-center sm:items-center sm:p-4', zIndexClass)}>
            <button
                type="button"
                aria-label="Cerrar"
                className={joinClasses('modal-overlay absolute inset-0 cursor-default', overlayClassName)}
                onClick={onClose}
            />
            <div
                role="dialog"
                aria-modal="true"
                aria-labelledby={labelledBy}
                aria-label={ariaLabel}
                ref={dialogRef}
                tabIndex={-1}
                className={joinClasses(
                    'modal-panel relative z-[1] flex w-full flex-col overflow-hidden rounded-t-3xl border border-(--border) bg-(--surface) shadow-2xl sm:rounded-3xl',
                    SIZE_CLASS[size],
                    HEIGHT_CLASS[height],
                    panelClassName,
                )}
                onClick={(event) => event.stopPropagation()}
            >
                {showMobileHandle ? (
                    <div className="flex shrink-0 justify-center pt-2.5 sm:hidden" aria-hidden>
                        <span className="h-1 w-10 rounded-full bg-(--border)" />
                    </div>
                ) : null}

                {header}

                <div
                    className={joinClasses(
                        constrainContent
                            ? 'flex min-h-0 flex-1 flex-col overflow-hidden'
                            : 'min-h-0 flex-1 overflow-y-auto overscroll-y-contain px-5 py-4 [-webkit-overflow-scrolling:touch] [scrollbar-gutter:stable]',
                        bodyClassName,
                    )}
                >
                    {constrainContent ? (
                        <div className="flex min-h-0 flex-1 flex-col">{children}</div>
                    ) : (
                        children
                    )}
                </div>

                {footer ? (
                    <div className="shrink-0 border-t border-(--border) px-5 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3 sm:py-4">
                        {footer}
                    </div>
                ) : null}
            </div>
        </div>
    );
}

export type PanelScrollModalProps = {
    open?: boolean;
    title?: string;
    subtitle?: string;
    description?: string;
    headerContent?: ReactNode;
    onClose: () => void;
    children: ReactNode;
    footer?: ReactNode;
    size?: PanelScrollModalSize;
    height?: PanelScrollModalHeight;
    zIndexClass?: string;
    overlayClassName?: string;
    panelClassName?: string;
    bodyClassName?: string;
    titleId?: string;
    showMobileHandle?: boolean;
    lockBodyScroll?: boolean;
};

export function PanelScrollModal({
    open = true,
    title,
    subtitle,
    description,
    headerContent,
    onClose,
    children,
    footer,
    size = 'lg',
    height = 'default',
    zIndexClass = 'z-[80]',
    overlayClassName,
    panelClassName,
    bodyClassName,
    titleId: titleIdProp,
    showMobileHandle = true,
    lockBodyScroll = true,
}: PanelScrollModalProps) {
    const generatedTitleId = useId();
    const titleId = titleIdProp ?? generatedTitleId;
    const labelledBy = title || headerContent ? titleId : undefined;

    const header = (
        <div className="flex shrink-0 items-start justify-between gap-3 border-b border-(--border) px-5 pb-4 pt-3 sm:pt-4">
            <div className="min-w-0 flex-1">
                {headerContent ?? (
                    <>
                        {title ? (
                            <h2 id={titleId} className="text-base font-semibold text-(--fg)">
                                {title}
                            </h2>
                        ) : null}
                        {subtitle ? (
                            <p className="mt-0.5 truncate text-xs text-(--fg-muted)">{subtitle}</p>
                        ) : null}
                        {description ? (
                            <p className="mt-1 text-sm leading-snug text-(--fg-secondary)">{description}</p>
                        ) : null}
                    </>
                )}
            </div>
            <button
                type="button"
                onClick={onClose}
                className="-mr-2 -mt-1.5 inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-button text-(--fg-muted) transition hover:bg-(--bg-subtle) hover:text-(--fg)"
                aria-label="Cerrar"
            >
                <IconX size={18} />
            </button>
        </div>
    );

    return (
        <PanelScrollFrame
            open={open}
            onClose={onClose}
            footer={footer}
            size={size}
            height={height}
            zIndexClass={zIndexClass}
            overlayClassName={overlayClassName}
            panelClassName={panelClassName}
            bodyClassName={bodyClassName}
            showMobileHandle={showMobileHandle}
            lockBodyScroll={lockBodyScroll}
            labelledBy={labelledBy}
            header={header}
        >
            {children}
        </PanelScrollFrame>
    );
}

export type PanelScrollShellProps = {
    open?: boolean;
    ariaLabel: string;
    onClose: () => void;
    children: ReactNode;
    size?: PanelScrollModalSize;
    height?: PanelScrollModalHeight;
    zIndexClass?: string;
    overlayClassName?: string;
    panelClassName?: string;
    showMobileHandle?: boolean;
    lockBodyScroll?: boolean;
    bodyClassName?: string;
    /** El hijo define header/scroll/footer internos (patrón Serenatas). */
    constrainContent?: boolean;
};

/** Modal sin cabecera fija: overlay + cuerpo con scroll o layout restringido. */
export function PanelScrollShell({
    open = true,
    ariaLabel,
    onClose,
    children,
    size = 'lg',
    height = 'default',
    zIndexClass = 'z-[80]',
    overlayClassName,
    panelClassName,
    showMobileHandle = true,
    lockBodyScroll = true,
    constrainContent = false,
    bodyClassName,
}: PanelScrollShellProps) {
    return (
        <PanelScrollFrame
            open={open}
            onClose={onClose}
            size={size}
            height={height}
            zIndexClass={zIndexClass}
            overlayClassName={overlayClassName}
            panelClassName={panelClassName}
            showMobileHandle={showMobileHandle}
            lockBodyScroll={lockBodyScroll}
            ariaLabel={ariaLabel}
            constrainContent={constrainContent}
            bodyClassName={bodyClassName}
        >
            {children}
        </PanelScrollFrame>
    );
}
