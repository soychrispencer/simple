'use client';

import type { PanelAccountTab } from '@simple/ui/panel';
import { useResto } from '@/components/resto-context';
import { accountTabs } from '@/lib/navigation';

/** Las secciones de Configuración que ve esta persona. */
export function useRestoAccountTabs(): PanelAccountTab[] {
    const { activeLocation, can } = useResto();
    return accountTabs(activeLocation?.flags ?? {}, can('location:manage'));
}
