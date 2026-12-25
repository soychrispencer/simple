'use client';

import { useCallback, useEffect, useState } from 'react';
import { formatMoney, type CurrencyCode } from '@simple/utils';
import { SimpleTabs } from '@simple/ui/layout';
import { PanelButton, PanelNotice, PanelPageFrame, SkeletonList, useToast, PanelCard, PanelEmptyState } from '@simple/ui/panel';
import { PurchasesTab, RecipesTab, ShoppingTab } from '@/components/inventory/inventory-tabs';
import { PreparationsTab } from '@/components/inventory/preparations-tab';
import { StockList } from '@/components/inventory/stock-list';
import { TransfersTab } from '@/components/inventory/transfers-tab';
import { useOptionalLiveOrders } from '@/components/live-orders-context';
import { useResto } from '@/components/resto-context';
import { RestoPageHeader } from '@/components/ui/resto-page-header';
import { inventoryApi, type RestoInventory } from '@/lib/inventory-api';
import { createIdempotencyKey, restoApi } from '@/lib/resto-api';

type Tab = 'stock' | 'recipes' | 'preparations' | 'purchases' | 'shopping' | 'transfers';
const TABS: Array<{ id: Tab; label: string; costs?: boolean; branches?: boolean }> = [
    { id: 'stock', label: 'Existencias' },
    { id: 'recipes', label: 'Recetas y costos', costs: true },
    { id: 'preparations', label: 'Preparaciones' },
    { id: 'purchases', label: 'Compras', costs: true },
    { id: 'shopping', label: 'Qué comprar' },
    { id: 'transfers', label: 'Traslados', branches: true },
];

export default function InventoryPage() {
    const { activeLocation, can, state, upsertLocation } = useResto();
    const locations = state.status === 'ready' ? state.context.locations : [];
    const { toast } = useToast();
    const revision = useOptionalLiveOrders()?.revision ?? 0;
    const [inventory, setInventory] = useState<RestoInventory | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [tab, setTab] = useState<Tab>('stock');
    const [enabling, setEnabling] = useState(false);

    const locationId = activeLocation?.id ?? null;
    const enabled = activeLocation?.settings.capabilities.hasInventory ?? false;
    const load = useCallback(async () => {
        if (!locationId || !enabled) return;
        const result = await inventoryApi.get(locationId);
        if (result.ok) {
            setInventory(result.data);
            setError(null);
        } else setError(result.error.message);
    }, [enabled, locationId]);
    useEffect(() => setInventory(null), [locationId]);
    useEffect(() => void load(), [load, revision]);

    if (!activeLocation) return null;
    const location = activeLocation;
    const money = (amountMinor: number) => formatMoney({ amountMinor, currency: location.currency as CurrencyCode });
    const header = <RestoPageHeader title="Inventario" />;

    async function enable() {
        setEnabling(true);
        const result = await restoApi.setCapability(location.id, { expectedVersion: location.version, capability: 'hasInventory', enabled: true }, createIdempotencyKey('enable-inventory'));
        setEnabling(false);
        if (result.ok) upsertLocation(result.data);
        else toast(result.error.message, 'error');
    }

    if (!enabled) {
        return (
            <PanelPageFrame>
                {header}
                <PanelCard className="mt-4"><PanelEmptyState
                    title="Un inventario que se cuida solo"
                    description="Arma la receta de tus platos y cada venta descuenta sus ingredientes. Si algo ya no alcanza, el plato se marca agotado."
                    action={can('location:manage') ? <PanelButton variant="primary" className="h-11 px-5" loading={enabling} onClick={() => void enable()}>Activar inventario</PanelButton> : <p className="text-sm text-fg-muted">El dueño puede activarlo en Mi negocio.</p>}
                /></PanelCard>
            </PanelPageFrame>
        );
    }

    const tabs = TABS.filter((item) => (!item.costs || can('sensitive:read')) && (!item.branches || locations.length > 1));
    return (
        <PanelPageFrame>
            {header}
            <SimpleTabs className="mt-4" bleed={false} label="Secciones del inventario" value={tab} onChange={setTab} items={tabs} />
            {!inventory ? error ? (
                <div className="mt-4 grid justify-items-start gap-3"><PanelNotice tone="error">{error}</PanelNotice><PanelButton variant="secondary" onClick={() => void load()}>Reintentar</PanelButton></div>
            ) : <div className="mt-4" role="status"><span className="sr-only">Cargando el inventario…</span><SkeletonList /></div>
                : tab === 'stock' ? <StockList location={location} inventory={inventory} canManage={can('catalog:write')} money={money} onChanged={load} />
                    : tab === 'recipes' ? <RecipesTab location={location} inventory={inventory} money={money} onChanged={load} />
                        : tab === 'purchases' ? <PurchasesTab location={location} inventory={inventory} money={money} onChanged={load} />
                            : tab === 'preparations' ? <PreparationsTab location={location} inventory={inventory} canManage={can('catalog:write')} money={money} onChanged={load} />
                                : tab === 'transfers' ? <TransfersTab location={location} locations={locations} inventory={inventory} onChanged={load} />
                                    : <ShoppingTab location={location} inventory={inventory} money={money} />}
        </PanelPageFrame>
    );
}
