'use client';

import type { KeyboardEventHandler, MouseEventHandler, ReactNode } from 'react';
import { IconAlertCircle } from '@tabler/icons-react';
import { joinClasses } from '../shared/join-classes';

export type PanelBlockHeaderProps = {
    title: string;
    description?: ReactNode;
    actions?: ReactNode;
    className?: string;
};

export type PanelNoticeProps = {
    children: ReactNode;
    className?: string;
    tone?: 'neutral' | 'success' | 'warning' | 'error' | 'info';
};

export type PanelStatusBadgeProps = {
    label: string;
    tone?: 'neutral' | 'success' | 'warning' | 'danger' | 'info' | 'accent';
    variant?: 'soft' | 'solid';
    size?: 'xs' | 'sm';
    className?: string;
};

export type PanelChoiceCardProps = {
    children: ReactNode;
    onClick?: MouseEventHandler<HTMLButtonElement>;
    type?: 'button' | 'submit' | 'reset';
    disabled?: boolean;
    selected?: boolean;
    selectionMode?: 'toggle' | 'radio';
    tabIndex?: number;
    onKeyDown?: KeyboardEventHandler<HTMLButtonElement>;
    className?: string;
};

export type PanelSwitchProps = {
    checked: boolean;
    onChange: (next: boolean) => void;
    disabled?: boolean;
    className?: string;
    ariaLabel?: string;
    size?: 'sm' | 'md';
};

export function PanelBlockHeader(props: PanelBlockHeaderProps) {
    const { title, description, actions, className } = props;
    // "mb-0" significa que el contenedor ya separa: si se dejara la clase, anularía ese espacio.
    const spacing = className?.replace(/(^|\s)mb-0(?=\s|$)/g, ' ').trim();
    return (
        <div className={joinClasses(/(^|\s)mb-/.test(className ?? '') ? '' : 'mb-4', 'flex flex-wrap items-start justify-between gap-x-4 gap-y-3', spacing)}>
            <div className="min-w-0">
                <h2 className="text-sm font-semibold text-(--fg)">{title}</h2>
                {description ? <p className="text-xs mt-1 text-(--fg-muted)">{description}</p> : null}
            </div>
            {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
        </div>
    );
}

export function PanelNotice(props: PanelNoticeProps) {
    const { children, className, tone = 'neutral' } = props;
    const toneStyle = tone === 'success'
        ? { borderColor: 'var(--color-success-border)', background: 'var(--color-success-bg)', color: 'var(--color-success-text)' }
        : tone === 'warning'
            ? { borderColor: 'var(--color-warning-border)', background: 'var(--color-warning-bg)', color: 'var(--color-warning-text)' }
            : tone === 'error'
                ? { borderColor: 'var(--color-error-border)', background: 'var(--color-error-bg)', color: 'var(--color-error-text)' }
                : tone === 'info'
                    ? { borderColor: 'var(--color-info-border)', background: 'var(--color-info-bg)', color: 'var(--color-info-text)' }
                    : { borderColor: 'var(--border)', background: 'var(--surface)', color: 'var(--fg-secondary)' };
    return (
        <div className={joinClasses('rounded-card border px-4 py-3 text-sm', className)} style={toneStyle}>
            {children}
        </div>
    );
}

export function PanelStatusBadge(props: PanelStatusBadgeProps) {
    const { label, tone = 'neutral', variant = 'soft', size = 'xs', className } = props;
    const softTone = tone === 'success'
        ? { background: 'var(--color-success-bg, rgba(22,163,74,0.14))', color: 'var(--color-success-text, #166534)' }
        : tone === 'warning'
            ? { background: 'var(--color-warning-bg, rgba(234,179,8,0.18))', color: 'var(--color-warning-text, #92400e)' }
            : tone === 'danger'
                ? { background: 'var(--color-danger-bg, rgba(239,68,68,0.14))', color: 'var(--color-danger-text, #991b1b)' }
                : tone === 'info'
                    ? { background: 'var(--color-info-bg, rgba(59,130,246,0.14))', color: 'var(--color-info-text, #1d4ed8)' }
                    : tone === 'accent'
                        ? { background: 'color-mix(in srgb, var(--accent) 16%, transparent)', color: 'var(--accent-ink)' }
                        : { background: 'var(--bg-muted)', color: 'var(--fg-secondary)' };
    const solidTone = tone === 'success'
        ? { background: 'var(--color-success-solid)', color: '#ffffff' }
        : tone === 'warning'
            ? { background: 'var(--color-warning-solid)', color: '#ffffff' }
            : tone === 'danger'
                ? { background: 'var(--color-error-solid)', color: '#ffffff' }
                : tone === 'info'
                    ? { background: 'var(--color-info-solid)', color: '#ffffff' }
                    : tone === 'accent'
                        ? { background: 'var(--button-primary-bg)', color: 'var(--accent-contrast)' }
                        : { background: 'var(--fg-secondary)', color: 'var(--bg)' };
    return (
        <span
            className={joinClasses(
                'inline-flex shrink-0 items-center whitespace-nowrap rounded-full font-medium',
                size === 'sm' ? 'px-2.5 py-1 text-xs' : 'px-2 py-0.5 text-2xs',
                className,
            )}
            style={variant === 'solid' ? solidTone : softTone}
        >
            {label}
        </span>
    );
}

export function PanelChoiceCard(props: PanelChoiceCardProps) {
    const {
        children,
        onClick,
        type = 'button',
        disabled = false,
        selected = false,
        selectionMode = 'toggle',
        tabIndex,
        onKeyDown,
        className,
    } = props;
    return (
        <button
            type={type}
            onClick={onClick}
            disabled={disabled}
            role={selectionMode === 'radio' ? 'radio' : undefined}
            aria-checked={selectionMode === 'radio' ? selected : undefined}
            aria-pressed={selectionMode === 'toggle' ? selected : undefined}
            tabIndex={tabIndex}
            onKeyDown={onKeyDown}
            className={joinClasses(
                'rounded-card border p-4 text-left transition-[border-color,background,opacity,transform,box-shadow] duration-150 hover:-translate-y-0.5 motion-reduce:transition-none motion-reduce:hover:translate-y-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--focus-ring) disabled:cursor-not-allowed disabled:opacity-60 disabled:hover:translate-y-0',
                className,
            )}
            style={{
                borderColor: selected ? 'var(--signal, var(--accent))' : 'var(--border)',
                background: selected
                    ? 'color-mix(in srgb, var(--signal, var(--accent)) 14%, var(--surface))'
                    : 'var(--surface)',
                boxShadow: selected
                    ? '0 0 0 1px var(--signal, var(--accent)), var(--shadow-xs)'
                    : 'none',
            }}
        >
            {children}
        </button>
    );
}

export function PanelSwitch(props: PanelSwitchProps) {
    const { checked, onChange, disabled = false, className, ariaLabel, size = 'md' } = props;
    const dimensions = size === 'sm'
        ? { track: 'w-9 h-5', thumb: 'w-4 h-4', left: 2, right: 18 }
        : { track: 'w-10 h-6', thumb: 'w-5 h-5', left: 2, right: 18 };
    return (
        <button
            type="button"
            role="switch"
            aria-label={ariaLabel}
            aria-checked={checked}
            disabled={disabled}
            onClick={() => onChange(!checked)}
            className={joinClasses(
                'tap-target relative inline-flex items-center rounded-full transition-[background,opacity,transform] duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--focus-ring) disabled:cursor-not-allowed disabled:opacity-50',
                dimensions.track,
                className,
            )}
            style={{ background: checked ? 'var(--signal, var(--accent))' : 'var(--bg-muted)' }}
        >
            <span
                className={joinClasses('absolute top-1/2 -translate-y-1/2 rounded-full transition-[left,background] duration-150', dimensions.thumb)}
                style={{
                    background: checked ? 'var(--signal-contrast, var(--accent-contrast, #fff))' : 'var(--fg-muted)',
                    left: checked ? dimensions.right : dimensions.left,
                }}
            />
        </button>
    );
}

export type FormErrorProps = {
    children: ReactNode;
    className?: string;
};

export function FormError(props: FormErrorProps) {
    const { children, className } = props;
    return (
        <p className={joinClasses('text-xs flex items-center gap-1', className)} style={{ color: 'var(--color-error-text)' }}>
            <IconAlertCircle size={14} className="shrink-0" />
            {children}
        </p>
    );
}
