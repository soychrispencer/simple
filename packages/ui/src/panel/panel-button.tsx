'use client';

import type { CSSProperties } from 'react';
import { IconLoader2 } from '@tabler/icons-react';
import { joinClasses } from '../shared/join-classes';

export type PanelButtonProps = {
    children: React.ReactNode;
    onClick?: React.MouseEventHandler<HTMLButtonElement>;
    type?: 'button' | 'submit' | 'reset';
    disabled?: boolean;
    loading?: boolean;
    className?: string;
    style?: CSSProperties;
    size?: PanelButtonSize;
    variant?: PanelButtonVariant;
    ariaLabel?: string;
    /** Id del formulario que envía, cuando el botón queda fuera de él (pie de una ventana). */
    form?: string;
    /** Usar `ariaLabel`: así el compilador avisa en vez de descartarlo en silencio. */
    'aria-label'?: never;
};

type PanelButtonSize = 'sm' | 'md';

type PanelButtonVariant = 'primary' | 'secondary' | 'danger' | 'ghost' | 'accent' | 'success' | 'on-image';

export function PanelButton(props: PanelButtonProps) {
    const {
        children,
        onClick,
        type = 'button',
        disabled = false,
        loading = false,
        className,
        style,
        size = 'md',
        // El botón que envía un formulario es la acción principal.
        variant = type === 'submit' ? 'primary' : 'secondary',
        ariaLabel,
        form,
    } = props;

    return (
        <button
            type={type}
            form={form}
            onClick={onClick}
            disabled={disabled || loading}
            aria-label={ariaLabel}
            aria-busy={loading || undefined}
            className={getPanelButtonClassName({ size, variant, className })}
            style={style}
        >
            {loading ? (
                <>
                    <IconLoader2 aria-hidden="true" className="animate-spin motion-reduce:animate-none" size={16} />
                    <span className="sr-only">{children}</span>
                </>
            ) : children}
        </button>
    );
}

export function getPanelButtonClassName(props?: {
    size?: PanelButtonSize;
    variant?: PanelButtonVariant;
    className?: string;
}) {
    const sizeClass = props?.size === 'sm'
        ? 'h-9 px-3 text-sm'
        : 'h-10 px-4 text-sm';

    return joinClasses(
        'panel-button inline-flex items-center justify-center gap-2 border font-medium transition-[background,color,border-color,box-shadow,transform] duration-150 active:scale-[0.99] motion-reduce:transition-none motion-reduce:active:scale-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--focus-ring) disabled:cursor-not-allowed disabled:opacity-50 disabled:active:scale-100',
        `panel-button--${props?.variant ?? 'secondary'}`,
        sizeClass,
        props?.className,
    );
}
