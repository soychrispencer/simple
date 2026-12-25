'use client';

import { useCallback, useEffect, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { IconDownload } from '@tabler/icons-react';
import { SimpleLoading } from '@simple/ui/layout';
import { PanelButton, PanelCard, PanelEmptyState, PanelScrollModal, PanelSectionTabs, usePanelConfirm, useToast } from '@simple/ui/panel';
import type { TicketSaleOrderDetail, TicketSalesResponse, TicketSalesStatusFilter } from '@simple/types';
import { financeTabs } from '@/components/panel/panel-section-tabs';
import {
    confirmOrganizerBankTransfer,
    fetchOrganizerSaleDetail,
    fetchOrganizerSales,
    getSalesExportCsvUrl,
    resendOrganizerOrder,
} from '@/lib/tickets-api';
import { RefundForm } from '@/components/panel/refund-form';
import { formatClp, formatShortDate, orderStatusLabel, plural } from '@/lib/format';

const CHANNEL: Record<string, string> = { box_office: 'taquilla', courtesy: 'cortesía' };
const DELIVERY: Record<string, string> = { refund: 'Devolución', resend: 'Reenvío' };
const PAID = ['paid', 'partially_refunded'];

export default function OrganizerSalesPage() {
    const { toast } = useToast();
    const { confirm } = usePanelConfirm();
    const [data, setData] = useState<TicketSalesResponse | null>(null);
    const [q, setQ] = useState('');
    const [status, setStatus] = useState<TicketSalesStatusFilter>('all');
    const [loading, setLoading] = useState(true);
    const [selectedOrder, setSelectedOrder] = useState<TicketSaleOrderDetail | null>(null);
    const [detailLoading, setDetailLoading] = useState(false);

    const load = useCallback(async () => {
        setLoading(true);
        try {
            const res = await fetchOrganizerSales({ q, status, limit: 40 });
            setData(res);
        } catch (err) {
            toast(err instanceof Error ? err.message : 'Error cargando ventas', 'error');
        } finally {
            setLoading(false);
        }
    }, [q, status, toast]);

    useEffect(() => {
        const timer = setTimeout(() => {
            void load();
        }, 200);
        return () => clearTimeout(timer);
    }, [load]);

    async function openDetail(publicId: string) {
        setDetailLoading(true);
        try {
            setSelectedOrder(await fetchOrganizerSaleDetail(publicId));
        } catch (err) {
            toast(err instanceof Error ? err.message : 'Error cargando orden', 'error');
        } finally {
            setDetailLoading(false);
        }
    }

    async function handleConfirmTransfer(publicId: string, buyerName: string) {
        const ok = await confirm({
            title: `Confirmar transferencia de ${buyerName}`,
            message: `Revisa que el dinero esté en tu cuenta. Le enviamos sus entradas por correo.`,
            confirmLabel: 'Confirmar pago',
        });
        if (!ok) return;
        try {
            await confirmOrganizerBankTransfer(publicId);
            toast('Pago confirmado y entradas enviadas', 'success');
            await load();
            if (selectedOrder?.publicId === publicId) {
                setSelectedOrder(await fetchOrganizerSaleDetail(publicId));
            }
        } catch (err) {
            toast(err instanceof Error ? err.message : 'No pudimos confirmar la transferencia', 'error');
        }
    }

    async function handleResend(publicId: string) {
        try {
            const res = await resendOrganizerOrder(publicId);
            toast(res.deliveryStatus === 'sent' ? 'Entradas reenviadas' : 'Intento de envío registrado', 'success');
            if (selectedOrder?.publicId === publicId) {
                setSelectedOrder(await fetchOrganizerSaleDetail(publicId));
            }
        } catch (err) {
            toast(err instanceof Error ? err.message : 'Error al reenviar', 'error');
        }
    }

    const needsConfirm = (order: { paymentMethod?: string | null; status: string }) => order.paymentMethod === 'bank_transfer' && ['awaiting_payment', 'pending'].includes(order.status);
    const detail = selectedOrder;
    const facts: Array<[string, ReactNode]> = detail ? [
        ['Compró', <>{detail.buyerName}<span className="block text-sm text-(--fg-muted)">{detail.buyerEmail}</span></>],
        ['Estado', orderStatusLabel(detail.status)],
        [detail.status === 'payment_review' ? 'Total de la orden' : 'Total', formatClp(detail.total)],
        ...(detail.status === 'payment_review' && detail.receivedAmount != null ? [['Monto recibido', formatClp(detail.receivedAmount)] as [string, ReactNode]] : []),
        ...(detail.providerFee != null ? [['Tarifa de Mercado Pago', formatClp(detail.providerFee)] as [string, ReactNode]] : []),
        ...(detail.providerPaymentId ? [['Número de pago', detail.providerPaymentId] as [string, ReactNode]] : []),
    ] : [];

    if (data && !loading && !q && status === 'all' && data.orders.length === 0) {
        return (
            <div className="simple-enter grid grid-cols-[minmax(0,1fr)] gap-5">
                <h1 className="type-page-title">Finanzas</h1>
                <PanelSectionTabs items={financeTabs} activeKey="ordenes" ariaLabel="Secciones de finanzas" />
                <PanelCard><PanelEmptyState title="Aún no tienes ventas" description="Cuando alguien compre una entrada, verás aquí quién fue y cuánto recibiste." action={<Link href="/panel/eventos" className="simple-chip simple-chip--soft">Ver mis eventos</Link>} /></PanelCard>
            </div>
        );
    }

    return (
        <div className="simple-enter grid grid-cols-[minmax(0,1fr)] gap-5">
            <header className="panel-title-row flex items-center justify-between gap-3">
                <h1 className="type-page-title">Finanzas</h1>
                <a href={getSalesExportCsvUrl({ q, status })} download className="simple-chip"><IconDownload size={18} aria-hidden />Planilla</a>
            </header>
            <PanelSectionTabs items={financeTabs} activeKey="ordenes" ariaLabel="Secciones de finanzas" />

            {data ? (
                <div className="grid gap-3 lg:grid-cols-3">
                    <div className="simple-card simple-card--signal p-6">
                        <p className="font-semibold">Recibido</p>
                        <p className="mt-2 text-[2.75rem] leading-none font-semibold tracking-tighter tabular-nums">{formatClp(data.summary.netCollected)}</p>
                        <p className="mt-3 text-sm">{data.summary.unknownProviderFeeOrders > 0 ? `Falta la tarifa de Mercado Pago de ${plural(data.summary.unknownProviderFeeOrders, 'orden', 'órdenes')}` : 'Ya sin tarifas ni devoluciones'}</p>
                    </div>
                    <dl className="simple-card px-6 py-3 lg:col-span-2">
                        {[
                            [`Vendido en ${plural(data.summary.paidOrders, 'orden', 'órdenes')}`, formatClp(data.summary.paidGross)],
                            ['Tarifa de Mercado Pago', formatClp(data.summary.providerFees)],
                            ['Devuelto', formatClp(data.summary.refundedTotal)],
                        ].map(([label, value]) => (
                            <div key={label} className="flex min-h-12 items-center justify-between gap-4 border-b border-(--border) last:border-b-0">
                                <dt className="text-(--fg-muted)">{label}</dt><dd className="font-semibold tabular-nums">{value}</dd>
                            </div>
                        ))}
                    </dl>
                </div>
            ) : null}

            <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_14rem]">
                <input type="search" aria-label="Buscar ventas" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Nombre, correo u orden" className="form-input" />
                <select aria-label="Estado" className="form-select" value={status} onChange={(e) => setStatus(e.target.value as TicketSalesStatusFilter)}>
                    <option value="all">Todas</option>
                    <option value="paid">Pagadas</option>
                    <option value="pending">Pendientes</option>
                    <option value="review">En revisión</option>
                    <option value="refunded">Devueltas</option>
                    <option value="failed">Sin pagar</option>
                </select>
            </div>

            {loading && !data ? <SimpleLoading label="Cargando ventas" /> : !data?.orders.length ? (
                <p className="simple-card p-6 text-(--fg-muted)">{q || status !== 'all' ? 'No hay ventas así.' : 'Tus ventas aparecerán aquí.'}</p>
            ) : (
                <ul className={`simple-card px-5 py-2 transition-opacity ${loading ? 'opacity-60' : ''}`}>
                    {data.orders.map((order) => (
                        <li key={order.publicId} className="simple-row flex-wrap sm:flex-nowrap">
                            <button type="button" className="simple-row__main text-left" onClick={() => void openDetail(order.publicId)}>
                                <span className="min-w-0 flex-1">
                                    <span className="simple-row__title">{order.buyerName}</span>
                                    <span className="simple-row__detail">{plural(order.ticketCount, 'entrada')}, {order.event.title}</span>
                                    <span className="simple-row__detail">{[formatShortDate(order.createdAt), order.paymentMethod === 'bank_transfer' ? 'transferencia' : null, order.channel ? CHANNEL[order.channel] : null].filter(Boolean).join(', ')}</span>
                                </span>
                                <span className="shrink-0 text-right">
                                    <span className="block font-semibold tabular-nums">{order.total === 0 ? 'Gratis' : formatClp(order.total)}</span>
                                    {order.status === 'paid' ? null : <span className="simple-tag mt-1">{orderStatusLabel(order.status)}</span>}
                                </span>
                            </button>
                            {needsConfirm(order) ? <button type="button" className="simple-chip simple-chip--ink w-full sm:w-auto" onClick={() => void handleConfirmTransfer(order.publicId, order.buyerName)}>Confirmar pago</button> : null}
                        </li>
                    ))}
                </ul>
            )}

            {detail || detailLoading ? (
                <PanelScrollModal
                    title={detail?.event.title ?? 'Venta'}
                    subtitle={detail?.publicId}
                    onClose={() => { if (!detailLoading) setSelectedOrder(null); }}
                    size="xl"
                    height="tall"
                    footer={detail && (PAID.includes(detail.status) || needsConfirm(detail)) ? (
                        <div className="modal-actions">
                            {needsConfirm(detail)
                                ? <PanelButton variant="accent" onClick={() => void handleConfirmTransfer(detail.publicId, detail.buyerName)}>Confirmar pago</PanelButton>
                                : <PanelButton variant="secondary" onClick={() => void handleResend(detail.publicId)}>Reenviar entradas</PanelButton>}
                        </div>
                    ) : undefined}
                >
                    {!detail ? <SimpleLoading label="Cargando la venta" /> : (
                        <div className="grid gap-6">
                            <DetailList rows={facts} />
                            <DetailList title="Entradas" rows={detail.items.map((item) => [`${item.quantity} × ${item.name}`, formatClp(item.subtotal)])} />
                            <DetailList title="Adicionales" rows={(detail.addons ?? []).map((a) => [`${a.quantity} × ${a.name}, ${a.redeemed} entregados`, formatClp(a.subtotal)])} />
                            <DetailList title="Respuestas" rows={(detail.answers ?? []).map((a) => [a.label, a.value])} />
                            <DetailList title="Devoluciones" rows={detail.refunds.map((r) => [`${formatShortDate(r.requestedAt)}, ${r.reason}`, `${formatClp(r.amount)}${r.status === 'approved' ? '' : r.status === 'failed' ? ', falló' : ', en proceso'}`])} />
                            <DetailList title="Correos" rows={detail.deliveries.map((d) => [`${DELIVERY[d.reason] ?? 'Entradas'} para ${d.recipient}`, d.status === 'sent' ? 'Enviado' : d.status === 'skipped' ? 'No se envió' : 'Falló'])} />
                            {detail.refundEligibility.allowed ? <RefundForm key={`${detail.publicId}-${detail.refunds.length}`} order={detail} onDone={(order) => { setSelectedOrder(order); void load(); }} /> : null}
                        </div>
                    )}
                </PanelScrollModal>
            ) : null}
        </div>
    );
}

function DetailList({ title, rows }: { title?: string; rows: Array<[ReactNode, ReactNode]> }) {
    if (!rows.length) return null;
    return (
        <section>
            {title ? <h3 className="mb-1 font-semibold">{title}</h3> : null}
            <dl>
                {rows.map(([label, value], index) => (
                    <div key={index} className="flex min-h-12 items-center justify-between gap-4 border-b border-(--border) py-2 last:border-b-0">
                        <dt className="min-w-0 text-(--fg-muted)">{label}</dt><dd className="text-right">{value}</dd>
                    </div>
                ))}
            </dl>
        </section>
    );
}
