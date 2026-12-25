'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { createContext, type ReactNode } from 'react';
import { joinClasses } from '../shared/join-classes.js';
import { PanelPageHeader } from './panel-display.js';
import type { PanelSectionTabItem } from './panel-section-tabs.js';

export type PanelSettingsGroup = {
    /** «Tu negocio», «Tu cuenta»… */
    label: string;
    items: PanelSectionTabItem[];
};

/**
 * Bloques de Configuración de la app. Los entrega el marco del panel, así cada página de tu negocio
 * o de tu cuenta muestra la misma lista completa.
 */
export const PanelSettingsGroups = createContext<PanelSettingsGroup[] | null>(null);

export type PanelSettingsShellProps = {
    groups: PanelSettingsGroup[];
    activeKey: string;
    /** Título de la página completa. */
    title?: string;
    /** Descripción de la sección abierta (bajo su nombre). */
    description?: ReactNode;
    actions?: ReactNode;
    children: ReactNode;
    className?: string;
    /** Cambia de sección sin salir de la página. Devuelve `false` si esa sección está en otra página. */
    onSelect?: (key: string) => boolean | void;
};

/**
 * Una sola puerta para todos los ajustes: bloques (negocio, cuenta…) con su lista de secciones.
 * Escritorio: lista agrupada a la izquierda. Celular: selector con los mismos grupos.
 */
export function PanelSettingsShell({
    groups,
    activeKey,
    title = 'Configuración',
    description,
    actions,
    children,
    className,
    onSelect,
}: PanelSettingsShellProps) {
    const router = useRouter();
    const activeGroup = groups.find((group) => group.items.some((item) => item.key === activeKey));
    const activeItem = activeGroup?.items.find((item) => item.key === activeKey);

    return (
        <div className={joinClasses('container-app panel-page py-4 lg:pt-0 lg:pb-8 min-w-0', className)}>
            <PanelPageHeader title={title} actions={actions} />

            <div className="grid grid-cols-1 min-w-0 gap-6 lg:grid-cols-[220px_minmax(0,1fr)] lg:gap-8">
                <div className="lg:hidden">
                    <label htmlFor="panel-settings-shell-seccion" className="mb-1.5 block text-2xs font-semibold uppercase tracking-[0.08em] text-(--fg-muted)">
                        Sección
                    </label>
                    <select id="panel-settings-shell-seccion"
                        className="form-input w-full"
                        value={activeKey}
                        onChange={(event) => {
                            const next = groups.flatMap((group) => group.items).find((item) => item.key === event.target.value);
                            if (!next || next.disabled) return;
                            if (!onSelect || onSelect(next.key) === false) router.push(next.href);
                        }}
                    >
                        {groups.map((group) => (
                            <optgroup key={group.label} label={group.label}>
                                {group.items.map((item) => (
                                    <option key={item.key} value={item.key} disabled={item.disabled}>
                                        {item.label}
                                    </option>
                                ))}
                            </optgroup>
                        ))}
                    </select>
                </div>

                <nav aria-label={title} className="hidden lg:block">
                    <div className="sticky top-4 space-y-5">
                        {groups.map((group) => (
                            <div key={group.label} className="space-y-1">
                                <p className="px-3 pb-1 text-2xs font-semibold uppercase tracking-[0.14em] text-(--fg-muted)">
                                    {group.label}
                                </p>
                                {group.items.map((item) => {
                                    const active = item.key === activeKey;
                                    return (
                                        <Link
                                            key={item.key}
                                            href={item.href}
                                            scroll={false}
                                            onClick={onSelect ? (event) => { if (onSelect(item.key) !== false) event.preventDefault(); } : undefined}
                                            aria-current={active ? 'page' : undefined}
                                            className={`flex h-9 items-center rounded-lg px-3 text-sm transition-colors hover:bg-(--bg-subtle) ${active ? 'bg-(--bg-subtle) text-(--fg) font-semibold' : 'text-(--fg-secondary) font-medium'}`}
                                        >
                                            {item.label}
                                        </Link>
                                    );
                                })}
                            </div>
                        ))}
                    </div>
                </nav>

                <section className="min-w-0 space-y-6">
                    {activeItem ? (
                        <div>
                            {activeGroup ? (
                                <p className="text-2xs font-semibold uppercase tracking-[0.08em] text-(--fg-muted)">
                                    {activeGroup.label}
                                </p>
                            ) : null}
                            <h2 className="mt-0.5 text-lg font-semibold text-(--fg)">{activeItem.label}</h2>
                            {description ? (
                                <p className="mt-1 text-sm text-(--fg-muted)">{description}</p>
                            ) : null}
                        </div>
                    ) : null}
                    {children}
                </section>
            </div>
        </div>
    );
}
