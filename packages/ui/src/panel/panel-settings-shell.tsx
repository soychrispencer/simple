'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import type { ReactNode } from 'react';
import { joinClasses } from '../shared/join-classes.js';
import { PanelPageHeader } from './panel-display.js';
import { panelSectionSlotRef } from './panel-section-action.js';
import { PanelSectionBar } from './panel-section-bar.js';
import type { PanelSectionTabItem } from './panel-section-tabs.js';

export type PanelSettingsShellProps = {
    /** «Mi negocio» o «Configuración». */
    title: string;
    items: PanelSectionTabItem[];
    activeKey: string;
    /** Descripción de la sección abierta (bajo su nombre). */
    description?: ReactNode;
    actions?: ReactNode;
    children: ReactNode;
    className?: string;
    /** Cambia de sección sin salir de la página. */
    onSelect?: (key: string) => void;
};

/**
 * Mi negocio y Configuración por dentro, iguales en todas las apps.
 * Escritorio: lista de secciones a la izquierda. Celular: selector con las mismas. Con una sola, no hay lista.
 */
export function PanelSettingsShell({ title, items, activeKey, description, actions, children, className, onSelect }: PanelSettingsShellProps) {
    const router = useRouter();
    const activeItem = items.find((item) => item.key === activeKey);
    const hasList = items.length > 1;

    return (
        <div className={joinClasses('container-app panel-page py-4 lg:pt-0 lg:pb-8 min-w-0', className)}>
            <PanelPageHeader title={title} description={hasList ? undefined : description} actions={hasList ? undefined : actions} />

            <div className={joinClasses('grid grid-cols-1 min-w-0 gap-6 lg:gap-8', hasList && 'lg:grid-cols-[200px_minmax(0,1fr)]')}>
                {hasList ? (
                    <>
                        <div className="lg:hidden">
                            <label htmlFor="panel-settings-shell-seccion" className="mb-1.5 block text-2xs font-semibold uppercase tracking-[0.08em] text-(--fg-muted)">
                                Sección
                            </label>
                            <select
                                id="panel-settings-shell-seccion"
                                className="form-input w-full"
                                value={activeKey}
                                onChange={(event) => {
                                    const next = items.find((item) => item.key === event.target.value);
                                    if (!next || next.disabled) return;
                                    if (onSelect) onSelect(next.key);
                                    else router.push(next.href);
                                }}
                            >
                                {items.map((item) => (
                                    <option key={item.key} value={item.key} disabled={item.disabled}>{item.label}</option>
                                ))}
                            </select>
                        </div>

                        <nav aria-label={title} className="hidden lg:block">
                            <div className="sticky top-4 space-y-1">
                                {items.map((item) => {
                                    const active = item.key === activeKey;
                                    return (
                                        <Link
                                            key={item.key}
                                            href={item.href}
                                            scroll={false}
                                            onClick={onSelect ? (event) => { event.preventDefault(); onSelect(item.key); } : undefined}
                                            aria-current={active ? 'page' : undefined}
                                            className={`flex h-10 items-center rounded-button px-4 text-sm transition-colors hover:bg-(--surface) ${active ? 'bg-(--surface) text-(--fg) font-semibold' : 'text-(--fg-secondary) font-medium'}`}
                                        >
                                            {item.label}
                                        </Link>
                                    );
                                })}
                            </div>
                        </nav>
                    </>
                ) : null}

                <section className="min-w-0 space-y-6">
                    {hasList ? (
                        <PanelSectionBar actions={actions} actionsRef={panelSectionSlotRef}>
                            {activeItem ? (
                                <div>
                                    <h2 className="text-lg font-semibold text-(--fg)">{activeItem.label}</h2>
                                    {description ? <p className="mt-1 text-sm text-(--fg-muted)">{description}</p> : null}
                                </div>
                            ) : null}
                        </PanelSectionBar>
                    ) : null}
                    {children}
                </section>
            </div>
        </div>
    );
}
