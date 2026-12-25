'use client';

import { useEffect, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { IconArrowsExchange, IconBellRinging, IconCopy, IconDownload, IconExternalLink, IconPlus, IconPrinter, IconRefresh, IconTrash } from '@tabler/icons-react';
import { formatMoney, type CurrencyCode } from '@simple/utils';
import { PanelButton, PanelField, PanelScrollModal, usePanelConfirm, useToast } from '@simple/ui/panel';
import { FieldControl } from '@/components/ui/field-control';
import { ORDER_STATUS_LABEL, ORDER_STATUS_TONE } from '@/components/orders/order-card';
import { courseLabel } from '@/components/orders/order-place';
import { clockLabel } from '@/components/orders/use-now';
import { createIdempotencyKey, restoOrderingApi, type RestoLocation, type RestoOrder, type RestoTable, type RestoTableCall } from '@/lib/resto-api';
import { CheckoutModal } from '@/components/till/checkout-modal';
import { printBill } from '@/lib/print-ticket';
import { MoveTableModal } from './move-table-modal';
import { downloadTableQrPng, TableQr, tableOrderUrl } from './table-qr';

export const TABLE_STATE_LABEL: Record<RestoTable['state'], string> = {
    free: 'Libre',
    ready: 'Listo para llevar',
    new_order: 'Pedido nuevo',
    occupied: 'Ocupada',
    to_collect: 'Por cobrar',
    paid: 'Pagada',
};

export function TableDetailModal({
    table,
    calls,
    tables,
    orders,
    location,
    canCharge,
    canManage,
    canOperate,
    onClose,
    onTableChanged,
    onTableRemoved,
    onOrdersChanged,
    onAttend,
}: {
    table: RestoTable | null;
    calls: RestoTableCall[];
    tables: RestoTable[];
    orders: RestoOrder[];
    location: RestoLocation;
    canCharge: boolean;
    canManage: boolean;
    canOperate: boolean;
    onClose: () => void;
    onTableChanged: (table: RestoTable) => void;
    onTableRemoved: (tableId: string) => void;
    onOrdersChanged: () => void;
    onAttend: (tableId: string) => void;
}) {
    const { toast } = useToast();
    const { confirm } = usePanelConfirm();
    const [origin, setOrigin] = useState('');
    const [busy, setBusy] = useState(false);
    const [charging, setCharging] = useState(false);
    const [moving, setMoving] = useState(false);
    const [editing, setEditing] = useState(false);
    const [name, setName] = useState('');
    const [zone, setZone] = useState('');
    const [capacity, setCapacity] = useState('');
    const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

    useEffect(() => setOrigin(window.location.origin), []);
    useEffect(() => {
        if (!table) return;
        setEditing(false);
        setCharging(false);
        setMoving(false);
        setName(table.name);
        setZone(table.zone ?? '');
        setCapacity(table.capacity ? String(table.capacity) : '');
        setFieldErrors({});
    }, [table?.id]);

    if (!table) return null;
    const current = table;
    const { id: locationId, slug, currency, timezone } = location;
    /** Falta cobrar y la caja está activa. */
    const owes = location.flags.settlement && current.unpaidTotalMinor > 0;
    const url = origin ? tableOrderUrl(origin, slug, current.publicToken) : '';
    const money = (amountMinor: number) => formatMoney({ amountMinor, currency: currency as CurrencyCode });

    async function copyLink() {
        try {
            await navigator.clipboard.writeText(url);
            toast('Enlace de la mesa copiado.', 'success');
        } catch {
            toast('No pudimos copiar el enlace.', 'error');
        }
    }

    async function fire(order: RestoOrder) {
        setBusy(true);
        const result = await restoOrderingApi.fireOrder(locationId, order.id, createIdempotencyKey('fire-order'));
        setBusy(false);
        toast(result.ok ? `${courseLabel(order.course)} en marcha.` : result.error.message, result.ok ? 'success' : 'error');
        onOrdersChanged();
    }

    async function freeTable() {
        const accepted = await confirm(owes ? {
            title: `¿Liberar ${current.name} sin cobrar?`,
            message: `Quedan ${money(current.unpaidTotalMinor)} sin cobrar. No se registra ningún cobro y la caja no lo suma.`,
            confirmLabel: 'Liberar sin cobrar',
            tone: 'danger',
        } : {
            title: `¿Liberar ${current.name}?`,
            message: `Se cierran ${current.openOrders === 1 ? 'su pedido abierto' : `sus ${current.openOrders} pedidos abiertos`}. Úsalo cuando la mesa ya pagó y se fue.`,
            confirmLabel: 'Liberar mesa',
        });
        if (!accepted) return;
        setBusy(true);
        const result = await restoOrderingApi.closeTable(locationId, current.id, owes, createIdempotencyKey('close-table'));
        setBusy(false);
        if (!result.ok) {
            toast(result.error.message, 'error');
            return;
        }
        onTableChanged(result.data);
        onOrdersChanged();
        toast(`${current.name} quedó libre.`, 'success');
    }

    async function regenerate() {
        const accepted = await confirm({
            title: '¿Generar un QR nuevo?',
            message: 'El QR impreso de esta mesa dejará de funcionar. Úsalo si se perdió o alguien lo copió.',
            confirmLabel: 'Generar QR nuevo',
            tone: 'danger',
        });
        if (!accepted) return;
        setBusy(true);
        const result = await restoOrderingApi.regenerateQr(locationId, current.id, current.version, createIdempotencyKey('regenerate-qr'));
        setBusy(false);
        if (!result.ok) {
            toast(result.error.code === 'version_conflict' ? 'La mesa cambió en otro dispositivo. Vuelve a intentarlo.' : result.error.message, 'error');
            onOrdersChanged();
            return;
        }
        onTableChanged(result.data);
        toast('QR nuevo listo. Imprímelo de nuevo.', 'success');
    }

    async function archive() {
        const accepted = await confirm({
            title: `¿Eliminar ${current.name}?`,
            message: 'La mesa sale del mapa y su QR deja de funcionar. Los pedidos pasados se conservan.',
            confirmLabel: 'Eliminar',
            tone: 'danger',
        });
        if (!accepted) return;
        setBusy(true);
        const result = await restoOrderingApi.archiveTable(locationId, current.id, current.version, createIdempotencyKey('archive-table'));
        setBusy(false);
        if (!result.ok) {
            toast(result.error.message, 'error');
            return;
        }
        onTableRemoved(current.id);
        toast(`${current.name} eliminada.`, 'success');
    }

    async function saveEdit(event: FormEvent) {
        event.preventDefault();
        const capacityValue = capacity.trim() ? Number(capacity) : null;
        if (capacityValue !== null && (!Number.isInteger(capacityValue) || capacityValue < 1 || capacityValue > 99)) {
            setFieldErrors({ capacity: 'Usa un número entre 1 y 99.' });
            return;
        }
        setBusy(true);
        setFieldErrors({});
        const result = await restoOrderingApi.updateTable(locationId, current.id, {
            expectedVersion: current.version,
            name: name.trim(),
            zone: zone.trim() || null,
            capacity: capacityValue,
        }, createIdempotencyKey('update-table'));
        setBusy(false);
        if (!result.ok) {
            setFieldErrors(result.error.details?.fieldErrors ?? { name: result.error.message });
            return;
        }
        onTableChanged(result.data);
        setEditing(false);
        toast('Mesa actualizada.', 'success');
    }

    if (moving) {
        return (
            <MoveTableModal
                locationId={locationId}
                table={current}
                tables={tables}
                onClose={() => setMoving(false)}
                onMoved={(target, joined) => {
                    onTableChanged(target);
                    onOrdersChanged();
                    toast(joined ? `Cuentas unidas en ${target.name}.` : `Ahora están en ${target.name}.`, 'success');
                    onClose();
                }}
            />
        );
    }

    if (charging) {
        return (
            <CheckoutModal
                open
                location={location}
                orders={orders}
                table={current}
                onClose={() => setCharging(false)}
                onTableFreed={(freed) => {
                    onTableChanged(freed);
                    onClose();
                }}
            />
        );
    }

    return (
        <PanelScrollModal
            open
            onClose={() => (busy ? undefined : onClose())}
            title={current.name}
            size="3xl"
        >
            {/* En el teléfono los pedidos van primero; el QR queda debajo. */}
            <div className="grid gap-8 sm:grid-cols-[220px_minmax(0,1fr)]">
                <aside className="order-last mx-auto grid w-full max-w-[13.75rem] content-start gap-4 sm:order-first">
                    <div className="simple-light ro-qr-card">
                        <TableQr value={url || current.publicToken} label={`Código QR de ${current.name}`} />
                        <p className="mt-3 text-center text-sm font-semibold">{current.name}</p>
                        <p className="text-center text-sm text-fg-muted">Escanea para ver el menú y pedir</p>
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                        <PanelButton variant="secondary" className="h-10" onClick={() => void downloadTableQrPng(url, `qr-${slug}-${current.name.toLowerCase().replace(/\s+/g, '-')}.png`)} disabled={!url}>
                            <IconDownload size={16} stroke={1.8} /> PNG
                        </PanelButton>
                        <PanelButton variant="secondary" className="h-10" onClick={() => void copyLink()} disabled={!url}>
                            <IconCopy size={16} stroke={1.8} /> Enlace
                        </PanelButton>
                    </div>
                    <a href={url || '#'} target="_blank" rel="noopener noreferrer" className="rp-ghost-link h-10! justify-center text-sm">
                        <IconExternalLink size={16} stroke={1.8} /> Probar como cliente
                    </a>
                </aside>

                <div className="grid min-w-0 content-start gap-6">
                    {calls.length > 0 ? (
                        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-(--accent-soft) px-4 py-3">
                            <p className="flex items-center gap-2 text-sm font-semibold"><IconBellRinging size={18} stroke={1.8} aria-hidden /> {calls.map((call) => `${call.kind === 'bill' ? 'Pide la cuenta' : 'Llama al garzón'} desde las ${clockLabel(call.createdAt, timezone)}`).join(', ')}</p>
                            {canOperate ? <PanelButton variant="secondary" className="h-10" onClick={() => onAttend(current.id)}>Atendido</PanelButton> : null}
                        </div>
                    ) : null}
                    {current.nextReservation ? <p className="rounded-2xl bg-(--bg-muted) px-4 py-3 text-sm"><strong className="font-semibold">Reservada a las {clockLabel(current.nextReservation.startsAt, timezone)}</strong>, {current.nextReservation.name}, {current.nextReservation.partySize} {current.nextReservation.partySize === 1 ? 'persona' : 'personas'}</p> : null}
                    <div className="flex flex-wrap items-center justify-between gap-3">
                        <div className="flex items-center gap-2">
                            <span className="ro-table-state" data-state={current.state}>{TABLE_STATE_LABEL[current.state]}</span>
                            {current.zone ? <span className="text-sm text-fg-muted">{current.zone}</span> : null}
                            {current.capacity ? <span className="text-sm text-fg-muted">{current.capacity} personas</span> : null}
                        </div>
                        {owes && canCharge ? (
                            <PanelButton variant="primary" className="h-11 px-5" onClick={() => setCharging(true)} disabled={busy}>
                                Cobrar {money(current.unpaidTotalMinor)}
                            </PanelButton>
                        ) : canOperate && current.openOrders > 0 && !owes ? (
                            <PanelButton variant="primary" className="h-11 px-5" onClick={() => void freeTable()} disabled={busy}>
                                {location.flags.settlement ? 'Liberar mesa' : `Liberar mesa, ${money(current.openTotalMinor)}`}
                            </PanelButton>
                        ) : null}
                    </div>

                    {canOperate && (location.flags.pos || orders.length > 0) ? (
                        <div className="flex flex-wrap gap-2">
                            {location.flags.pos && location.flags.catalog ? <Link href={`/panel/vender?mesa=${current.id}`} className="rp-ghost-link"><IconPlus size={16} stroke={2} /> Agregar productos</Link> : null}
                            {orders.length > 0 && tables.length > 1 ? <button type="button" className="rp-ghost-link" disabled={busy} onClick={() => setMoving(true)}><IconArrowsExchange size={16} stroke={1.8} /> Cambiar o unir</button> : null}
                            {orders.length > 0 ? <button type="button" className="rp-ghost-link" onClick={() => void printBill(location, current.name, orders)}><IconPrinter size={16} stroke={1.8} /> Precuenta</button> : null}
                        </div>
                    ) : null}

                    <section>
                        <h3 className="rp-eyebrow mb-2">Pedidos abiertos</h3>
                        {orders.length === 0 ? (
                            <p className="rp-surface rp-dashed px-4 py-5 text-sm text-fg-muted">
                                Sin pedidos abiertos. Cuando alguien escanee el QR y pida, aparece aquí al instante.
                            </p>
                        ) : (
                            <ul className="rp-surface rp-list">
                                {orders.map((order) => (
                                    <li key={order.id} className="rp-row">
                                        <div className="min-w-0 flex-1">
                                            <p className="flex items-center gap-2 text-sm font-semibold">
                                                #{order.number}
                                                <span className="ro-status" data-tone={order.held ? 'muted' : ORDER_STATUS_TONE[order.status]}>{order.held ? `${courseLabel(order.course)} en espera` : ORDER_STATUS_LABEL[order.status]}</span>
                                                {order.paidAt ? <span className="ro-status" data-tone="success">Pagado</span> : null}
                                                <span className="text-sm font-normal text-fg-muted">{clockLabel(order.placedAt, timezone)}</span>
                                            </p>
                                            <p className="mt-0.5 truncate text-sm text-fg-secondary">
                                                {order.items.map((item) => `${item.quantity}× ${item.name}`).join(', ')}
                                            </p>
                                        </div>
                                        {order.held && canOperate ? <PanelButton variant="secondary" className="h-10" disabled={busy} onClick={() => void fire(order)}>Marchar</PanelButton> : null}
                                        <span className="text-right text-sm font-semibold tabular-nums">
                                            {money(order.totalMinor)}
                                            {order.paidMinor > 0 && order.dueMinor > 0 ? <span className="block text-sm font-normal text-fg-muted">faltan {money(order.dueMinor)}</span> : order.discountMinor > 0 ? <span className="block text-sm font-normal text-fg-muted">con descuento</span> : null}
                                        </span>
                                    </li>
                                ))}
                            </ul>
                        )}
                        {owes && canManage ? (
                            <button type="button" className="rp-text-button mt-2 text-fg-secondary!" onClick={() => void freeTable()} disabled={busy}>
                                Liberar sin cobrar
                            </button>
                        ) : null}
                    </section>

                    {canManage ? (
                        <section className="border-t pt-6 border-border">
                            {editing ? (
                                <form onSubmit={saveEdit} noValidate className="grid gap-4 sm:grid-cols-3">
                                    <PanelField label="Nombre" required>
                                        <FieldControl error={fieldErrors.name}>
                                            <input className="form-input" value={name} onChange={(event) => setName(event.target.value)} maxLength={40} aria-invalid={Boolean(fieldErrors.name)} />
                                        </FieldControl>
                                    </PanelField>
                                    <PanelField label="Zona">
                                        <input className="form-input" value={zone} onChange={(event) => setZone(event.target.value)} maxLength={40} />
                                    </PanelField>
                                    <PanelField label="Personas">
                                        <FieldControl error={fieldErrors.capacity}>
                                            <input className="form-input tabular-nums" inputMode="numeric" value={capacity} onChange={(event) => setCapacity(event.target.value.replace(/\D/g, ''))} aria-invalid={Boolean(fieldErrors.capacity)} />
                                        </FieldControl>
                                    </PanelField>
                                    <div className="flex gap-2 sm:col-span-3 sm:justify-end">
                                        <PanelButton variant="secondary" className="h-10" onClick={() => setEditing(false)} disabled={busy}>Cancelar</PanelButton>
                                        <PanelButton type="submit" variant="primary" className="h-10 px-5" loading={busy}>Guardar</PanelButton>
                                    </div>
                                </form>
                            ) : (
                                <div className="flex flex-wrap gap-2">
                                    <PanelButton variant="secondary" className="h-10" onClick={() => setEditing(true)} disabled={busy}>Editar mesa</PanelButton>
                                    <PanelButton variant="secondary" className="h-10" onClick={() => void regenerate()} disabled={busy}>
                                        <IconRefresh size={16} stroke={1.8} /> QR nuevo
                                    </PanelButton>
                                    <button type="button" className="rp-text-button ml-auto text-(--color-error)!" onClick={() => void archive()} disabled={busy}>
                                        <IconTrash size={16} stroke={1.8} /> Eliminar
                                    </button>
                                </div>
                            )}
                        </section>
                    ) : null}
                </div>
            </div>
        </PanelScrollModal>
    );
}
