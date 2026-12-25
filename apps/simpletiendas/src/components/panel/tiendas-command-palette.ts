import type { TiendaProductCardView } from '@simple/types';
import {
    panelNavCommands,
    panelTabCommands,
    type PanelCommandItem,
    type PanelCommandPaletteProps,
    type PanelTreeItem,
} from '@simple/ui/panel';
import { accountTabs, businessTabs, catalogTabs, promotionTabs, purchaseTabs } from '@/components/panel/panel-section-tabs';
import { tiendasFetch } from '@/lib/tiendas-api';

export function buildTiendasCommandItems(navItems: PanelTreeItem[]): PanelCommandItem[] {
    return [
        ...panelNavCommands(navItems),
        {
            id: 'publicar-producto',
            label: 'Publicar un producto',
            href: '/panel/publicar',
            group: 'Acciones',
            keywords: 'crear producto vender nuevo ia catalogo',
        },
        {
            id: 'migrar-catalogo',
            label: 'Traer productos desde una planilla',
            href: '/panel/productos',
            group: 'Acciones',
            keywords: 'csv importar migrar shopify mercadolibre',
        },
        ...panelTabCommands('Catálogo', catalogTabs),
        ...panelTabCommands('Promoción', promotionTabs),
        ...panelTabCommands('Tus compras', purchaseTabs),
        ...panelTabCommands('Mi negocio', businessTabs),
        ...panelTabCommands('Configuración', accountTabs),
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
                description: `${item.priceClp.toLocaleString('es-CL')}, quedan ${item.stock}`,
                href: `/panel/publicar?edit=${encodeURIComponent(item.id)}`,
                group: 'Productos',
            }));
    };
}
