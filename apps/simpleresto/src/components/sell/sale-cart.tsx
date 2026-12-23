'use client';

import { useState } from 'react';
import { IconBasket, IconNote, IconStack2 } from '@tabler/icons-react';
import { PanelButton, PanelNotice } from '@simple/ui/panel';
import { QuantityStepper } from '@/components/table-order/quantity-stepper';
import { lineId, type ResolvedLine, type useOrderCart } from '@/components/table-order/use-order-cart';
import type { RestoTable } from '@/lib/resto-api';

export type SaleDestination = { channel: 'table' | 'counter' | 'takeaway'; tableId: string | null };

export function SaleCart({ cart, tables, destination, customerName, note, errors, error, busy, canCharge, money, onDestination, onCustomerName, onNote, onSend, courses, onCourses }: {
    cart: ReturnType<typeof useOrderCart>;
    tables: RestoTable[];
    destination: SaleDestination;
    customerName: string;
    note: string;
    errors: Record<string, string>;
    error: string | null;
    busy: boolean;
    canCharge: boolean;
    money: (amountMinor: number) => string;
    onDestination: (destination: SaleDestination) => void;
    onCustomerName: (value: string) => void;
    onNote: (value: string) => void;
    onSend: (thenCharge: boolean) => void;
    /** Tiempo de cada línea; null = todo sale junto. */
    courses: Record<string, number> | null;
    onCourses: (courses: Record<string, number> | null) => void;
}) {
    const onTable = destination.channel === 'table';
    const channels = [
        { id: 'counter' as const, label: 'En el local' },
        { id: 'takeaway' as const, label: 'Para llevar' },
        ...(tables.length > 0 || onTable ? [{ id: 'table' as const, label: 'Mesa' }] : []),
    ];
    const blocked = busy || cart.lines.length === 0 || cart.lines.some((line) => !line.available);
    return (
        <div className="grid gap-5">
            <div className="ro-segment rs-channels" role="tablist" aria-label="Tipo de venta">
                {channels.map(({ id, label }) => (
                    <button key={id} type="button" role="tab" aria-selected={destination.channel === id} disabled={busy} onClick={() => onDestination({ channel: id, tableId: null })}>{label}</button>
                ))}
            </div>
            {onTable ? (
                <label className="grid gap-1.5 text-sm font-medium">
                    Mesa
                    <select className="form-select" value={destination.tableId ?? ''} disabled={busy} onChange={(event) => onDestination({ channel: 'table', tableId: event.target.value || null })}>
                        <option value="">Elige la mesa</option>
                        {tables.map((table) => <option key={table.id} value={table.id}>{table.name}{table.state === 'free' ? '' : ' · ocupada'}</option>)}
                    </select>
                </label>
            ) : (
                <input className="form-input" value={customerName} maxLength={60} disabled={busy} onChange={(event) => onCustomerName(event.target.value)} placeholder="Nombre para llamar (opcional)" aria-label="Nombre del cliente" />
            )}

            {cart.lines.length === 0 ? (
                <div className="ro-empty"><IconBasket size={24} stroke={1.5} aria-hidden /><p>Toca un producto para agregarlo.</p></div>
            ) : (
                <ul className="grid gap-4">
                    {cart.lines.map((line) => <SaleLine key={line.id} line={line} error={errors[line.id]} busy={busy} money={money} onQuantity={cart.setQuantity}
                        onNote={(id, text) => {
                            // La nota es parte de la identidad de la línea: su tiempo la sigue.
                            if (courses?.[id]) onCourses({ ...courses, [lineId(line.productId, line.optionIds, text)]: courses[id] });
                            cart.setNote(id, text);
                        }}
                        course={onTable && courses ? courses[line.id] ?? 1 : null} onCourse={(course) => onCourses({ ...courses, [line.id]: course })} />)}
                </ul>
            )}

            {onTable && (courses || cart.lines.length > 1) ? (
                <button type="button" className="rp-text-button w-fit" disabled={busy} onClick={() => onCourses(courses ? null : {})}><IconStack2 size={16} stroke={1.8} /> {courses ? 'Enviar todo junto' : 'Separar en tiempos'}</button>
            ) : null}
            {cart.lines.length > 0 ? (
                <input className="form-input" value={note} maxLength={280} disabled={busy} onChange={(event) => onNote(event.target.value)} placeholder="Nota del pedido (opcional)" aria-label="Nota del pedido" />
            ) : null}
            <div className="flex items-baseline justify-between border-t border-border pt-4">
                <span className="text-sm text-fg-secondary">Total</span>
                <span className="font-display text-3xl font-semibold tracking-tight tabular-nums">{money(cart.estimateMinor)}</span>
            </div>
            {error ? <PanelNotice tone="error">{error}</PanelNotice> : null}
            <div className="grid gap-2">
                {onTable || !canCharge ? (
                    <PanelButton variant="primary" className="h-13 w-full text-base" loading={busy} disabled={blocked} onClick={() => onSend(false)}>Enviar pedido</PanelButton>
                ) : (
                    <>
                        <PanelButton variant="primary" className="h-13 w-full text-base" loading={busy} disabled={blocked} onClick={() => onSend(true)}>Cobrar</PanelButton>
                        <PanelButton variant="secondary" className="h-11 w-full" disabled={blocked} onClick={() => onSend(false)}>Enviar y cobrar después</PanelButton>
                    </>
                )}
            </div>
        </div>
    );
}

function SaleLine({ line, error, busy, money, onQuantity, onNote, course, onCourse }: {
    course: number | null;
    onCourse: (course: number) => void;
    line: ResolvedLine;
    error?: string;
    busy: boolean;
    money: (amountMinor: number) => string;
    onQuantity: (id: string, quantity: number) => void;
    onNote: (id: string, note: string | null) => void;
}) {
    const [editing, setEditing] = useState(false);
    const [text, setText] = useState(line.note ?? '');
    const save = () => {
        setEditing(false);
        onNote(line.id, text.trim() || null);
    };
    return (
        <li>
            <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                    <p className="text-[15px] font-semibold">{line.name}</p>
                    {line.options.length > 0 ? <p className="text-[13px] text-fg-secondary">{line.options.join(', ')}</p> : null}
                    {line.note && !editing ? <p className="ro-note text-[13px]">{line.note}</p> : null}
                </div>
                <span className="shrink-0 text-[15px] font-semibold tabular-nums">{line.available ? money(line.estimateMinor) : ''}</span>
            </div>
            {editing ? (
                <input
                    className="form-input mt-2"
                    value={text}
                    maxLength={140}
                    autoFocus
                    aria-label={`Nota para ${line.name}`}
                    placeholder="Ej.: sin azúcar"
                    onChange={(event) => setText(event.target.value)}
                    onBlur={save}
                    onKeyDown={(event) => event.key === 'Enter' && save()}
                />
            ) : (
                <div className="mt-1.5 flex items-center justify-between gap-3">
                    <QuantityStepper value={line.quantity} min={0} label={line.name} onChange={(quantity) => (busy ? undefined : onQuantity(line.id, quantity))} />
                    {line.available
                        ? <button type="button" className="rp-text-button" disabled={busy} onClick={() => { setText(line.note ?? ''); setEditing(true); }}><IconNote size={16} stroke={1.8} /> {line.note ? 'Cambiar nota' : 'Nota'}</button>
                        : <span className="text-sm font-medium text-(--color-error)">Ya no está disponible</span>}
                </div>
            )}
            {course !== null ? (
                <div className="rs-courses" role="group" aria-label={`Tiempo de ${line.name}`}>
                    <span className="text-[13px] text-fg-secondary">Tiempo</span>
                    {[1, 2, 3].map((value) => <button key={value} type="button" aria-pressed={course === value} disabled={busy} onClick={() => onCourse(value)}>{value}.º</button>)}
                </div>
            ) : null}
            {error ? <p className="mt-1 text-sm font-medium text-(--color-error)">{error}</p> : null}
        </li>
    );
}
