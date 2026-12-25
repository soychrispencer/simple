import type { PanelCommandItem } from './panel-command-palette.js';
import type { PanelSectionTabItem } from './panel-section-tabs.js';

/** Otras palabras con que la gente busca las secciones comunes. */
const KEYWORDS: Record<string, string> = {
    datos: 'perfil nombre foto correo rut',
    apariencia: 'pagina tema oscuro claro portada',
    direcciones: 'ubicacion comuna local',
    horarios: 'horario disponibilidad semana vacaciones',
    configuraciones: 'mercado pago transferencia cobrar',
    entregas: 'envios despacho retiro',
    equipo: 'colaboradores roles permisos',
    seguridad: 'contrasena clave sesiones',
    notificaciones: 'alertas avisos correo',
    ubicacion: 'direcciones comuna region',
    integraciones: 'conectar google api',
    plan: 'suscripcion pro pagar factura',
    invita: 'referidos colegas recomendar',
    plataformas: 'otras apps ecosistema simple',
    ayuda: 'soporte whatsapp contacto',
};

/** Las secciones del menú, para el buscador. */
export function panelNavCommands(items: Array<{ href: string; label: string }>): PanelCommandItem[] {
    return items.map((item) => ({ id: item.href, label: item.label, href: item.href, group: 'Ir a' }));
}

/** Lo que hay dentro de una sección, para el buscador. */
export function panelTabCommands(section: string, tabs: PanelSectionTabItem[], keywords: Record<string, string> = {}): PanelCommandItem[] {
    return tabs.map((tab) => ({
        id: `${section}-${tab.key}`,
        label: `${section} › ${tab.label}`,
        href: tab.href,
        group: section,
        keywords: keywords[tab.key] ?? KEYWORDS[tab.key],
    }));
}
