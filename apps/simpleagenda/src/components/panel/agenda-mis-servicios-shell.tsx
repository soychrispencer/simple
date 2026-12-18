'use client';

import type { ComponentProps, ReactNode } from 'react';
import {
    PanelMiNegocioLoading,
    PanelMiNegocioShell,
} from '@simple/ui/panel';
import { availabilityTabs } from '@/components/panel/panel-section-tabs';

type ShellProps = Omit<ComponentProps<typeof PanelMiNegocioShell>, 'publishToggle' | 'tabs' | 'activeKey'> & {
    activeKey?: string;
    headerActions?: ReactNode;
};

/** Servicios y horarios comparten sección en el sidebar; sus pestañas principales viven aquí. */
export function AgendaMisServiciosShell({ activeKey = 'servicios', ...props }: ShellProps) {
    return <PanelMiNegocioShell {...props} activeKey={activeKey} tabs={availabilityTabs} />;
}

type LoadingProps = Omit<ComponentProps<typeof PanelMiNegocioLoading>, 'publishToggle' | 'tabs' | 'activeKey'> & {
    activeKey?: string;
};

export function AgendaMisServiciosLoading({ activeKey = 'servicios', ...props }: LoadingProps) {
    return <PanelMiNegocioLoading {...props} activeKey={activeKey} tabs={availabilityTabs} />;
}
