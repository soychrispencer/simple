'use client';

import React, { createContext, useContext, useId, type MouseEventHandler, type ReactNode } from 'react';
import { IconRefresh, IconUser } from '@tabler/icons-react';
import { joinClasses } from '../shared/join-classes';
import { PanelCard } from './panel-card.js';
import { PanelHelpTip } from './panel-help-tip.js';
import { panelSectionSlotRef } from './panel-section-action.js';
import { PanelSectionBar } from './panel-section-bar.js';

export type PanelSummaryRowProps = {
    label: string;
    value: ReactNode;
    valueClassName?: string;
};

export type PanelSummaryCardProps = {
    eyebrow?: string;
    title: ReactNode;
    rows?: PanelSummaryRowProps[];
    children?: ReactNode;
    className?: string;
};

export type PanelListProps = {
    children: ReactNode;
    className?: string;
};

export type PanelListHeaderProps = {
    children: ReactNode;
    className?: string;
};

export type PanelListRowProps = {
    children: ReactNode;
    className?: string;
    divider?: boolean;
    tone?: 'surface' | 'subtle';
    hoverTone?: 'none' | 'subtle' | 'muted';
};

export type PanelIconButtonProps = {
    children: ReactNode;
    label: string;
    onClick?: MouseEventHandler<HTMLButtonElement>;
    type?: 'button' | 'submit' | 'reset';
    disabled?: boolean;
    className?: string;
    size?: 'sm' | 'md';
    variant?: 'ghost' | 'soft' | 'inverse' | 'overlay';
};

export type PanelAccountProfileCardProps = {
    name?: string;
    email?: string;
    role?: string;
    subtitle?: string;
    className?: string;
};

export type PanelFieldProps = {
    label: string;
    hint?: string;
    /** Explicación más larga con un ejemplo, detrás de un «?». */
    help?: ReactNode;
    required?: boolean;
    icon?: ReactNode;
    children: ReactNode;
    className?: string;
};

export type PanelPageHeaderProps = {
    /** Vuelve a pedir los datos: un botón redondo junto al título. */
    onRefresh?: () => void;
    refreshing?: boolean;
    title: string;
    description?: ReactNode;
    /** Pestañas, buscador o filtros de la sección: a la izquierda de su fila, bajo el título. */
    filters?: ReactNode;
    /** Botones propios de la sección: a la derecha de esa misma fila. Van en blanco; el negro es el de la app. */
    actions?: ReactNode;
    backHref?: string;
    /** A dónde vuelve `backHref`. */
    backLabel?: string;
    className?: string;
    /** `public`: título grande de las páginas abiertas. `bar`: título chico dentro de una barra. */
    size?: 'panel' | 'public' | 'bar';
    /** Nivel del título: `h2` cuando la pantalla ya tiene un título principal. */
    as?: 'h1' | 'h2';
};

export type PanelActionsProps = {
    left?: ReactNode;
    right?: ReactNode;
    className?: string;
    rightClassName?: string;
};

export type PanelStatCardProps = {
    label: string;
    value: ReactNode;
    meta?: ReactNode;
    icon?: ReactNode;
    accent?: boolean;
    trend?: {
        label: string;
        tone?: 'positive' | 'negative' | 'neutral';
    };
};

export type PanelEmptyStateProps = {
    /** null = solo la descripción */
    title?: string | null;
    description: React.ReactNode;
    action?: ReactNode;
    illustration?: ReactNode;
    className?: string;
};

export function PanelSummaryCard(props: PanelSummaryCardProps) {
    const { eyebrow, title, rows, children, className } = props;

    return (
        <div className={joinClasses('rounded-card border p-4', className, 'border-(--border) bg-(--bg)')}>
            {eyebrow ? (
                <p className="text-xs uppercase tracking-[0.16em] text-(--fg-muted)">
                    {eyebrow}
                </p>
            ) : null}
            <div className={eyebrow ? 'mt-2' : ''}>
                <p className="text-lg font-semibold text-(--fg)">
                    {title}
                </p>
            </div>
            {rows && rows.length > 0 ? (
                <div className="space-y-2 mt-3 text-sm text-(--fg-secondary)">
                    {rows.map((row, index) => (
                        <div key={`${String(row.label)}-${index}`} className="flex items-start justify-between gap-3">
                            <span className="text-(--fg-muted)">{row.label}</span>
                            <span className={joinClasses('text-right', row.valueClassName, 'text-(--fg-secondary)')}>
                                {row.value}
                            </span>
                        </div>
                    ))}
                </div>
            ) : null}
            {children ? <div className="mt-3">{children}</div> : null}
        </div>
    );
}

export function PanelList(props: PanelListProps) {
    const { children, className } = props;

    return (
        <div
            className={joinClasses('panel-list rounded-card border overflow-hidden', className, 'border-(--border) bg-(--surface)')}
        >
            {children}
        </div>
    );
}

export function PanelListHeader(props: PanelListHeaderProps) {
    const { children, className } = props;

    return (
        <div
            className={joinClasses('hidden md:grid border-b border-(--border) px-4 py-3 text-sm text-(--fg-muted)', className)}
        >
            {children}
        </div>
    );
}

export function PanelListRow(props: PanelListRowProps) {
    const {
        children,
        className,
        divider = true,
        tone = 'surface',
        hoverTone = 'subtle',
    } = props;

    return (
        <div
            className={joinClasses(
                'panel-list-row',
                tone === 'subtle' && 'panel-list-row--subtle',
                hoverTone !== 'none' && `panel-list-row--hover-${hoverTone}`,
                divider && 'panel-list-row--divided',
                className,
            )}
        >
            {children}
        </div>
    );
}

export function PanelIconButton(props: PanelIconButtonProps) {
    const {
        children,
        label,
        onClick,
        type = 'button',
        disabled = false,
        className,
        size = 'sm',
        variant = 'ghost',
    } = props;

    const sizeClass = size === 'md' ? 'h-9 w-9' : 'h-8 w-8';

    return (
        <button
            type={type}
            aria-label={label}
            onClick={onClick}
            disabled={disabled}
            className={joinClasses(
                'tap-target rounded-button flex items-center justify-center shrink-0 transition-[background,color,opacity,transform] duration-150 hover:opacity-90 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--focus-ring) disabled:cursor-not-allowed disabled:opacity-50 disabled:active:scale-100',
                `panel-icon-button--${variant}`,
                sizeClass,
                className,
            )}
        >
            {children}
        </button>
    );
}

const PanelHeaderTabsContext = createContext<ReactNode>(null);

/** Pestañas de la sección: el título de la página las muestra debajo, en todas las apps igual. */
export function PanelHeaderTabs({ tabs, children }: { tabs: ReactNode; children: ReactNode }) {
    return <PanelHeaderTabsContext.Provider value={tabs}>{children}</PanelHeaderTabsContext.Provider>;
}

/** Las pestañas de la sección, para el encabezado de la página. */
export function usePanelHeaderTabs(): ReactNode {
    return useContext(PanelHeaderTabsContext);
}

/** Título de una página. Arriba queda solo el título; lo propio de la sección va en la fila de abajo. */
export function PanelPageHeader(props: PanelPageHeaderProps) {
    const sectionTabs = usePanelHeaderTabs();
    const { title, description, filters, actions, backHref, backLabel = 'Configuración', className, as: Heading = 'h1', size, onRefresh, refreshing = false } = props;
    const heading = size === 'bar' ? 'text-base font-semibold' : size === 'public' ? 'type-public-title' : Heading === 'h2' ? 'type-section-title' : 'type-page-title';
    const isPage = Heading === 'h1' && size !== 'bar';
    const tabs = isPage ? sectionTabs : null;
    const main = filters ?? tabs;

    const titleNode = <Heading className={`${heading} text-(--fg)`}>{title}</Heading>;
    const text = description ? <p className="text-sm break-words text-(--fg-muted)">{description}</p> : null;

    return (
        <div className={joinClasses('mb-5', className)}>
            {backHref ? (
                <a
                    href={backHref}
                    className="inline-flex items-center gap-1 text-xs font-medium mb-3 transition-colors text-(--fg-muted) hover:text-(--fg)"
                >
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M15 18l-6-6 6-6"/></svg>
                    {backLabel}
                </a>
            ) : null}
            {isPage ? (
                <>
                    <div className="panel-title-row">
                        {onRefresh ? (
                            <div className="flex items-center justify-between gap-3 lg:justify-start">
                                {titleNode}
                                <button type="button" className="simple-round shrink-0" aria-label="Actualizar" disabled={refreshing} onClick={onRefresh}>
                                    <IconRefresh size={22} aria-hidden className={refreshing ? 'animate-spin motion-reduce:animate-none' : ''} />
                                </button>
                            </div>
                        ) : titleNode}
                        {main && text ? <div className="mt-2">{text}</div> : null}
                    </div>
                    {filters && tabs ? <div className="mt-5">{tabs}</div> : null}
                    <PanelSectionBar className={main || !text ? 'mt-5' : 'mt-2'} actions={actions} actionsRef={panelSectionSlotRef}>{main ?? text}</PanelSectionBar>
                </>
            ) : (
                <PanelSectionBar actions={actions}><div>{titleNode}{text ? <div className="mt-2">{text}</div> : null}</div></PanelSectionBar>
            )}
        </div>
    );
}

export function PanelAccountProfileCard(props: PanelAccountProfileCardProps) {
    const {
        name = 'Usuario Simple',
        email = 'Sin correo',
        role,
        subtitle,
        className,
    } = props;

    return (
        <PanelCard className={joinClasses('space-y-4', className)} size="md">
            <div className="flex items-center gap-4">
                <div
                    className="w-16 h-16 rounded-full flex items-center justify-center shrink-0 bg-(--accent-subtle) text-(--accent-ink)"
                >
                    <IconUser size={24} />
                </div>
                <div className="min-w-0">
                    <p className="text-sm font-semibold text-(--fg)">{name}</p>
                    <p className="text-sm text-(--fg-muted)">{email}</p>
                    {role ? (
                        <p className="text-xs uppercase tracking-[0.16em] mt-1 text-(--fg-muted)">
                            {role}
                        </p>
                    ) : null}
                </div>
            </div>
            {subtitle ? (
                <p className="text-sm text-(--fg-secondary)">{subtitle}</p>
            ) : null}
        </PanelCard>
    );
}

export function PanelField(props: PanelFieldProps) {
    const { label, hint, help, required, icon, children, className } = props;
    const fieldId = useId();
    return (
        <div className={joinClasses('flex flex-col gap-1.5', className)}>
            <label htmlFor={fieldId} className="inline-flex items-center gap-1.5 text-xs font-medium text-(--fg-muted)">
                {icon ? <span className="inline-flex shrink-0 text-(--fg-muted)" aria-hidden>{icon}</span> : null}
                <span>
                    {label}
                    {required ? <span className="ml-0.5 text-(--color-error)">*</span> : null}
                </span>
                {help ? <PanelHelpTip label={label}>{help}</PanelHelpTip> : null}
            </label>
            {React.isValidElement(children)
                ? React.cloneElement(children as React.ReactElement<Record<string, unknown>>, { id: fieldId })
                : children}
            {hint ? <p className="text-xs text-(--fg-muted)">{hint}</p> : null}
        </div>
    );
}

export function PanelActions(props: PanelActionsProps) {
    const { left, right, className, rightClassName } = props;

    return (
        <div className={joinClasses('mt-5 flex items-center justify-between gap-3 flex-wrap', className)}>
            <div className="flex items-center gap-2 flex-wrap">
                {left}
            </div>
            <div className={joinClasses('flex items-center gap-2 flex-wrap justify-end', rightClassName)}>
                {right}
            </div>
        </div>
    );
}

export function PanelStatCard(props: PanelStatCardProps) {
    const { label, value, meta, accent = false, trend } = props;

    return (
        <div className={joinClasses('simple-stat', accent && 'simple-stat--signal')}>
            <p className="simple-stat__value">{value}</p>
            <p className="simple-stat__label">{label}</p>
            {meta ? <p className="simple-stat__label">{meta}</p> : null}
            {trend ? <span className={`mt-1 inline-flex items-center self-start rounded-full px-2 py-1 text-2xs font-medium panel-stat-trend--${accent ? 'accent' : trend.tone ?? 'neutral'}`}>{trend.label}</span> : null}
        </div>
    );
}

export function PanelEmptyState(props: PanelEmptyStateProps) {
    const { title = 'Sin resultados', description, action, illustration, className } = props;

    return (
        <div className={joinClasses('panel-empty-state', className)}>
            {illustration ? <div aria-hidden="true" className="mb-3 flex justify-center">{illustration}</div> : null}
            {title ? <p className="text-base font-semibold text-(--fg)">{title}</p> : null}
            <p className={joinClasses('text-sm text-(--fg-secondary)', title ? 'mx-auto mt-1.5 max-w-md' : undefined)}>{description}</p>
            {action ? <div className="mt-4 flex items-center justify-center">{action}</div> : null}
        </div>
    );
}
