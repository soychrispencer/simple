'use client';

import { useParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import { IconAlertTriangle, IconArmchair, IconBellRinging, IconPlus, IconTrash } from '@tabler/icons-react';
import type { TicketEventCancelSummary, TicketEventView, TicketWaitlistEntryView } from '@simple/types';
import { PanelButton, PanelCard, PanelPageHeader, usePanelConfirm, useToast } from '@simple/ui/panel';
import { EventWizard } from '@/components/panel/event-wizard';
import {
    cancelOrganizerEvent,
    fetchEventWaitlist,
    fetchOrganizerEvent,
    notifyEventWaitlist,
    saveOrganizerSeatMap,
} from '@/lib/tickets-api';
import { formatShortDate } from '@/lib/format';

export default function EditTicketEventPage() {
    const params = useParams<{ eventId: string }>();
    const eventId = params?.eventId ?? '';
    const { toast } = useToast();
    const { confirm } = usePanelConfirm();
    const [event, setEvent] = useState<TicketEventView | null>(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const [cancelReason, setCancelReason] = useState('');
    const [refundPaidOrders, setRefundPaidOrders] = useState(true);
    const [cancelling, setCancelling] = useState(false);
    const [cancelSummary, setCancelSummary] = useState<TicketEventCancelSummary | null>(null);

    // Seat Map state
    const [mapName, setMapName] = useState('Mapa principal');
    const [stageLabel, setStageLabel] = useState('Escenario');
    const [sections, setSections] = useState<Array<{
        id: string;
        name: string;
        color: string;
        rows: number;
        cols: number;
        ticketTypeId: string;
    }>>([]);
    const [savingSeatMap, setSavingSeatMap] = useState(false);

    // Waitlist state
    const [waitlist, setWaitlist] = useState<TicketWaitlistEntryView[]>([]);
    const [notifyingWaitlist, setNotifyingWaitlist] = useState(false);

    useEffect(() => {
        if (!eventId) return;
        let active = true;
        void Promise.all([
            fetchOrganizerEvent(eventId),
            fetchEventWaitlist(eventId).catch(() => []),
        ])
            .then(([ev, wl]) => {
                if (!active) return;
                setEvent(ev);
                setWaitlist(wl);
                if (ev.seatMap) {
                    setMapName(ev.seatMap.name);
                    setStageLabel(ev.seatMap.stageLabel || 'Escenario');
                    setSections(ev.seatMap.sections.map((s) => ({
                        id: s.id,
                        name: s.name,
                        color: s.color || '#0E7490',
                        rows: s.rows,
                        cols: s.cols,
                        ticketTypeId: s.ticketTypeId ?? '',
                    })));
                }
            })
            .catch((err) => {
                if (active) setError(err instanceof Error ? err.message : 'Evento no encontrado');
            })
            .finally(() => {
                if (active) setLoading(false);
            });
        return () => { active = false; };
    }, [eventId]);

    async function handleSaveSeatMap() {
        if (!event || sections.length === 0) {
            toast('Agrega al menos un sector antes de guardar el mapa.', 'error');
            return;
        }
        setSavingSeatMap(true);
        try {
            const saved = await saveOrganizerSeatMap(event.id, {
                name: mapName.trim() || 'Mapa de asientos',
                stageLabel: stageLabel.trim() || 'Escenario',
                sections: sections.map((s) => ({
                    ...s,
                    ticketTypeId: s.ticketTypeId || null,
                })),
            });
            setEvent((prev) => (prev ? { ...prev, seatMap: saved } : prev));
            toast(`Mapa guardado (${saved.seats.length} asientos numerados)`, 'success');
        } catch (err) {
            toast(err instanceof Error ? err.message : 'No pudimos guardar el mapa', 'error');
        } finally {
            setSavingSeatMap(false);
        }
    }

    async function handleNotifyWaitlist() {
        if (!event) return;
        setNotifyingWaitlist(true);
        try {
            const res = await notifyEventWaitlist(event.id);
            toast(`Notificados ${res.notifiedCount} interesado(s) en lista de espera.`, 'success');
            setWaitlist(await fetchEventWaitlist(event.id));
        } catch (err) {
            toast(err instanceof Error ? err.message : 'No pudimos notificar la lista', 'error');
        } finally {
            setNotifyingWaitlist(false);
        }
    }

    async function handleCancelEvent() {
        if (!event) return;
        const reason = cancelReason.trim();
        if (reason.length < 3) {
            toast('Indica un motivo de cancelación para notificar a los compradores.', 'error');
            return;
        }
        const ok = await confirm({
            title: `Cancelar evento "${event.title}"`,
            message: refundPaidOrders
                ? 'Se cerrarán las ventas, se anularán las entradas gratuitas y se solicitará la devolución total en Mercado Pago para las órdenes pagadas.'
                : 'Se cerrarán las ventas y se notificará la cancelación sin reembolsos automáticos.',
            confirmLabel: 'Sí, cancelar evento',
            tone: 'danger',
        });
        if (!ok) return;

        setCancelling(true);
        try {
            const res = await cancelOrganizerEvent(event.id, {
                reason,
                confirm: true,
                refundPaidOrders,
            });
            setEvent(res.event);
            setCancelSummary(res.summary);
            toast('Evento cancelado y operación procesada', 'success');
        } catch (err) {
            toast(err instanceof Error ? err.message : 'No se pudo cancelar el evento', 'error');
        } finally {
            setCancelling(false);
        }
    }

    if (loading) return <div className="p-6 text-sm text-(--fg-muted)">Cargando evento…</div>;
    if (error || !event) return <div className="p-6 text-sm text-(--color-error-text)">{error ?? 'No encontrado'}</div>;

    return (
        <div className="space-y-6">
            <PanelPageHeader title={event.title} description="Edita la información, cupos o estado de publicación." />
            <EventWizard initialEvent={event} />

            {/* Mapa de asientos numerados */}
            <PanelCard className="p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-start gap-2.5">
                        <IconArmchair size={20} className="mt-0.5 text-(--accent)" />
                        <div>
                            <h2 className="text-sm font-semibold text-(--fg)">Mapa de recinto y asientos numerados (opcional)</h2>
                            <p className="text-xs text-(--fg-muted)">
                                Configura sectores con filas y columnas. Los compradores podrán elegir su asiento exacto en la página del evento.
                            </p>
                        </div>
                    </div>
                    <PanelButton
                        variant="secondary"
                        size="sm"
                        onClick={() =>
                            setSections((prev) => [
                                ...prev,
                                {
                                    id: `sec-${Date.now()}`,
                                    name: prev.length === 0 ? 'Platea' : `Sector ${prev.length + 1}`,
                                    color: '#0E7490',
                                    rows: 4,
                                    cols: 8,
                                    ticketTypeId: event.ticketTypes[0]?.id ?? '',
                                },
                            ])
                        }
                    >
                        <IconPlus size={14} />
                        Agregar sector
                    </PanelButton>
                </div>

                {sections.length > 0 ? (
                    <div className="space-y-3">
                        <div className="grid gap-3 sm:grid-cols-2">
                            <input
                                type="text"
                                value={mapName}
                                onChange={(e) => setMapName(e.target.value)}
                                placeholder="Nombre del mapa"
                                className="form-input h-9 rounded-[8px] border border-(--border) bg-(--bg-subtle) px-3 text-sm"
                            />
                            <input
                                type="text"
                                value={stageLabel}
                                onChange={(e) => setStageLabel(e.target.value)}
                                placeholder="Texto escenario (ej: Escenario / Pantalla)"
                                className="form-input h-9 rounded-[8px] border border-(--border) bg-(--bg-subtle) px-3 text-sm"
                            />
                        </div>

                        <div className="space-y-2">
                            {sections.map((sec, idx) => (
                                <div key={sec.id} className="grid items-center gap-2 rounded-xl border border-(--border) bg-(--bg-subtle) p-3 sm:grid-cols-[1.3fr_0.7fr_0.7fr_1.4fr_auto]">
                                    <input
                                        type="text"
                                        value={sec.name}
                                        onChange={(e) =>
                                            setSections((prev) => prev.map((s, i) => (i === idx ? { ...s, name: e.target.value } : s)))
                                        }
                                        placeholder="Sector"
                                        className="form-input h-9 rounded-[8px] border border-(--border) bg-(--surface) px-2.5 text-xs"
                                    />
                                    <input
                                        type="number"
                                        min={1}
                                        max={40}
                                        value={sec.rows}
                                        onChange={(e) =>
                                            setSections((prev) => prev.map((s, i) => (i === idx ? { ...s, rows: Number(e.target.value) || 1 } : s)))
                                        }
                                        title="Filas"
                                        className="form-input h-9 rounded-[8px] border border-(--border) bg-(--surface) px-2.5 text-xs"
                                    />
                                    <input
                                        type="number"
                                        min={1}
                                        max={50}
                                        value={sec.cols}
                                        onChange={(e) =>
                                            setSections((prev) => prev.map((s, i) => (i === idx ? { ...s, cols: Number(e.target.value) || 1 } : s)))
                                        }
                                        title="Asientos por fila"
                                        className="form-input h-9 rounded-[8px] border border-(--border) bg-(--surface) px-2.5 text-xs"
                                    />
                                    <select
                                        value={sec.ticketTypeId}
                                        onChange={(e) =>
                                            setSections((prev) => prev.map((s, i) => (i === idx ? { ...s, ticketTypeId: e.target.value } : s)))
                                        }
                                        className="form-input h-9 rounded-[8px] border border-(--border) bg-(--surface) px-2.5 text-xs"
                                    >
                                        <option value="">Entrada vinculada (opcional)</option>
                                        {event.ticketTypes.map((tt) => (
                                            <option key={tt.id} value={tt.id}>{tt.name}</option>
                                        ))}
                                    </select>
                                    <PanelButton
                                        variant="danger"
                                        size="sm"
                                        onClick={() => setSections((prev) => prev.filter((_, i) => i !== idx))}
                                    >
                                        <IconTrash size={14} />
                                    </PanelButton>
                                </div>
                            ))}
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-2">
                            <p className="text-xs text-(--fg-muted)">
                                Total estimado: {sections.reduce((acc, s) => acc + s.rows * s.cols, 0)} asientos
                                {event.seatMap ? ` · Activos en DB: ${event.seatMap.seats.length}` : ''}
                            </p>
                            <PanelButton size="sm" disabled={savingSeatMap} onClick={() => void handleSaveSeatMap()}>
                                {savingSeatMap ? 'Guardando mapa…' : 'Guardar mapa de asientos'}
                            </PanelButton>
                        </div>
                    </div>
                ) : (
                    <p className="text-xs text-(--fg-muted)">Este evento usa admisión general sin asientos numerados.</p>
                )}
            </PanelCard>

            {/* Lista de espera */}
            <PanelCard className="p-5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-start gap-2.5">
                        <IconBellRinging size={20} className="mt-0.5 text-(--accent)" />
                        <div>
                            <h2 className="text-sm font-semibold text-(--fg)">Lista de espera ({waitlist.length})</h2>
                            <p className="text-xs text-(--fg-muted)">
                                Compradores interesados cuando se agoten cupos de algún tipo de entrada.
                            </p>
                        </div>
                    </div>
                    {waitlist.some((w) => w.status === 'waiting') ? (
                        <PanelButton variant="secondary" size="sm" disabled={notifyingWaitlist} onClick={() => void handleNotifyWaitlist()}>
                            {notifyingWaitlist ? 'Enviando avisos…' : 'Notificar cupos disponibles'}
                        </PanelButton>
                    ) : null}
                </div>
                {waitlist.length === 0 ? (
                    <p className="text-xs text-(--fg-muted)">Aún no hay personas anotadas en la lista de espera.</p>
                ) : (
                    <div className="overflow-x-auto">
                        <table className="w-full text-left text-xs">
                            <thead className="border-b border-(--border) bg-(--bg-subtle) text-(--fg-muted)">
                                <tr>
                                    <th className="px-3 py-2">Persona</th>
                                    <th className="px-3 py-2">Entrada</th>
                                    <th className="px-3 py-2">Cant.</th>
                                    <th className="px-3 py-2">Estado</th>
                                    <th className="px-3 py-2">Fecha</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-(--border)">
                                {waitlist.map((w) => (
                                    <tr key={w.id}>
                                        <td className="px-3 py-2">
                                            <p className="font-medium text-(--fg)">{w.fullName}</p>
                                            <p className="text-(--fg-muted)">{w.email}</p>
                                        </td>
                                        <td className="px-3 py-2">{w.ticketTypeName ?? 'Cualquiera'}</td>
                                        <td className="px-3 py-2">{w.quantity}</td>
                                        <td className="px-3 py-2 uppercase">{w.status}</td>
                                        <td className="px-3 py-2">{formatShortDate(w.createdAt)}</td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                )}
            </PanelCard>

            {event.status === 'cancelled' ? (
                <PanelCard className="border-(--color-error-border) bg-(--color-error-bg) p-5 space-y-2">
                    <h2 className="text-sm font-semibold text-(--color-error-text)">Evento cancelado</h2>
                    <p className="text-xs text-(--fg-secondary)">
                        Este evento ya no recibe compras ni ingresos en puerta.
                    </p>
                    {cancelSummary ? (
                        <div className="grid gap-2 pt-2 text-xs sm:grid-cols-4">
                            <div>Reembolsos aprobados: <strong>{cancelSummary.refundsApproved}</strong></div>
                            <div>Gratis anuladas: <strong>{cancelSummary.freeOrdersVoided}</strong></div>
                            <div>Pendientes liberadas: <strong>{cancelSummary.pendingOrdersCancelled}</strong></div>
                            <div>En revisión: <strong>{cancelSummary.refundsReview}</strong></div>
                        </div>
                    ) : null}
                </PanelCard>
            ) : (
                <PanelCard className="border-(--color-error-border) p-5 space-y-4">
                    <div className="flex items-start gap-3">
                        <IconAlertTriangle size={20} className="mt-0.5 shrink-0 text-(--color-error-text)" />
                        <div>
                            <h2 className="text-sm font-semibold text-(--fg)">Cancelar evento y reembolsar compradores</h2>
                            <p className="mt-0.5 text-xs text-(--fg-muted)">
                                Cierra inmediatamente la venta pública, libera reservas activas, anula entradas gratuitas y procesa devoluciones en tu Mercado Pago conectado.
                            </p>
                        </div>
                    </div>
                    <div className="space-y-3">
                        <input
                            type="text"
                            value={cancelReason}
                            onChange={(e) => setCancelReason(e.target.value)}
                            placeholder="Motivo de cancelación visible para los asistentes (ej: Reprogramación por fuerza mayor)"
                            className="form-input h-10 w-full rounded-[10px] border border-(--border) bg-(--surface) px-3 text-sm"
                        />
                        <label className="flex items-center gap-2 text-xs text-(--fg-secondary)">
                            <input
                                type="checkbox"
                                checked={refundPaidOrders}
                                onChange={(e) => setRefundPaidOrders(e.target.checked)}
                            />
                            Devolver automáticamente órdenes pagadas vía Mercado Pago y notificar por correo.
                        </label>
                        <div>
                            <PanelButton
                                variant="danger"
                                size="sm"
                                disabled={cancelling}
                                onClick={() => void handleCancelEvent()}
                            >
                                {cancelling ? 'Cancelando evento…' : 'Cancelar evento'}
                            </PanelButton>
                        </div>
                    </div>
                </PanelCard>
            )}
        </div>
    );
}
