'use client';

import type { ComponentProps } from 'react';
import {
    PanelMiNegocioLoading,
    PanelMiNegocioShell,
} from '@simple/ui/panel';
import { AgendaBusinessPublishToggle } from '@/components/panel/agenda-business-publish-toggle';
import { availabilityTabs, myPageTabs, paymentsTabs, settingsTabs } from '@/components/panel/panel-section-tabs';

/** Grupo del panel al que pertenece la página: define sus pestañas y si muestra "Publicar". */
export type AgendaShellGroup = 'pagina' | 'disponibilidad' | 'configuracion' | 'cobros';

const GROUP_TABS = {
    pagina: myPageTabs,
    disponibilidad: availabilityTabs,
    configuracion: settingsTabs,
    cobros: paymentsTabs,
} as const;

type AgendaMiNegocioShellProps = Omit<ComponentProps<typeof PanelMiNegocioShell>, 'publishToggle' | 'tabs'> & {
    group?: AgendaShellGroup;
    tabs?: ComponentProps<typeof PanelMiNegocioShell>['tabs'];
    showPublishToggle?: boolean;
};

export function AgendaMiNegocioShell({ group = 'pagina', tabs, showPublishToggle, ...props }: AgendaMiNegocioShellProps) {
    const withToggle = showPublishToggle ?? group === 'pagina';
    return (
        <PanelMiNegocioShell
            {...props}
            tabs={tabs ?? GROUP_TABS[group]}
            publishToggle={withToggle ? <AgendaBusinessPublishToggle /> : undefined}
        />
    );
}

type AgendaMiNegocioLoadingProps = Omit<ComponentProps<typeof PanelMiNegocioLoading>, 'publishToggle' | 'tabs'> & {
    group?: AgendaShellGroup;
    tabs?: ComponentProps<typeof PanelMiNegocioLoading>['tabs'];
};

export function AgendaMiNegocioLoading({ group = 'pagina', tabs, ...props }: AgendaMiNegocioLoadingProps) {
    return (
        <PanelMiNegocioLoading
            {...props}
            tabs={tabs ?? GROUP_TABS[group]}
            publishToggle={group === 'pagina' ? <AgendaBusinessPublishToggle /> : undefined}
        />
    );
}
