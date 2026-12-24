'use client';

import { useCallback, useEffect, useState } from 'react';
import { IconBan, IconDownload, IconSearch } from '@tabler/icons-react';
import type { TicketAttendeeStatus, TicketAttendeeView, TicketEventView } from '@simple/types';
import { PanelButton, PanelCard, PanelPageHeader, PanelSelect, usePanelConfirm, useToast } from '@simple/ui/panel';
import { fetchEventAttendees, fetchOrganizerEvents, getAttendeesExportCsvUrl, voidAttendeeTicket } from '@/lib/tickets-api';
import { formatShortDate } from '@/lib/format';

export default function OrganizerAttendeesPage() {
    const { toast } = useToast();
    const { confirm } = usePanelConfirm();
    const [events, setEvents] = useState<TicketEventView[]>([]);
    const [selectedEventId, setSelectedEventId] = useState('');
    const [attendees, setAttendees] = useState<TicketAttendeeView[]>([]);
    const [q, setQ] = useState('');
    const [status, setStatus] = useState<TicketAttendeeStatus>('all');
    const [loading, setLoading] = useState(true);

    useEffect(() => {
        void fetchOrganizerEvents()
            .then((list) => {
                setEvents(list);
                if (list[0]) setSelectedEventId(list[0].id);
            })
            .catch((err) => toast(err instanceof Error ? err.message : 'Error cargando eventos', 'error'))
            .finally(() => setLoading(false));
    }, [toast]);

    const loadAttendees = useCallback(async () => {
        if (!selectedEventId) return;
        setLoading(true);
        try {
            const res = await fetchEventAttendees(selectedEventId, { q, status });
            setAttendees(res.attendees);
        } catch (err) {
            toast(err instanceof Error ? err.message : 'Error cargando asistentes', 'error');
        } finally {
            setLoading(false);
        }
    }, [selectedEventId, q, status, toast]);

    useEffect(() => {
        if (!selectedEventId) return;
        const timer = setTimeout(() => void loadAttendees(), 200);
        return () => clearTimeout(timer);
    }, [selectedEventId, loadAttendees]);

    async function handleVoid(att: TicketAttendeeView) {
        const ok = await confirm({
            title: `Anular entrada ${att.code}`,
            message: `La entrada de ${att.attendeeName ?? 'este asistente'} quedará bloqueada e inválida en el acceso.`,
            confirmLabel: 'Anular entrada',
            tone: 'danger',
        });
        if (!ok) return;
        try {
            await voidAttendeeTicket(att.id, 'Anulada manualmente por el organizador');
            toast('Entrada anulada', 'success');
            await loadAttendees();
        } catch (err) {
            toast(err instanceof Error ? err.message : 'No pudimos anular la entrada', 'error');
        }
    }

    return (
        <div className="space-y-6">
            <PanelPageHeader
                title="Asistentes"
                description="Consulta los tickets emitidos por evento, su estado de ingreso en puerta y realiza anulaciones."
                actions={selectedEventId ? (
                    <a href={getAttendeesExportCsvUrl(selectedEventId, { q, status })} download>
                        <PanelButton variant="secondary" size="sm">
                            <IconDownload size={15} />
                            Exportar CSV
                        </PanelButton>
                    </a>
                ) : null}
            />

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <PanelSelect
                    value={selectedEventId}
                    onChange={(e) => setSelectedEventId(e.target.value)}
                >
                    {events.map((ev) => (
                        <option key={ev.id} value={ev.id}>{ev.title}</option>
                    ))}
                </PanelSelect>
                <div className="relative">
                    <IconSearch size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-(--fg-muted)" />
                    <input
                        type="search"
                        value={q}
                        onChange={(e) => setQ(e.target.value)}
                        placeholder="Buscar nombre, correo o código ST-..."
                        className="form-input form-input-has-leading-icon h-10 w-full rounded-button"
                    />
                </div>
                <PanelSelect
                    value={status}
                    onChange={(e) => setStatus(e.target.value as TicketAttendeeStatus)}
                >
                    <option value="all">Todos los estados</option>
                    <option value="pending">Por ingresar (Válidas)</option>
                    <option value="admitted">Ingresadas</option>
                    <option value="void">Anuladas / Reembolsadas</option>
                </PanelSelect>
            </div>

            <PanelCard className="overflow-hidden">
                {loading ? (
                    <div className="p-8 text-center text-sm text-(--fg-muted)">Cargando asistentes…</div>
                ) : attendees.length === 0 ? (
                    <div className="p-8 text-center text-sm text-(--fg-muted)">No hay asistentes registrados para este filtro.</div>
                ) : (
                    <div className="overflow-x-auto">
                        <table className="table-stack w-full text-left text-sm">
                            <thead className="border-b border-(--border) bg-(--bg-subtle) text-xs font-semibold text-(--fg-muted)">
                                <tr>
                                    <th className="px-4 py-3">Código</th>
                                    <th className="px-4 py-3">Asistente</th>
                                    <th className="px-4 py-3">Entrada</th>
                                    <th className="px-4 py-3">Estado</th>
                                    <th className="px-4 py-3 text-right">Acciones</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-(--border)">
                                {attendees.map((att) => (
                                    <tr key={att.id}>
                                        <td data-label="Código" className="px-4 py-3 font-mono text-xs font-semibold text-(--fg)">{att.code}</td>
                                        <td data-label="Asistente" className="px-4 py-3">
                                            <div className="text-xs font-medium text-(--fg)">{att.attendeeName}</div>
                                            <div className="text-2xs text-(--fg-muted)">{att.attendeeEmail}</div>
                                        </td>
                                        <td data-label="Entrada" className="px-4 py-3 text-xs text-(--fg-secondary)">{att.ticketTypeName}{att.seatLabel ? ` · ${att.seatLabel}` : ''}{att.answers?.map((a) => <span key={a.label} className="block text-2xs text-(--fg-muted)">{a.label}: {a.value}</span>)}</td>
                                        <td data-label="Estado" className="px-4 py-3 text-xs">
                                            {att.status === 'admitted' ? (
                                                <span className="rounded-full bg-(--color-success-bg) px-2 py-0.5 text-2xs font-semibold text-(--color-success-text)">
                                                    Ingresada {att.checkedInAt ? `· ${formatShortDate(att.checkedInAt)}` : ''}
                                                </span>
                                            ) : att.status === 'void' ? (
                                                <span className="rounded-full bg-(--color-error-bg) px-2 py-0.5 text-2xs font-semibold text-(--color-error-text)">
                                                    Anulada
                                                </span>
                                            ) : (
                                                <span className="rounded-full border border-(--border) px-2 py-0.5 text-2xs font-medium text-(--fg-secondary)">
                                                    Válida
                                                </span>
                                            )}
                                        </td>
                                        <td data-label="Acciones" className="px-4 py-3 text-right">
                                            {att.status === 'pending' ? (
                                                <PanelButton variant="secondary" size="sm" onClick={() => void handleVoid(att)}>
                                                    <IconBan size={14} />
                                                    Anular
                                                </PanelButton>
                                            ) : null}
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                )}
            </PanelCard>
        </div>
    );
}
