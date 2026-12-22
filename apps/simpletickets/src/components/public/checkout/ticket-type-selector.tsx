'use client';

import Link from 'next/link';
import { useState } from 'react';
import { IconArmchair, IconMinus, IconPlus, IconTicket, IconUsers } from '@tabler/icons-react';
import type { TicketTicketTypeView } from '@simple/types';
import { requestAccess } from '@/lib/tickets-public-api';
import { formatClp, formatShortDate, plural } from '@/lib/format';
import { typeAvailable, type Checkout } from './use-checkout';

export function QtyStepper({ label, value, onChange, canAdd }: { label: string; value: number; onChange: (delta: number) => void; canAdd: boolean }) {
    return (
        <div className="flex items-center gap-1.5">
            <button type="button" disabled={value === 0} onClick={() => onChange(-1)} aria-label={`Quitar ${label}`} className="tk-step">
                <IconMinus size={14} />
            </button>
            <span aria-live="polite" className="tickets-nums w-6 text-center text-sm font-semibold text-(--fg)">{value}</span>
            <button type="button" disabled={!canAdd} onClick={() => onChange(1)} aria-label={`Agregar ${label}`} className="tk-step">
                <IconPlus size={14} />
            </button>
        </div>
    );
}

function AccessRequestForm({ slug, type }: { slug: string; type: TicketTicketTypeView }) {
    const [open, setOpen] = useState(false);
    const [form, setForm] = useState({ fullName: '', email: '', message: '', quantity: 1 });
    const [status, setStatus] = useState<{ ok: boolean; text: string } | null>(null);
    const [busy, setBusy] = useState(false);

    if (status?.ok) return <p className="tk-ok mt-3">{status.text}</p>;
    if (!open) return <button type="button" className="tk-btn-ghost mt-3 w-full" onClick={() => setOpen(true)}>Solicitar acceso</button>;

    async function send(e: React.FormEvent) {
        e.preventDefault();
        setBusy(true);
        try {
            await requestAccess(slug, { ticketTypeId: type.id, ...form });
            setStatus({ ok: true, text: 'Solicitud enviada. Si el organizador la aprueba, te llegará un enlace para completar tu entrada.' });
        } catch (err) {
            setStatus({ ok: false, text: err instanceof Error ? err.message : 'No pudimos enviar tu solicitud.' });
        } finally {
            setBusy(false);
        }
    }

    return (
        <form onSubmit={send} className="mt-3 space-y-2">
            <input required minLength={2} className="tk-input" aria-label="Tu nombre" placeholder="Tu nombre" value={form.fullName} onChange={(e) => setForm({ ...form, fullName: e.target.value })} />
            <input required type="email" className="tk-input" aria-label="Tu correo" placeholder="tu@correo.cl" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
            <textarea rows={2} className="tk-area" aria-label="Mensaje para el organizador" placeholder="Cuéntale al organizador quién eres (opcional)" value={form.message} onChange={(e) => setForm({ ...form, message: e.target.value })} />
            <div className="flex items-center gap-2">
                <input type="number" min={1} max={type.maxPerOrder} aria-label="Cantidad" className="tk-input tickets-nums max-w-20" value={form.quantity} onChange={(e) => setForm({ ...form, quantity: Math.max(1, Number(e.target.value) || 1) })} />
                <button type="submit" disabled={busy} className="tk-btn flex-1">{busy ? 'Enviando…' : 'Enviar solicitud'}</button>
            </div>
            {status ? <p className="tk-error">{status.text}</p> : null}
        </form>
    );
}

function availabilityChip(type: TicketTicketTypeView, notYet: boolean, closed: boolean) {
    const available = typeAvailable(type);
    if (available === 0) return <span className="rounded-full bg-(--color-error-bg) px-2 py-0.5 text-[11px] font-semibold text-(--color-error-text)">Agotada</span>;
    if (notYet) return <span className="tk-chip">Desde el {formatShortDate(type.salesStartAt!)}</span>;
    if (closed) return <span className="tk-chip">Venta cerrada</span>;
    return available <= 15 ? <span className="tk-chip-accent tickets-nums">Últimas {available}</span> : null;
}

export function TicketTypeSelector({ checkout }: { checkout: Checkout }) {
    const { event, types, quantities, updateQty, customPrices, setCustomPrices, seatedTypeIds, hasAccessPass } = checkout;
    const now = Date.now();
    return (
        <div className="space-y-2.5">
            {types.map((type) => {
                const available = typeAvailable(type);
                const qty = quantities[type.id] ?? 0;
                const phase = type.currentPhase;
                const nextPrice = type.basePrice ?? type.price;
                const notYet = Boolean(type.salesStartAt && Date.parse(type.salesStartAt) > now);
                const closed = Boolean(type.salesEndAt && Date.parse(type.salesEndAt) < now);
                const locked = type.requiresApproval && !hasAccessPass;
                return (
                    <div key={type.id} className={`rounded-xl border p-3.5 transition ${qty > 0 ? 'border-(--accent-border) bg-(--accent-soft)' : 'border-(--border) bg-(--bg-subtle)'}`}>
                        <div className="flex items-center justify-between gap-3">
                            <div className="min-w-0 flex-1">
                                <p className="text-sm font-semibold text-(--fg)">{type.name}</p>
                                {type.description ? <p className="mt-0.5 text-xs text-(--fg-muted)">{type.description}</p> : null}
                                <div className="mt-1.5 flex flex-wrap items-center gap-2">
                                    <span className="tickets-nums text-sm font-semibold text-(--fg)">
                                        {type.flexiblePrice && type.price > 0 ? 'Desde ' : ''}{type.price === 0 ? 'Gratis' : formatClp(type.price)}
                                    </span>
                                    {phase && nextPrice > type.price ? <s className="tickets-nums text-xs text-(--fg-muted)">{formatClp(nextPrice)}</s> : null}
                                    {phase ? <span className="tk-chip-accent">{phase.name}</span> : null}
                                    {availabilityChip(type, notYet, closed)}
                                </div>
                                {phase && (phase.endsAt || phase.remaining != null) ? (
                                    <p className="tk-hint">
                                        {[phase.remaining != null && phase.remaining <= 50 ? `Quedan ${phase.remaining} a este precio` : '', phase.endsAt ? `Este precio rige hasta el ${formatShortDate(phase.endsAt)}` : ''].filter(Boolean).join('. ') || 'Precio por tiempo limitado'}.
                                    </p>
                                ) : null}
                                {(type.admitsPerUnit ?? 1) > 1 ? (
                                    <p className="tk-hint inline-flex items-center gap-1"><IconUsers size={13} />Incluye {type.admitsPerUnit} entradas</p>
                                ) : null}
                                {type.passEvents?.length ? (
                                    <p className="tk-hint">
                                        <IconTicket size={13} className="mr-1 inline" />Abono: también entras a{' '}
                                        {type.passEvents.map((e, i) => <span key={e.id}>{i ? ', ' : ''}<Link className="underline" href={`/evento/${e.slug}`}>{e.title}</Link></span>)}
                                    </p>
                                ) : null}
                            </div>
                            {locked ? null : seatedTypeIds.has(type.id) ? (
                                <span className="tk-chip tickets-nums"><IconArmchair size={13} />{qty > 0 ? `${plural(qty, 'elegida')}` : 'Elige en el mapa'}</span>
                            ) : (
                                <QtyStepper label={type.name} value={qty} onChange={(delta) => updateQty(type, delta)} canAdd={!notYet && !closed && qty < Math.min(available, type.maxPerOrder)} />
                            )}
                        </div>
                        {type.flexiblePrice && qty > 0 ? (
                            <label className="mt-3 block border-t border-(--border) pt-3">
                                <span className="tk-label">Pagas lo que quieras, desde {formatClp(type.price)} por entrada</span>
                                <input type="number" inputMode="numeric" min={type.price} step={500} className="tk-input tickets-nums"
                                    value={customPrices[type.id] ?? type.price}
                                    onChange={(e) => setCustomPrices((prev) => ({ ...prev, [type.id]: Math.round(Number(e.target.value) || 0) }))}
                                    onBlur={() => setCustomPrices((prev) => ({ ...prev, [type.id]: Math.max(type.price, prev[type.id] ?? type.price) }))} />
                            </label>
                        ) : null}
                        {locked && available > 0 ? <AccessRequestForm slug={event.slug} type={type} /> : null}
                    </div>
                );
            })}
        </div>
    );
}
