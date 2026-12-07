'use client';

import type { ReactNode } from 'react';
import Link from 'next/link';
import { IconLoader2, IconLock, IconSparkles } from '@tabler/icons-react';
import { PanelCard } from '@simple/ui/panel';

export const fieldClassName = 'mt-1.5 min-h-11 w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3.5 py-2 text-sm text-fg outline-none focus:border-[var(--accent)] focus:ring-2 focus:ring-[var(--accent-subtle)] disabled:opacity-60';
export const actionClassName = 'inline-flex min-h-10 items-center justify-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3.5 text-sm font-semibold text-fg transition hover:bg-[var(--bg-subtle)] disabled:opacity-50';

/** Botón ✨ que propone un texto con IA para un campo. */
export function AiButton({ onClick, busy, disabled, reason, label = 'Proponer con IA' }: {
    onClick: () => void;
    busy?: boolean;
    disabled?: boolean;
    /** Por qué está desactivado; se muestra al pasar el mouse. */
    reason?: string | null;
    label?: string;
}) {
    return (
        <button
            type="button"
            onClick={onClick}
            disabled={disabled || busy}
            title={disabled && reason ? reason : undefined}
            className="inline-flex h-7 items-center gap-1 rounded-button px-2 text-xs font-semibold text-accent-ink transition hover:bg-(--accent-subtle) disabled:opacity-50"
        >
            {busy ? <IconLoader2 size={13} className="animate-spin" aria-hidden /> : <IconSparkles size={13} aria-hidden />}
            {busy ? 'Escribiendo…' : label}
        </button>
    );
}

export function TextField({ label, value, onChange, maxLength, rows, placeholder, hint, disabled, action, required }: {
    label: string;
    value: string;
    onChange: (value: string) => void;
    maxLength: number;
    rows?: number;
    placeholder?: string;
    hint?: ReactNode;
    disabled?: boolean;
    action?: ReactNode;
    required?: boolean;
}) {
    return (
        <label className="block text-sm font-medium text-fg">
            <span className="flex min-h-7 items-center justify-between gap-2">
                <span>{label}{required ? <span className="text-fg-muted"> *</span> : null}</span>
                <span className="flex items-center gap-2">
                    {action}
                    <span className="text-[11px] font-normal text-fg-muted">{value.length}/{maxLength}</span>
                </span>
            </span>
            {rows
                ? <textarea className={fieldClassName} value={value} maxLength={maxLength} rows={rows} placeholder={placeholder} disabled={disabled} onChange={(event) => onChange(event.target.value)} />
                : <input className={fieldClassName} value={value} maxLength={maxLength} placeholder={placeholder} disabled={disabled} onChange={(event) => onChange(event.target.value)} />}
            {hint ? <span className="mt-1 block text-xs font-normal text-fg-muted">{hint}</span> : null}
        </label>
    );
}

/** Bloque del editor: un título claro y lo que se edita debajo. */
export function EditorBlock({ id, title, description, badge, children, onFocus }: {
    id?: string;
    title: string;
    description?: ReactNode;
    badge?: ReactNode;
    children: ReactNode;
    onFocus?: () => void;
}) {
    return (
        <div id={id} className="scroll-mt-24" onFocusCapture={onFocus} onPointerDownCapture={onFocus}>
            <PanelCard size="lg" className="space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                        <h2 className="text-base font-semibold text-fg">{title}</h2>
                        {description ? <p className="mt-0.5 text-xs text-fg-muted">{description}</p> : null}
                    </div>
                    {badge}
                </div>
                {children}
            </PanelCard>
        </div>
    );
}

export function ProBadge() {
    return (
        <span className="inline-flex items-center gap-1 rounded-full bg-(--bg-subtle) px-2 py-0.5 text-[11px] font-semibold text-fg-secondary">
            <IconLock size={11} aria-hidden /> Pro
        </span>
    );
}

/** Lo que el plan Gratis no incluye: se ve, pero con candado. */
export function ProLockedBlock({ id, title, description, onFocus }: {
    id?: string;
    title: string;
    description: string;
    onFocus?: () => void;
}) {
    return (
        <EditorBlock id={id} title={title} description={description} badge={<ProBadge />} onFocus={onFocus}>
            <Link href="/panel/configuracion/plan" className="inline-flex text-sm font-semibold text-accent-ink hover:underline">
                Conocer Pro →
            </Link>
        </EditorBlock>
    );
}
