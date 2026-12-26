'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { IconBrandWhatsapp, IconDownload, IconMail } from '@tabler/icons-react';
import { SimpleLoading, SimpleTabs } from '@simple/ui/layout';
import { countTitle, PanelCard, PanelEmptyState, PanelNotice, PanelPageHeader, PanelPeopleList, PanelScrollModal, PanelSearchField } from '@simple/ui/panel';
import { formatClp, formatDay, orderStatusMeta } from '@/lib/format';
import { customersExportUrl, tiendasFetch, type TiendaCustomer, type TiendaCustomerOrder, type TiendaCustomersResponse, type TiendaCustomerSort } from '@/lib/tiendas-api';

const SORTS: Array<{ id: TiendaCustomerSort; label: string }> = [
    { id: 'recent', label: 'Más recientes' },
    { id: 'spent', label: 'Más gastan' },
    { id: 'orders', label: 'Más compran' },
];

const ordersLabel = (count: number) => (count === 1 ? '1 pedido' : `${count} pedidos`);

export default function StoreCustomersPage() {
    const [query, setQuery] = useState('');
    const [sort, setSort] = useState<TiendaCustomerSort>('recent');
    const [data, setData] = useState<TiendaCustomersResponse | null>(null);
    const [failed, setFailed] = useState(false);
    const [selected, setSelected] = useState<TiendaCustomer | null>(null);

    useEffect(() => {
        let cancelled = false;
        const params = new URLSearchParams({ sort, q: query.trim() });
        const timer = window.setTimeout(() => void tiendasFetch<TiendaCustomersResponse>(`/api/tiendas/panel/customers?${params}`).then((res) => {
            if (cancelled) return;
            if (res.data) setData(res.data);
            setFailed(!res.data);
        }), query ? 250 : 0);
        return () => { cancelled = true; window.clearTimeout(timer); };
    }, [query, sort]);

    const hasCustomers = Boolean(data?.total);

    return (
        <div className="simple-enter grid grid-cols-[minmax(0,1fr)] gap-4">
            <PanelPageHeader
                title={countTitle(data?.total ?? 0, 'cliente', 'clientes')}
                filters={hasCustomers ? (
                    <>
                        <PanelSearchField className="w-full sm:w-80" label="Buscar clientes" placeholder="Nombre, correo o teléfono" value={query} onChange={setQuery} />
                        <SimpleTabs filter bleed={false} label="Ordenar clientes" items={SORTS} value={sort} onChange={setSort} />
                    </>
                ) : undefined}
                actions={hasCustomers ? <a href={customersExportUrl} download className="simple-chip"><IconDownload size={18} aria-hidden /> Exportar</a> : undefined}
            />

            {failed ? <PanelNotice tone="error">No pudimos cargar tus clientes. Recarga la página para intentarlo de nuevo.</PanelNotice> : null}

            {!data ? (failed ? null : <SimpleLoading label="Cargando clientes" />) : !hasCustomers ? (
                <PanelCard>
                    <PanelEmptyState
                        title="Aquí verás a quienes te compran"
                        description="Se suman solos con cada pedido, con lo que han comprado y cómo escribirles."
                        action={<Link href="/panel/difusion" className="simple-chip simple-chip--ink">Compartir mi tienda</Link>}
                    />
                </PanelCard>
            ) : (
                <>
                    {data.items.length === 0 ? <p className="simple-card p-6 text-(--fg-muted)">No encontramos a nadie con «{query.trim()}».</p> : (
                        <PanelPeopleList
                            label="Clientes"
                            people={data.items.map((customer) => ({
                                key: customer.id,
                                name: customer.name,
                                detail: `Último pedido ${formatDay(customer.lastOrderAt)}`,
                                phone: customer.phone,
                                value: customer.spentClp ? formatClp(customer.spentClp) : 'Por pagar',
                                valueDetail: ordersLabel(customer.ordersCount),
                                onOpen: () => setSelected(customer),
                            }))}
                        />
                    )}
                    {!query.trim() && data.total > data.items.length ? <p className="text-sm text-(--fg-muted)">Mostramos {data.items.length} de {data.total}. Busca para encontrar a alguien más.</p> : null}
                </>
            )}

            {selected ? <CustomerSheet key={selected.id} customer={selected} onClose={() => setSelected(null)} /> : null}
        </div>
    );
}

/** Quién es, cómo contactarlo y todo lo que ha comprado aquí. */
function CustomerSheet({ customer, onClose }: { customer: TiendaCustomer; onClose: () => void }) {
    const [orders, setOrders] = useState<TiendaCustomerOrder[] | null>(null);
    const [failed, setFailed] = useState(false);
    const digits = customer.phone?.replace(/\D/g, '') ?? '';

    useEffect(() => {
        let cancelled = false;
        void tiendasFetch<{ orders: TiendaCustomerOrder[] }>(`/api/tiendas/panel/customers/${customer.id}/orders`).then((res) => {
            if (cancelled) return;
            if (res.data) setOrders(res.data.orders);
            else setFailed(true);
        });
        return () => { cancelled = true; };
    }, [customer.id]);

    return (
        <PanelScrollModal title={customer.name} subtitle={`${ordersLabel(customer.ordersCount)}, ${customer.spentClp ? `ha gastado ${formatClp(customer.spentClp)}` : 'por pagar'}`} onClose={onClose} size="md">
            <div className="grid gap-5">
                <div className="flex flex-wrap gap-2">
                    {digits.length >= 8 ? <a href={`https://wa.me/${digits}`} target="_blank" rel="noopener noreferrer" className="simple-chip simple-chip--soft"><IconBrandWhatsapp size={18} aria-hidden /> Escribir</a> : null}
                    <a href={`mailto:${customer.email}`} className="simple-chip simple-chip--soft min-w-0"><IconMail size={18} className="shrink-0" aria-hidden /> <span className="truncate">{customer.email}</span></a>
                </div>
                {failed ? <PanelNotice tone="error">No pudimos cargar sus pedidos.</PanelNotice> : !orders ? <SimpleLoading label="Cargando sus pedidos" /> : (
                    <ul aria-label="Sus pedidos">
                        {orders.map((order) => (
                            <li key={order.id} className="simple-row">
                                <span className="min-w-0 flex-1">
                                    <span className="simple-row__title simple-row__title--wrap">{order.items.map((item) => (item.quantity > 1 ? `${item.quantity} ${item.title}` : item.title)).join(', ')}</span>
                                    <span className="simple-row__detail">{order.orderNumber}, {formatDay(order.createdAt)}, {orderStatusMeta(order.status).label.toLowerCase()}</span>
                                </span>
                                <span className="shrink-0 font-semibold tabular-nums">{formatClp(order.totalClp)}</span>
                            </li>
                        ))}
                    </ul>
                )}
            </div>
        </PanelScrollModal>
    );
}
