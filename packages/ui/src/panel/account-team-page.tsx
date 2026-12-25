'use client';

import type { ComponentProps } from 'react';
import { AccountTeamManager } from './account-team-manager.js';
import { MARKETPLACE_BUSINESS_TABS } from './business-tabs.js';
import { PanelMiNegocioShell } from './panel-mi-negocio-shell.js';

/** Mi negocio → Equipo en Autos y Propiedades. Con una invitación o sin sesión se ve sola, sin las demás secciones. */
export function MarketplaceTeamPage(props: Omit<ComponentProps<typeof AccountTeamManager>, 'embedded'>) {
    if (props.invitationToken || !props.user) return <AccountTeamManager {...props} />;
    return (
        <PanelMiNegocioShell activeKey="equipo" tabs={MARKETPLACE_BUSINESS_TABS} description="Quién trabaja contigo y qué puede hacer.">
            <AccountTeamManager {...props} embedded />
        </PanelMiNegocioShell>
    );
}
