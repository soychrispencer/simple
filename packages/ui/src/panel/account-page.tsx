'use client';

import type { ReactNode } from 'react';
import { getSimpleAppBrand, type SimpleAppId } from '@simple/config';
import { AccountThemePreferenceSection } from '../theme/account-theme-preference-section.js';
import { PanelAccountLocationContent } from './account-location-content.js';
import { PanelAccountPersonalDataSection } from './account-personal-data-section.js';
import { PanelAccountPersonalNotificationsConnected } from './account-personal-notifications-connected.js';
import { PanelAccountHelp, PanelAccountPlatforms } from './account-platforms.js';
import { PanelAccountShell } from './account-shell.js';
import { bindAccountProfileSection, type BindAccountProfileSectionInput } from './bind-account-profile-section.js';
import type { PanelAccountKey, PanelAccountTab } from './panel-tree.js';

const COMMON_KEYS = ['datos', 'seguridad', 'notificaciones', 'ubicacion', 'apariencia', 'plataformas', 'ayuda'] as const satisfies readonly PanelAccountKey[];
type CommonKey = (typeof COMMON_KEYS)[number];

/** Direcciones antiguas que siguen funcionando. */
const ALIASES: Record<string, CommonKey> = { preferencias: 'apariencia', timezone: 'ubicacion', direcciones: 'ubicacion' };

export type PanelAccountPageProps = {
    appId: SimpleAppId;
    /** Lo que viene después de `/panel/mi-cuenta/`; vacío abre tus datos. */
    section?: string;
    tabs: PanelAccountTab[];
    auth: Pick<BindAccountProfileSectionInput, 'user' | 'refreshSession' | 'logout' | 'requireAuth'>;
    /** Texto propio de la app bajo el título de una sección. */
    descriptions?: Partial<Record<CommonKey, string>>;
};

/** Las secciones de cuenta que son iguales en todas las apps: una sola página para todas. */
export function PanelAccountPage({ appId, section, tabs, auth, descriptions }: PanelAccountPageProps) {
    const wanted = (section ? ALIASES[section] ?? section : 'datos') as CommonKey;
    const key: CommonKey = COMMON_KEYS.includes(wanted) && tabs.some((tab) => tab.key === wanted) ? wanted : 'datos';
    const appLabel = getSimpleAppBrand(appId).name;

    let content: ReactNode;
    if (key === 'notificaciones') content = <PanelAccountPersonalNotificationsConnected appLabel={appLabel} />;
    else if (key === 'ubicacion') content = <PanelAccountLocationContent user={auth.user} appLabel={appLabel} onSaved={auth.refreshSession} onUnauthorized={auth.requireAuth} />;
    else if (key === 'apariencia') content = <AccountThemePreferenceSection />;
    else if (key === 'plataformas') content = <PanelAccountPlatforms current={appId.replace('simple', '')} />;
    else if (key === 'ayuda') content = <PanelAccountHelp appLabel={appLabel} />;
    else content = <PanelAccountPersonalDataSection {...bindAccountProfileSection({ ...auth, appLabel, activeSection: key === 'seguridad' ? 'security' : 'personal' })} />;

    return (
        <PanelAccountShell activeKey={key} tabs={tabs} description={descriptions?.[key]}>
            <div className="grid min-w-0 gap-6">{content}</div>
        </PanelAccountShell>
    );
}
