import type { PanelCommandItem, PanelCommandPaletteProps } from '@simple/ui/panel';
import { fetchAgendaClients, type AgendaClient } from '@/lib/agenda-api';
import { accountSectionTabs, availabilityTabs, myPageTabs, paymentsTabs, settingsTabs } from '@/components/panel/panel-section-tabs';
import type { PanelNavItem } from '@/components/panel/panel-nav-config';

const SETTING_KEYWORDS: Record<string, string> = {
    general: 'rubro tipo de cuenta exportar datos equipo',
    horarios: 'horario disponibilidad semana bloqueos vacaciones',
    atencion: 'online presencial direccion consulta comuna modalidad',
    reservas: 'confirmacion anticipacion cancelacion politicas recurrentes',
    avisos: 'recordatorios whatsapp notificaciones sonido correo',
    integraciones: 'google calendar mercado pago whatsapp conectar',
    plan: 'suscripcion pro factura pagar plan',
    informacion: 'perfil nombre foto bio especialidad contacto redes trayectoria',
    diseno: 'portada logo fotos galeria colores link qr dominio',
    'como-te-pagan': 'transferencia mercado pago pago anticipado',
    'por-cobrar': 'pendientes deudas saldo transferencias por confirmar sena',
    pagados: 'pagos ingresos cobrados historial comprobante reembolso isapre',
    seguridad: 'contrasena clave sesiones',
    invita: 'referidos colegas recomendar',
    preferencias: 'tema oscuro claro',
};

function tabItems(group: string, tabs: Array<{ key: string; label: string; href: string }>, prefix: string): PanelCommandItem[] {
    return tabs.map((tab) => ({
        id: `${prefix}-${tab.key}`,
        label: `${prefix} › ${tab.label}`,
        href: tab.href,
        group,
        keywords: SETTING_KEYWORDS[tab.key],
    }));
}

/** Entradas fijas del buscador: menú + cada pestaña de ajustes. */
export function buildAgendaCommandItems(navItems: PanelNavItem[], clientsLabel: string): PanelCommandItem[] {
    return [
        ...navItems.map((item) => ({ id: item.href, label: item.label, href: item.href, group: 'Ir a' })),
        { id: 'nueva-cita', label: 'Nueva cita', href: '/panel/agenda?nueva=1', group: 'Acciones', keywords: 'agendar reservar' },
        { id: 'nuevo-cliente', label: `Agregar ${clientsLabel.toLowerCase().replace(/s$/, '')}`, href: '/panel/clientes?nuevo=1', group: 'Acciones', keywords: 'crear cliente paciente alumno' },
        { id: 'estadisticas', label: 'Estadísticas', href: '/panel/analytics', group: 'Ir a', keywords: 'nps ingresos reportes' },
        { id: 'recomendaciones', label: `Recomendaciones de ${clientsLabel.toLowerCase()}`, href: '/panel/clientes/referidos', group: 'Ir a', keywords: 'referidos' },
        ...tabItems('Disponibilidad', availabilityTabs, 'Disponibilidad'),
        ...tabItems('Mi página', myPageTabs, 'Mi página'),
        ...tabItems('Configuración', settingsTabs, 'Tu negocio'),
        ...tabItems('Cobros', paymentsTabs, 'Cobros'),
        ...tabItems('Configuración', accountSectionTabs, 'Tu cuenta'),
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
