import { buildPanelNav, createPanelMatcher, type PanelSectionId, type PanelTreeItem } from '@simple/ui/panel';
import { accountTabs, businessTabs, financeTabs, promotionTabs } from '@/components/panel/panel-section-tabs';

export type PanelNavItem = PanelTreeItem;

/** Quien trabaja en un equipo atiende lo suyo; el negocio lo administra el dueño. */
const AGENT_SECTIONS = new Set<PanelSectionId>(['inicio', 'agenda', 'clientes', 'mensajes', 'mi-negocio', 'configuracion']);

/** Menú de Agenda. Nombres, íconos y orden vienen del árbol común de Simple. */
export function getPanelNavItems(
    clientsLabel = 'Clientes',
    accountRole?: string | null,
    isPersonalAccount = true,
): PanelNavItem[] {
    const isAgent = !isPersonalAccount && accountRole === 'agent';
    const items = buildPanelNav([
        { id: 'inicio', href: '/panel' },
        { id: 'agenda', href: '/panel/agenda' },
        { id: 'servicios', href: '/panel/mis-servicios' },
        { id: 'clientes', href: '/panel/clientes', label: clientsLabel },
        { id: 'mensajes', href: '/panel/mensajes' },
        { id: 'finanzas', href: '/panel/cobros' },
        { id: 'promocion', href: '/panel/publicidad' },
        { id: 'estadisticas', href: '/panel/analytics' },
        // Del negocio, quien trabaja en un equipo edita solo su página.
        { id: 'mi-negocio', href: isAgent ? '/panel/mi-pagina' : '/panel/configuracion' },
        { id: 'configuracion', href: '/panel/mi-cuenta' },
    ]);
    return isAgent ? items.filter((item) => AGENT_SECTIONS.has(item.id)) : items;
}

const hrefs = (tabs: Array<{ href: string }>) => tabs.map((tab) => tab.href);

export const isPanelNavActive = createPanelMatcher({
    '/panel': [],
    '/panel/agenda': [],
    '/panel/mis-servicios': [],
    '/panel/clientes': [],
    '/panel/mensajes': [],
    '/panel/cobros': hrefs(financeTabs),
    '/panel/publicidad': hrefs(promotionTabs),
    '/panel/analytics': [],
    '/panel/configuracion': hrefs(businessTabs),
    '/panel/mi-cuenta': hrefs(accountTabs),
});
