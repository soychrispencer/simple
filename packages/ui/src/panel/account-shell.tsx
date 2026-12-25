'use client';

import type { ReactNode } from 'react';
import { ACCOUNT_APPEARANCE_PAGE, ACCOUNT_LOCATION_PAGE, ACCOUNT_SECURITY_PAGE } from './account-copy.js';
import { ACCOUNT_HELP_PAGE, ACCOUNT_PLATFORMS_PAGE } from './account-platforms.js';
import { buildAccountTabs } from './panel-tree.js';
import type { PanelSectionTabItem } from './panel-section-tabs.js';
import { PanelSettingsShell } from './panel-settings-shell.js';

/** Configuración en Autos y Propiedades. */
export const MARKETPLACE_ACCOUNT_SECTION_TABS = buildAccountTabs({
    ubicacion: '/panel/mi-cuenta/ubicacion',
    guardados: '/panel/mi-cuenta/guardados',
    integraciones: '/panel/mi-cuenta/integraciones',
    plan: '/panel/mi-cuenta/suscripcion',
});

/** Lo que se lee bajo el título de cada sección común; la app puede poner el suyo. */
export const ACCOUNT_SECTION_DESCRIPTIONS: Partial<Record<string, string>> = {
    datos: 'Tu nombre, foto y contacto. Son los mismos en todas las apps de Simple.',
    seguridad: ACCOUNT_SECURITY_PAGE.description,
    notificaciones: 'Cómo te avisamos de las novedades de tu cuenta.',
    ubicacion: ACCOUNT_LOCATION_PAGE.description,
    apariencia: ACCOUNT_APPEARANCE_PAGE.description,
    plataformas: ACCOUNT_PLATFORMS_PAGE.description,
    ayuda: ACCOUNT_HELP_PAGE.description,
};

export type PanelAccountShellProps = {
    activeKey: string;
    tabs: PanelSectionTabItem[];
    description?: ReactNode;
    actions?: ReactNode;
    children: ReactNode;
    /** Cambia de sección sin salir de la página. */
    onTabChange?: (key: string) => void;
};

/** Configuración: todo lo de tu cuenta, igual en todas las apps. */
export function PanelAccountShell({ activeKey, tabs, description, actions, children, onTabChange }: PanelAccountShellProps) {
    return (
        <PanelSettingsShell title="Configuración" items={tabs} activeKey={activeKey} description={description ?? ACCOUNT_SECTION_DESCRIPTIONS[activeKey]} actions={actions} onSelect={onTabChange}>
            {children}
        </PanelSettingsShell>
    );
}
