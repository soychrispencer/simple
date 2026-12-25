'use client';

import type { ReactNode } from 'react';
import type { PanelSectionTabItem } from './panel-section-tabs.js';
import { PanelSettingsShell } from './panel-settings-shell.js';
import { ACCOUNT_HELP_TAB, ACCOUNT_PLATFORMS_TAB } from './account-platforms.js';

export { MARKETPLACE_PUBLIC_PROFILE_BUSINESS_TABS } from './business-tabs.js';

export const DEFAULT_ACCOUNT_SECTION_TABS: PanelSectionTabItem[] = [
    { key: 'datos', label: 'Datos personales', href: '/panel/mi-cuenta' },
    { key: 'ubicacion', label: 'Ubicación', href: '/panel/mi-cuenta/ubicacion' },
    { key: 'notificaciones', label: 'Notificaciones', href: '/panel/mi-cuenta/notificaciones' },
    { key: 'apariencia', label: 'Apariencia', href: '/panel/mi-cuenta/apariencia' },
    { key: 'integraciones', label: 'Integraciones', href: '/panel/mi-cuenta/integraciones' },
    { key: 'suscripcion', label: 'Suscripción', href: '/panel/mi-cuenta/suscripcion' },
    { key: 'seguridad', label: 'Seguridad', href: '/panel/mi-cuenta/seguridad' },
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

/** Configuración en las apps donde solo reúne tu cuenta: la misma pantalla que en las demás. */
export function PanelAccountShell({ activeKey, tabs = DEFAULT_ACCOUNT_SECTION_TABS, description, actions, children, onTabChange }: PanelAccountShellProps) {
    return (
        <PanelSettingsShell groups={[{ label: 'Tu cuenta', items: tabs }]} activeKey={activeKey} description={description} actions={actions} onSelect={onTabChange}>
            {children}
        </PanelSettingsShell>
    );
}
