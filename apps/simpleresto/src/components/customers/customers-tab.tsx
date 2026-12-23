'use client';

import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { IconDownload, IconPlus, IconSearch, IconUsers } from '@tabler/icons-react';
import { FormError, PanelButton, PanelNotice, PanelScrollModal, SkeletonCard, SkeletonList, usePanelConfirm, useToast } from '@simple/ui/panel';
import { customersApi, type CustomerSort, type RestoCustomer, type RestoCustomerDetail } from '@/lib/customers-api';
import type { RestoLocation } from '@/lib/resto-api';
import { useIdempotentKey } from '@/lib/use-idempotent-key';
import { CustomerFormModal } from './customer-form-modal';

type Props = { location: RestoLocation; money: (amountMinor: number) => string };
const SORTS: Array<{ id: CustomerSort; label: string }> = [{ id: 'recent', label: 'Más recientes' }, { id: 'spent', label: 'Más gastan' }, { id: 'visits', label: 'Más piden' }];
const day = (iso: string, timezone: string) => new Intl.DateTimeFormat('es-CL', { day: 'numeric', month: 'short', year: 'numeric', timeZone: timezone }).format(new Date(iso));

export function CustomersTab({ location, money }: Props) {
    const { toast } = useToast();
    const [query, setQuery] = useState('');
    const [sort, setSort] = useState<CustomerSort>('recent');
    const [data, setData] = useState<{ total: number; items: RestoCustomer[] } | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [creating, setCreating] = useState(false);
    const [selected, setSelected] = useState<string | null>(null);
    const [version, setVersion] = useState(0);
    const reload = () => setVersion((current) => current + 1);

    useEffect(() => {
        let cancelled = false;
        const timer = window.setTimeout(() => void customersApi.list(location.id, query.trim(), sort).then((result) => {
            if (cancelled) return;
            if (result.ok) setData(result.data);
            setError(result.ok ? null : result.error.message);
        }), query ? 250 : 0);
        return () => { cancelled = true; window.clearTimeout(timer); };
    }, [location.id, query, sort, version]);

    const { loyalty } = location.settings;
    return (
        <div className="mt-6 grid grid-cols-1 gap-4">
            <div className="flex flex-wrap items-center gap-3">
                <label className="rp-search flex h-11 min-w-0 flex-1 basis-56 items-center gap-2 px-3.5"><IconSearch size={18} stroke={1.8} aria-hidden /><input className="h-full min-w-0 flex-1 bg-transparent text-sm outline-none" value={query} placeholder="Buscar por nombre o teléfono" aria-label="Buscar cliente" onChange={(event) => setQuery(event.target.value)} /></label>
                <a href={customersApi.exportUrl(location.id)} className="rp-ghost-link" title="Solo quienes aceptaron promociones"><IconDownload size={16} stroke={1.8} /> Exportar</a>
                <PanelButton variant="primary" className="h-11 px-4" onClick={() => setCreating(true)}><IconPlus size={18} /> Agregar cliente</PanelButton>
            </div>
            <div className="overflow-x-auto [scrollbar-width:none]"><div className="ro-segment" role="tablist" aria-label="Ordenar clientes">{SORTS.map((item) => <button key={item.id} type="button" role="tab" className="whitespace-nowrap" aria-selected={sort === item.id} onClick={() => setSort(item.id)}>{item.label}</button>)}</div></div>
            {error ? <PanelNotice tone="error">{error}</PanelNotice> : null}
            {!data ? error ? <PanelButton variant="secondary" className="justify-self-start" onClick={reload}>Reintentar</PanelButton> : <div role="status"><span className="sr-only">Cargando clientes…</span><SkeletonList /></div> : data.items.length === 0 ? query ? <p className="ro-empty">No encontramos a nadie con “{query}”.</p> : (
                <div className="rp-empty-hero grid justify-items-center gap-2 px-6 py-14 text-center">
                    <span className="rp-empty-icon"><IconUsers size={26} stroke={1.6} /></span>
                    <h2 className="mt-3 font-display text-2xl font-semibold tracking-tight">Conoce a quienes vuelven</h2>
                    <p className="max-w-md text-[15px] text-fg-secondary">Se suman solos desde el seguimiento de su pedido, o los agregas al cobrar. {loyalty.enabled ? '' : 'Activa el programa de fidelidad en Ajustes para darles un motivo.'}</p>
                </div>
            ) : (
                <>
                    <ul className="rp-surface rp-list">
                        {data.items.map((item) => (
                            <li key={item.id}>
                                <button type="button" className="rp-row flex-row! w-full items-center gap-4 px-4 py-3 text-left" onClick={() => setSelected(item.id)}>
                                    <span className="min-w-0 flex-1"><span className="block truncate text-sm font-semibold">{item.name}</span><span className="block truncate text-[13px] text-fg-muted tabular-nums">{item.phone}{item.lastOrderAt ? ` · última vez ${day(item.lastOrderAt, location.timezone)}` : ''}</span></span>
                                    {loyalty.enabled ? <span className="ro-status shrink-0" data-tone={item.points >= loyalty.goal ? 'success' : 'info'}>{item.points} {loyalty.kind === 'visits' ? item.points === 1 ? 'visita' : 'visitas' : item.points === 1 ? 'punto' : 'puntos'}</span> : null}
                                    <span className="hidden shrink-0 text-right sm:block"><span className="block text-sm font-semibold tabular-nums">{money(item.spentMinor)}</span><span className="block text-[13px] text-fg-muted">{item.orders} {item.orders === 1 ? 'pedido' : 'pedidos'}</span></span>
                                </button>
                            </li>
                        ))}
                    </ul>
                    <p className="text-[13px] text-fg-muted">{data.total > data.items.length ? `Mostramos ${data.items.length} de ${data.total}. Busca para encontrar a alguien más.` : `${data.total} ${data.total === 1 ? 'cliente' : 'clientes'}.`}</p>
                </>
            )}
            {creating ? <CustomerFormModal location={location} customer={null} onClose={() => setCreating(false)} onSaved={(created) => { setCreating(false); toast(`${created.name} ya es cliente.`, 'success'); reload(); }} /> : null}
            {selected ? <CustomerDetail key={selected} location={location} money={money} id={selected} onClose={() => setSelected(null)} onChanged={reload} /> : null}
        </div>
    );
}

const ENTRY_LABEL = { earn: 'Compra', redeem: 'Premio', adjust: 'Ajuste' } as const;

function CustomerDetail({ location, money, id, onClose, onChanged }: Props & { id: string; onClose: () => void; onChanged: () => void }) {
    const { toast } = useToast();
    const { confirm } = usePanelConfirm();
    const { keyFor } = useIdempotentKey('adjust-points');
    const [item, setItem] = useState<RestoCustomerDetail | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [editing, setEditing] = useState(false);
    const [adjusting, setAdjusting] = useState(false);
    const [amount, setAmount] = useState('');
    const [reason, setReason] = useState('');
    const [busy, setBusy] = useState(false);
    const load = useCallback(async () => {
        const result = await customersApi.get(location.id, id);
        if (result.ok) setItem(result.data);
        else setError(result.error.message);
    }, [id, location.id]);
    useEffect(() => void load(), [load]);

    async function adjust(event: FormEvent) {
        event.preventDefault();
        const points = Number(amount);
        if (busy || !Number.isInteger(points) || points === 0 || reason.trim().length < 2) return setError('Escribe cuánto sumar o restar y el motivo.');
        setBusy(true);
        const body = { points, reason: reason.trim() };
        const result = await customersApi.adjustPoints(location.id, id, body, keyFor({ ...body, from: item?.points }));
        setBusy(false);
        if (!result.ok) return setError(result.error.message);
        setError(null);
        setAdjusting(false);
        setAmount('');
        setReason('');
        void load();
        onChanged();
    }

    async function remove() {
        if (!item || !await confirm({ title: `¿Borrar los datos de ${item.name}?`, message: 'Se borran su ficha, sus puntos y reservas, y su nombre y teléfono en los pedidos. Las ventas se conservan. No se puede deshacer.', confirmLabel: 'Borrar datos', tone: 'danger' })) return;
        setBusy(true);
        const result = await customersApi.remove(location.id, id);
        setBusy(false);
        if (!result.ok) return setError(result.error.message);
        toast('Datos borrados.', 'success');
        onChanged();
        onClose();
    }

    if (editing && item) return <CustomerFormModal location={location} customer={item} onClose={() => setEditing(false)} onSaved={() => { setEditing(false); void load(); onChanged(); }} />;
    const { loyalty } = location.settings;
    const unit = loyalty.kind === 'visits' ? 'visitas' : 'puntos';
    return (
        <PanelScrollModal open onClose={() => (busy ? undefined : onClose())} title={item?.name ?? 'Cliente'} size="lg">
            {!item ? error ? <PanelNotice tone="error">{error}</PanelNotice> : <SkeletonCard /> : (
                <div className="grid grid-cols-1 gap-7">
                    <div>
                        <p className="text-sm text-fg-secondary tabular-nums"><a className="underline underline-offset-4" href={`tel:${item.phone}`}>{item.phone}</a>{item.email ? ` · ${item.email}` : ''}</p>
                        <p className="mt-1 text-[13px] text-fg-muted">Cliente desde {day(item.since, location.timezone)} · {item.marketing ? 'acepta promociones' : 'sin promociones'}</p>
                        {item.notes ? <p className="ro-order-note mt-3 text-sm">{item.notes}</p> : null}
                    </div>
                    <dl className="grid grid-cols-3 gap-3 text-sm">
                        <div><dt className="text-fg-muted">Gastado</dt><dd className="mt-0.5 font-display text-xl font-semibold tabular-nums">{money(item.spentMinor)}</dd></div>
                        <div><dt className="text-fg-muted">Pedidos</dt><dd className="mt-0.5 font-display text-xl font-semibold tabular-nums">{item.orders}</dd></div>
                        <div><dt className="text-fg-muted">{loyalty.kind === 'visits' ? 'Visitas' : 'Puntos'}</dt><dd className="mt-0.5 font-display text-xl font-semibold tabular-nums">{item.points}</dd></div>
                    </dl>
                    {item.favorites.length > 0 ? <div><h3 className="text-sm font-semibold">Lo que más pide</h3><div className="mt-2 flex flex-wrap gap-2">{item.favorites.map((favorite) => <span key={favorite.name} className="ro-status" data-tone="info">{favorite.name} · {favorite.quantity}</span>)}</div></div> : null}
                    {item.noShows > 0 ? <PanelNotice tone="warning">No llegó a {item.noShows} {item.noShows === 1 ? 'reserva' : 'reservas'}.</PanelNotice> : null}
                    {item.recentOrders.length > 0 ? (
                        <div><h3 className="mb-2 text-sm font-semibold">Últimos pedidos</h3><ul className="rp-surface rp-list">{item.recentOrders.slice(0, 5).map((order) => <li key={order.id} className="rp-row flex-row! items-center justify-between gap-4 px-4 py-2.5 text-sm"><span>#{order.number} <span className="text-fg-muted">· {day(order.placedAt, location.timezone)}{order.status === 'cancelled' ? ' · anulado' : ''}</span></span><span className="font-semibold tabular-nums">{money(order.totalMinor)}</span></li>)}</ul></div>
                    ) : null}
                    {item.entries.length > 0 ? (
                        <div><h3 className="mb-2 text-sm font-semibold">Movimientos de {unit}</h3><ul className="rp-surface rp-list">{item.entries.slice(0, 8).map((entry) => <li key={entry.id} className="rp-row flex-row! items-center justify-between gap-4 px-4 py-2.5 text-sm"><span className="min-w-0 truncate">{entry.reason ?? ENTRY_LABEL[entry.kind]} <span className="text-fg-muted">{entry.orderNumber ? `· #${entry.orderNumber} ` : ''}· {day(entry.createdAt, location.timezone)}</span></span><span className="font-semibold tabular-nums">{entry.points > 0 ? '+' : ''}{entry.points}</span></li>)}</ul></div>
                    ) : null}
                    {adjusting ? (
                        <form onSubmit={adjust} className="grid gap-3 rounded-2xl border border-border p-4 sm:grid-cols-[120px_minmax(0,1fr)_auto] sm:items-end">
                            <label className="text-sm font-medium">Sumar o restar<input className="form-input mt-2 tabular-nums" inputMode="text" placeholder="Ej.: -2" maxLength={7} value={amount} autoFocus onChange={(event) => setAmount(event.target.value.replace(/[^\d-]/g, ''))} /></label>
                            <label className="text-sm font-medium">Motivo<input className="form-input mt-2" maxLength={120} value={reason} onChange={(event) => setReason(event.target.value)} /></label>
                            <PanelButton type="submit" variant="secondary" className="h-11" loading={busy}>Guardar</PanelButton>
                        </form>
                    ) : null}
                    {error ? <FormError>{error}</FormError> : null}
                    <div className="flex flex-wrap gap-2">
                        <PanelButton variant="secondary" className="h-11" onClick={() => setEditing(true)}>Editar</PanelButton>
                        {adjusting ? null : <PanelButton variant="secondary" className="h-11" onClick={() => setAdjusting(true)}>Ajustar {unit}</PanelButton>}
                        <button type="button" className="rp-text-button ml-auto text-(--color-error)" disabled={busy} onClick={() => void remove()}>Borrar sus datos</button>
                    </div>
                </div>
            )}
        </PanelScrollModal>
    );
}
