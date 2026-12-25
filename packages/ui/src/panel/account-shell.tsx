'use client';

import { useContext, type ReactNode } from 'react';
import type { PanelSectionTabItem } from './panel-section-tabs.js';
import { PanelSettingsGroups, PanelSettingsShell } from './panel-settings-shell.js';
import { ACCOUNT_HELP_TAB, ACCOUNT_PLATFORMS_TAB } from './account-platforms.js';

export const DEFAULT_ACCOUNT_SECTION_TABS: PanelSectionTabItem[] = [
    { key: 'datos', label: 'Datos personales', href: '/panel/mi-cuenta' },
    { key: 'seguridad', label: 'Seguridad', href: '/panel/mi-cuenta/seguridad' },
    { key: 'notificaciones', label: 'Notificaciones', href: '/panel/mi-cuenta/notificaciones' },
    { key: 'ubicacion', label: 'Ubicación', href: '/panel/mi-cuenta/ubicacion' },
    { key: 'apariencia', label: 'Apariencia', href: '/panel/mi-cuenta/apariencia' },
    { key: 'integraciones', label: 'Integraciones', href: '/panel/mi-cuenta/integraciones' },
    { key: 'suscripcion', label: 'Suscripción', href: '/panel/mi-cuenta/suscripcion' },
];

export const MARKETPLACE_ACCOUNT_SAVED_TAB: PanelSectionTabItem = {
    key: 'guardados',
    label: 'Guardados',
    href: '/panel/mi-cuenta/guardados',
};

/** Inserta pestañas extra antes de una pestaña existente. */
export function buildAccountSectionTabs(
    insertBefore: PanelSectionTabItem['key'],
    extraTabs: PanelSectionTabItem[],
): PanelSectionTabItem[] {
    const index = DEFAULT_ACCOUNT_SECTION_TABS.findIndex((tab) => tab.key === insertBefore);
    if (index < 0 || extraTabs.length === 0) {
        return [...DEFAULT_ACCOUNT_SECTION_TABS];
    }
    return [
        ...DEFAULT_ACCOUNT_SECTION_TABS.slice(0, index),
        ...extraTabs,
        ...DEFAULT_ACCOUNT_SECTION_TABS.slice(index),
    ];
}

/** Secciones de Configuración en Autos y Propiedades. */
export const MARKETPLACE_ACCOUNT_SECTION_TABS = [
    ...buildAccountSectionTabs('integraciones', [MARKETPLACE_ACCOUNT_SAVED_TAB]),
    ACCOUNT_PLATFORMS_TAB,
    ACCOUNT_HELP_TAB,
];

export type PanelAccountShellProps = {
    activeKey: string;
    tabs?: PanelSectionTabItem[];
    description?: string;
    actions?: ReactNode;
    children: ReactNode;
    /** Cambia de sección sin salir de la página. */
    onTabChange?: (key: string) => void;
};

/** Las secciones de tu cuenta dentro de Configuración. */
export function PanelAccountShell({ activeKey, tabs = DEFAULT_ACCOUNT_SECTION_TABS, description, actions, children, onTabChange }: PanelAccountShellProps) {
    const groups = useContext(PanelSettingsGroups) ?? [{ label: 'Tu cuenta', items: tabs }];
    const select = onTabChange && ((key: string) => {
        if (!tabs.some((tab) => tab.key === key)) return false;
        onTabChange(key);
        return true;
    });
    return (
        <PanelSettingsShell groups={groups} activeKey={activeKey} description={description} actions={actions} onSelect={select}>
            {children}
        </PanelSettingsShell>
    );
}
