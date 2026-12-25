import { buildBusinessTabs, type PanelBusinessTab } from '@simple/ui/panel';

export type FansAccess = { edit: boolean; sell: boolean; money: boolean };

/** Qué puede hacer cada persona en la página que administra. */
export function fansAccess(role: string): FansAccess {
    return {
        edit: ['owner', 'manager', 'editor'].includes(role),
        sell: ['owner', 'manager', 'chatter'].includes(role),
        money: ['owner', 'manager', 'accounting'].includes(role),
    };
}

/** Mi negocio: tu página, cómo te pagan y quién te ayuda. */
export function studioBusinessTabs(access: FansAccess): PanelBusinessTab[] {
    return buildBusinessTabs({
        ...(access.edit ? { apariencia: '/studio?tab=page' } : {}),
        ...(access.money ? { configuraciones: '/studio?tab=page&s=pagos' } : {}),
        ...(access.edit ? { equipo: '/studio?tab=page&s=equipo' } : {}),
    });
}
