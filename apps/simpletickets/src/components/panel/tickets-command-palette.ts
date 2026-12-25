import {
    panelNavCommands,
    panelTabCommands,
    type PanelCommandItem,
    type PanelCommandPaletteProps,
    type PanelTreeItem,
} from '@simple/ui/panel';
import { fetchTicketsOverview, type OrganizerOverviewResponse } from '@/lib/tickets-api';
import { accountTabs, businessTabs, financeTabs } from '@/components/panel/panel-section-tabs';

const KEYWORDS: Record<string, string> = {
    ordenes: 'ventas pagos ordenes entradas',
    devoluciones: 'reembolsos',
    integraciones: 'api key webhooks conexiones',
};

export function buildTicketsCommandItems(navItems: PanelTreeItem[]): PanelCommandItem[] {
    return [
        ...panelNavCommands(navItems),
        {
            id: 'nuevo-evento',
            label: 'Nuevo evento',
            href: '/panel/eventos/nuevo',
            group: 'Acciones',
            keywords: 'publicar concierto entrada',
        },
        {
            id: 'abrir-scanner',
            label: 'Escanear en la puerta',
            href: '/panel/accesos',
            group: 'Acciones',
            keywords: 'qr validar puerta camara',
        },
        ...panelTabCommands('Finanzas', financeTabs, KEYWORDS),
        ...panelTabCommands('Mi negocio', businessTabs, KEYWORDS),
        ...panelTabCommands('Configuración', accountTabs, KEYWORDS),
    ];
}

export function createTicketsEventSearch(): NonNullable<PanelCommandPaletteProps['search']> {
    let cache: { at: number; events: OrganizerOverviewResponse['events'] } | null = null;
    return async (query) => {
        if (!cache || Date.now() - cache.at > 60_000) {
            const overview = await fetchTicketsOverview();
            cache = { at: Date.now(), events: overview.events };
        }
        const q = query.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
        return cache.events
            .filter((ev) => {
                const text = `${ev.title} ${ev.venueName ?? ''} ${ev.slug}`
                    .normalize('NFD')
                    .replace(/[\u0300-\u036f]/g, '')
                    .toLowerCase();
                return text.includes(q);
            })
            .slice(0, 8)
            .map((ev) => ({
                id: ev.id,
                label: ev.title,
                description: ev.venueName ?? ev.slug,
                href: `/panel/eventos/${ev.id}`,
                group: 'Eventos',
            }));
    };
}
