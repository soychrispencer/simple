'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { IconDownload } from '@tabler/icons-react';
import { SimpleListCard, SimpleTabs } from '@simple/ui/layout';
import { PanelBarsCard, PanelCard, PanelEmptyState, PanelNotice, PanelNumbers, PanelPageHeader, PanelPageLoading } from '@simple/ui/panel';
import { formatClp, formatDay, paymentMethodLabel } from '@/lib/format';
import { financeExportUrl, tiendasFetch, type TiendaFinancePeriod, type TiendaFinanceResponse } from '@/lib/tiendas-api';

const PERIODS: Array<{ id: TiendaFinancePeriod; label: string; signal: string }> = [
    { id: 'month', label: 'Este mes', signal: 'Recibido este mes' },
    { id: 'last_month', label: 'Mes pasado', signal: 'Recibido el mes pasado' },
    { id: 'year', label: 'Este año', signal: 'Recibido este año' },
    { id: 'all', label: 'Todo', signal: 'Recibido en total' },
];

const ordersLabel = (count: number) => (count === 1 ? '1 pedido' : `${count} pedidos`);

export default function StoreFinancePage() {
    const [period, setPeriod] = useState<TiendaFinancePeriod>('month');
    const [data, setData] = useState<TiendaFinanceResponse | null>(null);
    const [failed, setFailed] = useState(false);

    useEffect(() => {
        let cancelled = false;
        void tiendasFetch<TiendaFinanceResponse>(`/api/tiendas/panel/finance?period=${period}`).then((res) => {
            if (cancelled) return;
            if (res.data) setData(res.data);
            setFailed(!res.data);
        });
        return () => { cancelled = true; };
    }, [period]);

    if (failed) return <><PanelPageHeader title="Finanzas" /><PanelNotice tone="error">No pudimos cargar tus finanzas. Recarga la página para intentarlo de nuevo.</PanelNotice></>;
    if (!data) return <><PanelPageHeader title="Finanzas" /><PanelPageLoading title={false} label="Cargando finanzas" /></>;

    if (data.isEmpty) {
        return (
            <div className="simple-enter grid grid-cols-[minmax(0,1fr)] gap-4">
                <PanelPageHeader title="Finanzas" />
                <PanelCard>
                    <PanelEmptyState
                        title="Aún no recibes pagos"
                        description="Cuando te compren, verás aquí cuánto recibiste, cómo te pagaron y qué falta por cobrar."
                        action={<Link href="/panel/difusion" className="simple-chip simple-chip--ink">Compartir mi tienda</Link>}
                    />
                </PanelCard>
            </div>
        );
    }

    const shown = PERIODS.find((item) => item.id === data.period)!;
    const rows = [
        ...(data.shippingClp ? [{ label: 'De eso, por envíos', value: formatClp(data.shippingClp) }] : []),
        { label: data.owedCount ? <Link href="/panel/pedidos" className="simple-link">Por cobrar hoy, {ordersLabel(data.owedCount)}</Link> : 'Por cobrar hoy', value: formatClp(data.owedClp) },
        ...(data.toRefundCount ? [{ label: <Link href="/panel/pedidos" className="simple-link">Tienes que devolver, {ordersLabel(data.toRefundCount)}</Link>, value: formatClp(data.toRefundClp) }] : []),
        ...(data.refundedClp ? [{ label: 'Devuelto', value: formatClp(data.refundedClp) }] : []),
        ...(data.discountClp ? [{ label: 'Descontaste con cupones', value: formatClp(data.discountClp) }] : []),
    ];
    const usesMercadoPago = data.methods.some((method) => method.paymentMethod === 'mercadopago');

    return (
        <div className="simple-enter grid grid-cols-[minmax(0,1fr)] gap-4">
            <PanelPageHeader
                title="Finanzas"
                filters={<SimpleTabs filter bleed={false} label="Período" items={PERIODS} value={period} onChange={setPeriod} />}
                actions={data.payments.length ? <a href={financeExportUrl(data.period)} download className="simple-chip"><IconDownload size={18} aria-hidden /> Exportar</a> : undefined}
            />

            <PanelNumbers
                signal={{ title: shown.signal, value: formatClp(data.receivedClp), detail: data.ordersCount ? `En ${ordersLabel(data.ordersCount)}` : undefined }}
                rows={rows}
                note={usesMercadoPago ? 'Mercado Pago descuenta su tarifa aparte. Simple no cobra comisión.' : undefined}
            />

            {data.payments.length === 0 ? <p className="simple-card p-6 text-(--fg-muted)">No recibiste pagos en este período.</p> : (
                <div className="grid grid-cols-[minmax(0,1fr)] gap-4 lg:grid-cols-[2fr_1fr] lg:items-start">
                    <SimpleListCard title="Pagos recibidos">
                        {data.payments.map((payment) => (
                            <li key={payment.id} className="simple-row">
                                <span className="min-w-0 flex-1">
                                    <span className="simple-row__title">{payment.buyerName}</span>
                                    <span className="simple-row__detail">{payment.orderNumber}, {paymentMethodLabel(payment.paymentMethod)}, {formatDay(payment.paidAt)}</span>
                                </span>
                                <span className="shrink-0 font-semibold tabular-nums">{formatClp(payment.totalClp)}</span>
                            </li>
                        ))}
                        {data.ordersCount > data.payments.length ? <li className="py-3 text-sm text-(--fg-muted)">Mostramos los últimos {data.payments.length}. Con «Exportar» los tienes todos.</li> : null}
                    </SimpleListCard>
                    <PanelBarsCard
                        title="Cómo te pagan"
                        items={data.methods.map((method) => ({ key: method.paymentMethod, label: paymentMethodLabel(method.paymentMethod), hint: ordersLabel(method.ordersCount), value: formatClp(method.receivedClp), amount: method.receivedClp }))}
                    />
                </div>
            )}
        </div>
    );
}
