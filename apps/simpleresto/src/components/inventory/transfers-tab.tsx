'use client';

import { useCallback, useState, type FormEvent } from 'react';
import { IconArrowDownLeft, IconArrowUpRight, IconPlus, IconTruck } from '@tabler/icons-react';
import { PanelButton, PanelField, PanelNotice, PanelScrollModal, PanelSelect, usePanelConfirm, useToast } from '@simple/ui/panel';
import { FormSubmit } from '@/components/ui/form-submit';
import { inventoryApi, type RestoInventory, type RestoTransfer } from '@/lib/inventory-api';
import { createIdempotencyKey, type RestoLocation } from '@/lib/resto-api';
import { bestUnit, displayUnit, formatQuantity, parseQuantity, quantityText } from '@/lib/units';
import { useIdempotentKey } from '@/lib/use-idempotent-key';
import { IngredientLines, lineQuantity, linesProblem, type IngredientLine } from './ingredient-lines';
import { useLoad } from './inventory-tabs';
import { QuantityInput, type QuantityDraft } from './quantity-input';

/** Mercadería entre locales: sale al enviarla y entra cuando el otro local confirma lo que llegó. */
export function TransfersTab({ location, locations, inventory, onChanged }: { location: RestoLocation; locations: RestoLocation[]; inventory: RestoInventory; onChanged: () => Promise<void> }) {
    const { toast } = useToast();
    const { confirm } = usePanelConfirm();
    const { data, fallback, reload } = useLoad<RestoTransfer[]>(useCallback(() => inventoryApi.transfers(location.id), [location.id]), inventory);
    const [sending, setSending] = useState(false);
    const [receiving, setReceiving] = useState<RestoTransfer | null>(null);
    if (!data) return fallback;
    const targets = locations.filter((item) => item.id !== location.id && item.currency === location.currency && item.settings.capabilities.hasInventory);
    const incoming = data.filter((item) => item.direction === 'in' && item.status === 'sent');
    const rest = data.filter((item) => !incoming.includes(item));
    const date = new Intl.DateTimeFormat('es-CL', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: location.timezone });
    const summary = (item: RestoTransfer) => item.lines.map((line) => `${formatQuantity(line.quantity, line.unit)} de ${line.name.toLocaleLowerCase('es')}`).join(', ');
    const done = (message: string) => {
        setSending(false);
        setReceiving(null);
        toast(message, 'success');
        void reload();
        void onChanged();
    };

    async function cancel(item: RestoTransfer) {
        if (!await confirm({ title: `¿Cancelar el envío a ${item.otherLocation}?`, message: 'Los ingredientes vuelven a las existencias de este local.', confirmLabel: 'Cancelar envío', tone: 'danger' })) return;
        const result = await inventoryApi.cancelTransfer(location.id, item.id, createIdempotencyKey('cancel-transfer'));
        if (result.ok) done('Envío cancelado.');
        else {
            toast(result.error.message, 'error');
            void reload();
        }
    }

    return (
        <>
            <div className="mt-8 flex flex-wrap items-center justify-between gap-3">
                <p className="text-sm text-fg-secondary">{targets.length > 0 ? 'Envía ingredientes o preparaciones a otro de tus locales.' : 'Activa el inventario en otro de tus locales para poder enviarle.'}</p>
                <PanelButton variant="primary" className="h-11 px-5" disabled={targets.length === 0 || inventory.ingredients.length === 0} onClick={() => setSending(true)}><IconPlus size={18} stroke={2} /> Enviar a otro local</PanelButton>
            </div>
            {incoming.length > 0 ? (
                <section className="mt-6" aria-label="Por recibir">
                    <h2 className="font-display text-lg font-semibold tracking-tight">Por recibir</h2>
                    <ul className="rp-surface rp-list mt-3">
                        {incoming.map((item) => (
                            <li key={item.id} className="rp-row flex flex-wrap items-center gap-x-4 gap-y-3 px-4 py-3">
                                <div className="min-w-0 flex-1 basis-56">
                                    <p className="text-sm font-semibold">Desde {item.otherLocation}</p>
                                    <p className="text-[13px] text-fg-muted">{date.format(new Date(item.sentAt))} · {summary(item)}</p>
                                    {item.note ? <p className="mt-0.5 text-[13px] text-fg-secondary">“{item.note}”</p> : null}
                                </div>
                                <PanelButton variant="primary" className="h-10 px-4" onClick={() => setReceiving(item)}>Recibir</PanelButton>
                            </li>
                        ))}
                    </ul>
                </section>
            ) : null}
            {rest.length === 0 ? incoming.length > 0 ? null : <div className="ro-empty mt-4"><IconTruck size={22} stroke={1.5} /><p>Todavía no hay traslados.</p></div> : (
                <ul className="rp-surface rp-list mt-6">
                    {rest.map((item) => {
                        const missing = item.lines.filter((line) => line.received !== null && line.received < line.quantity);
                        return (
                            <li key={item.id} className="rp-row flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3">
                                <span className="text-fg-muted" aria-hidden>{item.direction === 'out' ? <IconArrowUpRight size={18} stroke={1.8} /> : <IconArrowDownLeft size={18} stroke={1.8} />}</span>
                                <div className="min-w-0 flex-1 basis-56">
                                    <p className="flex flex-wrap items-center gap-2 text-sm font-semibold">{item.direction === 'out' ? 'A' : 'Desde'} {item.otherLocation}<span className="ro-status" data-tone={item.status === 'sent' ? 'accent' : item.status === 'cancelled' ? 'neutral' : missing.length > 0 ? 'danger' : 'success'}>{item.status === 'sent' ? 'En camino' : item.status === 'cancelled' ? 'Cancelado' : missing.length > 0 ? 'Llegó incompleto' : 'Recibido'}</span></p>
                                    <p className="text-[13px] text-fg-muted">{date.format(new Date(item.sentAt))}{item.sentBy ? ` · ${item.sentBy}` : ''} · {summary(item)}</p>
                                    {missing.length > 0 ? <p className="mt-0.5 text-[13px] text-fg-secondary">Faltaron {missing.map((line) => `${formatQuantity(line.quantity - (line.received ?? 0), line.unit)} de ${line.name.toLocaleLowerCase('es')}`).join(', ')}</p> : null}
                                </div>
                                {item.direction === 'out' && item.status === 'sent' ? <button type="button" className="rp-text-button" onClick={() => void cancel(item)}>Cancelar</button> : null}
                            </li>
                        );
                    })}
                </ul>
            )}
            {sending ? <SendModal location={location} targets={targets} inventory={inventory} onClose={() => setSending(false)} onSaved={(name) => done(`Enviado a ${name}.`)} /> : null}
            {receiving ? <ReceiveModal locationId={location.id} transfer={receiving} onClose={() => setReceiving(null)} onSaved={() => done('Traslado recibido.')} /> : null}
        </>
    );
}

function SendModal({ location, targets, inventory, onClose, onSaved }: { location: RestoLocation; targets: RestoLocation[]; inventory: RestoInventory; onClose: () => void; onSaved: (name: string) => void }) {
    const { keyFor } = useIdempotentKey('send-transfer');
    const [target, setTarget] = useState(targets[0].id);
    const [lines, setLines] = useState<IngredientLine[]>([]);
    const [note, setNote] = useState('');
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);

    async function submit(event: FormEvent) {
        event.preventDefault();
        if (busy) return;
        const problem = lines.length === 0 ? 'Agrega al menos un ingrediente.' : linesProblem(lines, inventory.ingredients);
        setError(problem);
        if (problem) return;
        setBusy(true);
        const body = { toLocationId: target, note: note.trim() || null, items: lines.map((line) => ({ ingredientId: line.ingredientId, quantity: lineQuantity(line) as number })) };
        const result = await inventoryApi.sendTransfer(location.id, body, keyFor(body));
        setBusy(false);
        if (result.ok) onSaved(result.data.otherLocation);
        else setError(result.error.message);
    }

    return (
        <PanelScrollModal open onClose={() => (busy ? undefined : onClose())} title="Enviar a otro local" size="lg" footer={<FormSubmit formId="transfer-form" className="h-12 w-full" loading={busy}>Enviar</FormSubmit>}>
            <form id="transfer-form" onSubmit={submit} noValidate className="grid gap-6">
                {error ? <PanelNotice tone="error">{error}</PanelNotice> : null}
                <PanelField label="¿A qué local?"><PanelSelect value={target} disabled={busy} onChange={(event) => setTarget(event.target.value)}>{targets.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</PanelSelect></PanelField>
                <section className="grid gap-3">
                    <h3 className="text-sm font-semibold">Qué envías</h3>
                    <IngredientLines lines={lines} ingredients={inventory.ingredients} disabled={busy} showStock onChange={setLines} />
                </section>
                <PanelField label="Nota (opcional)"><input className="form-input" value={note} maxLength={200} placeholder="Ej.: va en la camioneta de las 10" disabled={busy} onChange={(event) => setNote(event.target.value)} /></PanelField>
            </form>
        </PanelScrollModal>
    );
}

function ReceiveModal({ locationId, transfer, onClose, onSaved }: { locationId: string; transfer: RestoTransfer; onClose: () => void; onSaved: () => void }) {
    const { keyFor } = useIdempotentKey('receive-transfer');
    const [drafts, setDrafts] = useState<Record<string, QuantityDraft>>(() => Object.fromEntries(transfer.lines.map((line) => {
        const shown = bestUnit(line.quantity, line.unit);
        return [line.ingredientId, { text: quantityText(line.quantity, shown), unitId: shown.id }];
    })));
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const lines = transfer.lines.map((line) => ({ ...line, received: parseQuantity(drafts[line.ingredientId].text, displayUnit(drafts[line.ingredientId].unitId)) }));
    const missing = lines.filter((line) => line.received !== null && line.received < line.quantity).length;

    async function submit(event: FormEvent) {
        event.preventDefault();
        if (busy) return;
        const wrong = lines.find((line) => line.received === null);
        if (wrong) return setError(`Escribe cuánto llegó de ${wrong.name}. Si no llegó nada, pon 0.`);
        setBusy(true);
        setError(null);
        const body = { items: lines.map((line) => ({ ingredientId: line.ingredientId, received: line.received as number })) };
        const result = await inventoryApi.receiveTransfer(locationId, transfer.id, body, keyFor(body));
        setBusy(false);
        if (result.ok) onSaved();
        else setError(result.error.message);
    }

    return (
        <PanelScrollModal open onClose={() => (busy ? undefined : onClose())} title={`Recibir desde ${transfer.otherLocation}`} size="md" footer={<FormSubmit formId="receive-form" className="h-12 w-full" loading={busy}>{missing > 0 ? 'Recibir con diferencias' : 'Llegó todo'}</FormSubmit>}>
            <form id="receive-form" onSubmit={submit} noValidate>
                <p className="mb-4 text-sm text-fg-secondary">Corrige solo lo que llegó distinto. Lo que falte queda registrado como merma.</p>
                {error ? <PanelNotice tone="error" className="mb-4">{error}</PanelNotice> : null}
                <ul className="rp-settings-list grid">
                    {lines.map((line) => (
                        <li key={line.ingredientId} className="grid items-center gap-2 sm:grid-cols-[minmax(0,1fr)_200px]">
                            <div className="min-w-0"><p className="truncate text-sm font-semibold">{line.name}</p><p className="text-[13px] text-fg-muted tabular-nums">Enviaron {formatQuantity(line.quantity, line.unit)}</p></div>
                            <QuantityInput value={drafts[line.ingredientId]} unit={line.unit} label={`Recibido de ${line.name}`} disabled={busy} onChange={(value) => setDrafts((current) => ({ ...current, [line.ingredientId]: value }))} />
                        </li>
                    ))}
                </ul>
            </form>
        </PanelScrollModal>
    );
}
