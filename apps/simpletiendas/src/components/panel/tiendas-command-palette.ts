import type { TiendaProductCardView } from '@simple/types';
import type { PanelCommandItem, PanelCommandPaletteProps } from '@simple/ui/panel';
import {
    tiendasAccountSectionTabs,
    tiendasSettingsStoreTabs,
} from '@/components/panel/panel-section-tabs';
import type { TiendasPanelNavItem } from '@/components/panel/panel-nav-config';
import { tiendasFetch } from '@/lib/tiendas-api';

const TAB_KEYWORDS: Record<string, string> = {
    tienda: 'vitrina logo mercado pago transferencia rut envios despacho retiro antifraude',
    planes: 'free pro negocios suscripcion 0 comision',
    datos: 'perfil personal nombre foto correo',
    ubicacion: 'direcciones comuna region despacho libreta',
    notificaciones: 'alertas avisos correo precio stock',
    preferencias: 'tema claro oscuro apariencia',
    seguridad: 'contrasena clave sesiones',
    plataformas: 'ecosistema simpletickets simpleagenda simpleautos simplepropiedades',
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

export function buildTiendasCommandItems(navItems: TiendasPanelNavItem[]): PanelCommandItem[] {
    return [
        ...navItems.map((item) => ({ id: item.href, label: item.label, href: item.href, group: 'Ir a' })),
        {
            id: 'publicar-producto',
            label: 'Publicar nuevo producto',
            href: '/panel/publicar',
            group: 'Acciones',
            keywords: 'crear producto vender nuevo ia catalogo',
        },
        {
            id: 'migrar-catalogo',
            label: 'Migrar catálogo desde Mercado Libre / Shopify',
            href: '/panel/productos',
            group: 'Acciones',
            keywords: 'csv importar migrar shopify mercadolibre',
        },
        ...tabItems('Configuración', tiendasSettingsStoreTabs, 'Tu tienda'),
        ...tabItems('Configuración', tiendasAccountSectionTabs, 'Tu cuenta'),
    ];
}

export function createTiendasProductSearch(): NonNullable<PanelCommandPaletteProps['search']> {
    let cache: { at: number; items: TiendaProductCardView[] } | null = null;
    return async (query) => {
        if (!cache || Date.now() - cache.at > 60_000) {
            const res = await tiendasFetch<{ items: TiendaProductCardView[] }>('/api/tiendas/panel/products');
            cache = { at: Date.now(), items: res.ok && res.data?.items ? res.data.items : [] };
        }
        const q = query.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
        return cache.items
            .filter((item) => {
                const hay = `${item.title} ${item.slug}`.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
                return hay.includes(q);
            })
            .slice(0, 8)
            .map((item) => ({
                id: item.id,
                label: item.title,
                description: `$${item.priceClp.toLocaleString('es-CL')} · Stock ${item.stock}`,
                href: `/panel/publicar?edit=${encodeURIComponent(item.id)}`,
                group: 'Productos',
            }));
    };
}
