import { panelNavCommands, panelTabCommands, type PanelCommandItem, type PanelCommandPaletteProps } from '@simple/ui/panel';
import { fetchAgendaClients, type AgendaClient } from '@/lib/agenda-api';
import { accountTabs, businessTabs, financeTabs, myPageTabs, promotionTabs } from '@/components/panel/panel-section-tabs';
import type { PanelNavItem } from '@/components/panel/panel-nav-config';

const KEYWORDS: Record<string, string> = {
    reservas: 'confirmacion anticipacion cancelacion politicas recurrentes',
    avisos: 'recordatorios whatsapp notificaciones sonido correo',
    contenido: 'bio especialidad contacto redes trayectoria',
    diseno: 'portada logo fotos galeria colores',
    compartir: 'enlace link qr dominio',
    descuentos: 'promociones codigos rebajas',
    anuncios: 'publicidad instagram google campana',
    'por-cobrar': 'cobros pendientes deudas saldo transferencias por confirmar sena',
    pagados: 'pagos ingresos cobrados historial comprobante reembolso isapre',
};

/** Entradas fijas del buscador: menú + cada pestaña de ajustes. */
export function buildAgendaCommandItems(navItems: PanelNavItem[], clientsLabel: string): PanelCommandItem[] {
    return [
        ...panelNavCommands(navItems),
        { id: 'nueva-cita', label: 'Nueva cita', href: '/panel/agenda?nueva=1', group: 'Acciones', keywords: 'agendar reservar' },
        { id: 'nuevo-cliente', label: `Agregar ${clientsLabel.toLowerCase().replace(/s$/, '')}`, href: '/panel/clientes?nuevo=1', group: 'Acciones', keywords: 'crear cliente paciente alumno' },
        { id: 'recomendaciones', label: `Recomendaciones de ${clientsLabel.toLowerCase()}`, href: '/panel/clientes/referidos', group: 'Ir a', keywords: 'referidos' },
        ...panelTabCommands('Finanzas', financeTabs, KEYWORDS),
        ...panelTabCommands('Promoción', promotionTabs, KEYWORDS),
        ...panelTabCommands('Mi negocio', businessTabs, KEYWORDS),
        ...panelTabCommands('Página pública', myPageTabs, KEYWORDS),
        ...panelTabCommands('Configuración', accountTabs, KEYWORDS),
    ];
}

function clientName(client: AgendaClient): string {
    return `${client.firstName}${client.lastName ? ` ${client.lastName}` : ''}`.trim();
}

/** Busca clientes por nombre, correo o teléfono (la lista se carga una vez por apertura). */
export function createAgendaClientSearch(clientsLabel: string): NonNullable<PanelCommandPaletteProps['search']> {
    let cache: { at: number; clients: AgendaClient[] } | null = null;
    return async (query) => {
        if (!cache || Date.now() - cache.at > 60_000) {
            cache = { at: Date.now(), clients: await fetchAgendaClients() };
        }
        const q = query.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
        return cache.clients
            .filter((client) => {
                const text = `${clientName(client)} ${client.email ?? ''} ${client.phone ?? ''}`
                    .normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
                return text.includes(q);
            })
            .slice(0, 8)
            .map((client) => ({
                id: client.id,
                label: clientName(client),
                description: client.email ?? client.phone ?? undefined,
                href: `/panel/clientes/${client.id}`,
                group: clientsLabel,
            }));
    };
}
