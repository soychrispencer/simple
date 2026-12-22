import type { PanelCommandItem, PanelCommandPaletteProps } from '@simple/ui/panel';
import { fetchTicketsOverview, type OrganizerOverviewResponse } from '@/lib/tickets-api';
import {
    accountSectionTabs,
    salesTabs,
    settingsProducerTabs,
} from '@/components/panel/panel-section-tabs';
import type { TicketsPanelNavItem } from '@/components/panel/panel-nav-config';

const TAB_KEYWORDS: Record<string, string> = {
    ordenes: 'ventas pagos devoluciones reembolsos',
    reportes: 'estadisticas graficos csv exportacion',
    organizador: 'marca slug soporte mercado pago oauth',
    equipo: 'colaboradores roles permisos',
    planes: 'free evento pro productora suscripcion licencia',
    desarrolladores: 'api key webhooks hmac v1',
    datos: 'perfil personal nombre foto correo',
    seguridad: 'contrasena clave sesiones',
    notificaciones: 'alertas avisos correo',
    preferencias: 'tema claro oscuro',
    plataformas: 'ecosistema simpletiendas simpleagenda simpleautos simplepropiedades',
    ayuda: 'soporte whatsapp correo contacto',
};

function tabItems(
    group: string,
    tabs: Array<{ key: string; label: string; href: string }>,
    prefix: string,
): PanelCommandItem[] {
    return tabs.map((tab) => ({
        id: `${prefix}-${tab.key}`,
        label: `${prefix} › ${tab.label}`,
        href: tab.href,
        group,
        keywords: TAB_KEYWORDS[tab.key],
    }));
}

export function buildTicketsCommandItems(navItems: TicketsPanelNavItem[]): PanelCommandItem[] {
    return [
        ...navItems.map((item) => ({ id: item.href, label: item.label, href: item.href, group: 'Ir a' })),
        {
            id: 'nuevo-evento',
            label: 'Crear nuevo evento',
            href: '/panel/eventos/nuevo',
            group: 'Acciones',
            keywords: 'publicar concierto entrada',
        },
        {
            id: 'abrir-scanner',
            label: 'Abrir Scanner de puerta',
            href: '/panel/accesos',
            group: 'Acciones',
            keywords: 'qr validar puerta camara',
        },
        ...tabItems('Ventas', salesTabs, 'Ventas'),
        ...tabItems('Configuración', settingsProducerTabs, 'Productora'),
        ...tabItems('Configuración', accountSectionTabs, 'Tu cuenta'),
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
