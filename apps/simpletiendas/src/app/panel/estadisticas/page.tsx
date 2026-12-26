'use client';

import Link from 'next/link';
import { PanelInsightsPage, PanelInsightsView, PanelRankCard } from '@simple/ui/panel';
import { formatClp, paymentMethodLabel } from '@/lib/format';
import { fetchTiendaInsights, type TiendaInsights } from '@/lib/tiendas-api';

const orders = ['pedido', 'pedidos'] as const;
const visits = ['visita', 'visitas'] as const;
const noMovement = ({ totals }: TiendaInsights) => totals.orders + totals.visits === 0;

export default function SellerStatsPage() {
    return (
        <div className="simple-enter min-w-0">
            <PanelInsightsPage
                load={fetchTiendaInsights}
                isEmpty={noMovement}
                empty="Comparte tu tienda y aquí verás cuántos la visitan y cuántos compran."
                emptyAction={<Link href="/panel/difusion" className="simple-chip simple-chip--ink">Compartir mi tienda</Link>}
            >
                {(data, busy) => (
                    <PanelInsightsView
                        data={data}
                        busy={busy}
                        action={(lead) => (lead === 'revenue' ? { label: 'Ver mis cobros', href: '/panel/finanzas' } : { label: 'Compartir mi tienda', href: '/panel/difusion' })}
                        metrics={[
                            { key: 'revenue', label: 'Vendido', title: 'Vendiste', money: formatClp, lead: true },
                            { key: 'orders', label: 'Pedidos pagados', unit: orders },
                            { key: 'visits', label: 'Visitas a tus productos', unit: visits, lead: true },
                            { key: 'averageOrder', label: 'Compra promedio', money: formatClp, dashAtZero: true },
                            { key: 'units', label: 'Unidades vendidas' },
                            { key: 'newBuyers', label: 'Clientes nuevos' },
                        ]}
                    >
                        <PanelRankCard title="Lo que más vendes" unit={['unidad', 'unidades']} money={formatClp} items={data.lists.products} />
                        <PanelRankCard title="Lo que más miran" unit={visits} items={data.lists.visited} />
                        <PanelRankCard title="Cómo te pagan" unit={orders} money={formatClp} items={data.lists.methods.map((row) => ({ ...row, label: paymentMethodLabel(row.label) }))} />
                        <PanelRankCard title="Dónde compran" unit={orders} money={formatClp} items={data.lists.places} />
                    </PanelInsightsView>
                )}
            </PanelInsightsPage>
        </div>
    );
}
