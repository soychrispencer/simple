'use client';

import { useCallback, useEffect, useState } from 'react';
import { IconCheck, IconDownload, IconMail, IconRefresh, IconSearch, IconX } from '@tabler/icons-react';
import type { TicketSaleOrderDetail, TicketSalesResponse, TicketSalesStatusFilter } from '@simple/types';
import { PanelButton, PanelCard, PanelPageHeader, PanelSectionTabs, PanelSelect, usePanelConfirm, useToast } from '@simple/ui/panel';
import { salesTabs } from '@/components/panel/panel-section-tabs';
import {
    confirmOrganizerBankTransfer,
    fetchOrganizerSaleDetail,
    fetchOrganizerSales,
    getSalesExportCsvUrl,
    resendOrganizerOrder,
} from '@/lib/tickets-api';
import { RefundForm } from '@/components/panel/refund-form';
import { formatClp, formatShortDate, orderStatusLabel, plural } from '@/lib/format';

const CHANNEL: Record<string, string> = { box_office: 'Taquilla', courtesy: 'Cortesía' };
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
            message: `Se marcará la orden ${publicId} como pagada, se emitirán los códigos QR y se enviarán al correo del comprador.`,
            confirmLabel: 'Confirmar pago y emitir QR',
        });
        if (!ok) return;
        try {
            await confirmOrganizerBankTransfer(publicId);
            toast('Transferencia confirmada y entradas QR emitidas', 'success');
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

    return (
        <div className="space-y-6">
            <PanelPageHeader
                title="Órdenes y ventas"
                description="Todo lo vendido, en línea y en taquilla, con lo que recibiste después de comisiones y devoluciones."
                actions={
                    <div className="flex flex-wrap gap-2">
                        <a href={getSalesExportCsvUrl({ q, status })} download>
                            <PanelButton variant="secondary" size="sm">
                                <IconDownload size={15} />
                                Exportar CSV
                            </PanelButton>
                        </a>
                        <PanelButton variant="secondary" size="sm" onClick={() => void load()}>
                            <IconRefresh size={15} />
                            Actualizar
                        </PanelButton>
                    </div>
                }
            />

            <PanelSectionTabs items={salesTabs} activeKey="ordenes" />

            {data ? (
                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                    <PanelCard className="p-4">
                        <p className="text-xs text-(--fg-muted)">Ventas brutas</p>
                        <p className="mt-1 text-xl font-semibold text-(--fg)">{formatClp(data.summary.paidGross)}</p>
                        <p className="text-[11px] text-(--fg-muted)">{data.summary.paidOrders} órdenes · {data.summary.paidTickets} entradas</p>
                    </PanelCard>
                    <PanelCard className="p-4">
                        <p className="text-xs text-(--fg-muted)">Comisión SimpleTickets</p>
                        <p className="mt-1 text-xl font-semibold text-(--accent)">$0</p>
                        <p className="text-[11px] text-(--fg-muted)">0% por venta</p>
                    </PanelCard>
                    <PanelCard className="p-4">
                        <p className="text-xs text-(--fg-muted)">Comisión pasarela (MP)</p>
                        <p className="mt-1 text-xl font-semibold text-(--fg)">{formatClp(data.summary.providerFees)}</p>
                        <p className="text-[11px] text-(--fg-muted)">
                            {data.summary.unknownProviderFeeOrders > 0
                                ? `${plural(data.summary.unknownProviderFeeOrders, 'orden', 'órdenes')} sin costo de Mercado Pago informado`
                                : 'Informada por Mercado Pago'}
                        </p>
                    </PanelCard>
                    <PanelCard className="p-4">
                        <p className="text-xs text-(--fg-muted)">Neto organizador</p>
                        <p className="mt-1 text-xl font-semibold text-(--fg)">{formatClp(data.summary.netCollected)}</p>
                        <p className="text-[11px] text-(--fg-muted)">Reembolsado: {formatClp(data.summary.refundedTotal)}</p>
                    </PanelCard>
                </div>
            ) : null}

            {/* Filters */}
            <div className="flex flex-col gap-3 sm:flex-row">
                <div className="relative flex-1">
                    <IconSearch size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-(--fg-muted)" />
                    <input
                        type="search"
                        value={q}
                        onChange={(e) => setQ(e.target.value)}
                        placeholder="Buscar por orden (ORD-...), comprador o correo…"
                        className="form-input h-10 w-full rounded-[10px] border border-(--border) bg-(--surface) pl-9 pr-3 text-sm"
                    />
                </div>
                <div className="w-full sm:w-56">
                    <PanelSelect
                        value={status}
                        onChange={(e) => setStatus(e.target.value as TicketSalesStatusFilter)}
                    >
                        <option value="all">Todos los estados</option>
                        <option value="paid">Pagadas</option>
                        <option value="pending">Pendientes</option>
                        <option value="review">En revisión</option>
                        <option value="refunded">Reembolsadas</option>
                        <option value="failed">Expiradas / Fallidas</option>
                    </PanelSelect>
                </div>
            </div>

            <PanelCard className="overflow-hidden">
                {loading ? (
                    <div className="p-8 text-center text-sm text-(--fg-muted)">Cargando órdenes…</div>
                ) : !data?.orders.length ? (
                    <div className="p-8 text-center text-sm text-(--fg-muted)">No hay órdenes para este filtro.</div>
                ) : (
                    <div className="overflow-x-auto">
                        <table className="w-full text-left text-sm">
                            <thead className="border-b border-(--border) bg-(--bg-subtle) text-xs font-semibold text-(--fg-muted)">
                                <tr>
                                    <th className="px-4 py-3">Orden</th>
                                    <th className="px-4 py-3">Evento</th>
                                    <th className="px-4 py-3">Comprador</th>
                                    <th className="px-4 py-3">Entradas</th>
                                    <th className="px-4 py-3">Total</th>
                                    <th className="px-4 py-3">Estado</th>
                                    <th className="px-4 py-3 text-right">Acciones</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-(--border)">
                                {data.orders.map((order) => (
                                    <tr key={order.publicId} className="hover:bg-(--bg-subtle)/50">
                                        <td className="px-4 py-3 font-mono text-xs font-semibold text-(--fg)">
                                            {order.publicId}
                                            <div className="font-sans font-normal text-[11px] text-(--fg-muted)">
                                                {formatShortDate(order.createdAt)}
                                            </div>
                                        </td>
                                        <td className="px-4 py-3 text-xs text-(--fg)">{order.event.title}</td>
                                        <td className="px-4 py-3">
                                            <div className="text-xs font-medium text-(--fg)">{order.buyerName}</div>
                                            <div className="text-[11px] text-(--fg-muted)">{order.buyerEmail}</div>
                                        </td>
                                        <td className="px-4 py-3 text-xs text-(--fg)">{order.ticketCount}</td>
                                        <td className="px-4 py-3 text-xs font-semibold text-(--fg)">
                                            {order.total === 0 ? 'Gratis' : formatClp(order.total)}
                                        </td>
                                        <td className="px-4 py-3">
                                            <div className="flex flex-wrap items-center gap-1.5">
                                                <span className="rounded-full border border-(--border) px-2 py-0.5 text-[11px] font-medium text-(--fg-secondary)">
                                                    {orderStatusLabel(order.status)}
                                                </span>
                                                {order.paymentMethod === 'bank_transfer' ? (
                                                    <span className="rounded-full bg-(--accent-soft) px-2 py-0.5 text-[10px] font-semibold text-(--accent-ink)">
                                                        Transferencia
                                                    </span>
                                                ) : null}
                                                {order.channel && CHANNEL[order.channel] ? <span className="tk-chip">{CHANNEL[order.channel]}</span> : null}
                                            </div>
                                        </td>
                                        <td className="px-4 py-3 text-right">
                                            <div className="flex items-center justify-end gap-1.5">
                                                {order.paymentMethod === 'bank_transfer' && (order.status === 'awaiting_payment' || order.status === 'pending') ? (
                                                    <PanelButton
                                                        variant="accent"
                                                        size="sm"
                                                        onClick={() => void handleConfirmTransfer(order.publicId, order.buyerName)}
                                                    >
                                                        <IconCheck size={14} />
                                                        Confirmar
                                                    </PanelButton>
                                                ) : null}
                                                <PanelButton variant="secondary" size="sm" onClick={() => void openDetail(order.publicId)}>
                                                    Detalle
                                                </PanelButton>
                                            </div>
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                )}
            </PanelCard>

            {/* Order detail modal */}
            {(selectedOrder || detailLoading) ? (
                <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-[2px]">
                    <div className="max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-2xl border border-(--border) bg-(--surface) p-6">
                        {detailLoading && !selectedOrder ? (
                            <p className="text-sm text-(--fg-muted)">Cargando detalle…</p>
                        ) : selectedOrder ? (
                            <div className="space-y-4">
                                <div className="flex items-start justify-between gap-3 border-b border-(--border) pb-3">
                                    <div>
                                        <p className="font-mono text-xs text-(--fg-muted)">{selectedOrder.publicId}</p>
                                        <h3 className="text-lg font-semibold text-(--fg)">{selectedOrder.event.title}</h3>
                                    </div>
                                    <button aria-label="Cerrar"
                                        type="button"
                                        onClick={() => setSelectedOrder(null)}
                                        className="rounded-lg p-1.5 text-(--fg-muted) hover:bg-(--bg-subtle)"
                                    >
                                        <IconX size={18} />
                                    </button>
                                </div>

                                <div className="grid gap-2 rounded-xl bg-(--bg-subtle) p-3.5 text-xs">
                                    <div className="flex justify-between">
                                        <span className="text-(--fg-muted)">Comprador</span>
                                        <span className="font-medium text-(--fg)">{selectedOrder.buyerName} ({selectedOrder.buyerEmail})</span>
                                    </div>
                                    <div className="flex justify-between">
                                        <span className="text-(--fg-muted)">Estado</span>
                                        <span className="font-semibold text-(--fg)">{orderStatusLabel(selectedOrder.status)}</span>
                                    </div>
                                    <div className="flex justify-between">
                                        <span className="text-(--fg-muted)">{selectedOrder.status === 'payment_review' ? 'Total de la orden' : 'Total pagado'}</span>
                                        <span className="font-semibold text-(--fg)">{formatClp(selectedOrder.total)}</span>
                                    </div>
                                    {selectedOrder.status === 'payment_review' && selectedOrder.receivedAmount != null ? (
                                        <div className="flex justify-between">
                                            <span className="text-(--fg-muted)">Monto recibido</span>
                                            <span className="font-semibold text-(--fg)">{formatClp(selectedOrder.receivedAmount)}</span>
                                        </div>
                                    ) : null}
                                    <div className="flex justify-between">
                                        <span className="text-(--fg-muted)">Comisión SimpleTickets</span>
                                        <span className="font-semibold text-(--accent)">{formatClp(selectedOrder.platformFee)}</span>
                                    </div>
                                    {selectedOrder.providerFee != null ? (
                                        <div className="flex justify-between">
                                            <span className="text-(--fg-muted)">Comisión Mercado Pago</span>
                                            <span>{formatClp(selectedOrder.providerFee)}</span>
                                        </div>
                                    ) : null}
                                    {selectedOrder.providerPaymentId ? (
                                        <div className="flex justify-between">
                                            <span className="text-(--fg-muted)">ID Pago Mercado Pago</span>
                                            <span className="font-mono">{selectedOrder.providerPaymentId}</span>
                                        </div>
                                    ) : null}
                                </div>

                                <div>
                                    <p className="mb-2 text-xs font-semibold text-(--fg-muted)">Ítems</p>
                                    <div className="space-y-1.5 text-xs">
                                        {selectedOrder.items.map((item) => (
                                            <div key={item.id} className="flex justify-between rounded-lg border border-(--border) px-3 py-2">
                                                <span>{item.quantity}x {item.name}</span>
                                                <span className="font-semibold">{formatClp(item.subtotal)}</span>
                                            </div>
                                        ))}
                                    </div>
                                </div>

                                {selectedOrder.addons?.length ? (
                                    <div>
                                        <p className="mb-2 text-xs font-semibold text-(--fg-muted)">Adicionales</p>
                                        <ul className="space-y-1.5 text-xs">{selectedOrder.addons.map((a) => <li key={a.id} className="flex justify-between rounded-lg border border-(--border) px-3 py-2"><span>{a.quantity}x {a.name} · {a.redeemed} entregados</span><span className="font-semibold">{formatClp(a.subtotal)}</span></li>)}</ul>
                                    </div>
                                ) : null}
                                {selectedOrder.answers?.length ? (
                                    <dl className="tk-panel space-y-1.5 text-xs">{selectedOrder.answers.map((a) => <div key={a.label} className="flex justify-between gap-3"><dt className="text-(--fg-muted)">{a.label}</dt><dd className="text-right text-(--fg)">{a.value}</dd></div>)}</dl>
                                ) : null}
                                {selectedOrder.refunds.length ? (
                                    <div>
                                        <p className="mb-2 text-xs font-semibold text-(--fg-muted)">Devoluciones</p>
                                        <ul className="space-y-1 text-xs">{selectedOrder.refunds.map((r) => <li key={r.id} className="flex justify-between gap-3 rounded-lg bg-(--bg-subtle) px-3 py-1.5"><span>{formatShortDate(r.requestedAt)} · {r.reason}</span><span className="font-semibold">{formatClp(r.amount)}{r.status === 'approved' ? '' : r.status === 'failed' ? ' · Falló' : ' · En proceso'}</span></li>)}</ul>
                                    </div>
                                ) : null}

                                {selectedOrder.deliveries.length > 0 ? (
                                    <div>
                                        <p className="mb-2 text-xs font-semibold text-(--fg-muted)">Historial de correos</p>
                                        <div className="space-y-1 text-[11px] text-(--fg-secondary)">
                                            {selectedOrder.deliveries.map((del) => (
                                                <div key={del.id} className="flex justify-between rounded-lg bg-(--bg-subtle) px-3 py-1.5">
                                                    <span>{DELIVERY[del.reason] ?? 'Entradas'} para {del.recipient}</span>
                                                    <span className="font-semibold">{del.status === 'sent' ? 'Enviado' : del.status === 'skipped' ? 'No se envió' : 'Falló'}</span>
                                                </div>
                                            ))}
                                        </div>
                                    </div>
                                ) : null}

                                <div className="flex flex-wrap justify-end gap-2 border-t border-(--border) pt-4">
                                    {PAID.includes(selectedOrder.status) ? (
                                        <PanelButton variant="secondary" size="sm" onClick={() => void handleResend(selectedOrder.publicId)}>
                                            <IconMail size={14} />
                                            Reenviar entradas
                                        </PanelButton>
                                    ) : null}
                                </div>
                                {selectedOrder.refundEligibility.allowed ? <RefundForm key={`${selectedOrder.publicId}-${selectedOrder.refunds.length}`} order={selectedOrder} onDone={(order) => { setSelectedOrder(order); void load(); }} /> : null}
                            </div>
                        ) : null}
                    </div>
                </div>
            ) : null}
        </div>
    );
}
