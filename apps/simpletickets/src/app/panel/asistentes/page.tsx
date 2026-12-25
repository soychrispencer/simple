'use client';

import { useCallback, useEffect, useState } from 'react';
import { NoEvents } from '@/components/panel/no-events';
import { IconBan, IconDownload } from '@tabler/icons-react';
import { SimpleLoading, SimpleMenu } from '@simple/ui/layout';
import { usePanelConfirm, useToast } from '@simple/ui/panel';
import type { TicketAttendeeStatus, TicketAttendeeView, TicketEventView } from '@simple/types';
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

    if (!loading && events.length === 0) return <NoEvents title="Asistentes" detail="Crea un evento y aquí verás a quienes compren su entrada." />;

    return (
        <div className="simple-enter grid grid-cols-[minmax(0,1fr)] gap-5">
            <header className="panel-title-row flex items-center justify-between gap-3">
                <h1 className="type-page-title">Asistentes</h1>
                {selectedEventId ? <a href={getAttendeesExportCsvUrl(selectedEventId, { q, status })} download className="simple-chip"><IconDownload size={18} aria-hidden />Planilla</a> : null}
            </header>
            <div className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_14rem]">
                <select aria-label="Evento" className="form-select" value={selectedEventId} onChange={(e) => setSelectedEventId(e.target.value)}>
                    {events.map((ev) => <option key={ev.id} value={ev.id}>{ev.title}</option>)}
                </select>
                <input type="search" aria-label="Buscar asistentes" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Nombre, correo o código" className="form-input" />
                <select aria-label="Estado" className="form-select" value={status} onChange={(e) => setStatus(e.target.value as TicketAttendeeStatus)}>
                    <option value="all">Todos</option>
                    <option value="pending">Por entrar</option>
                    <option value="admitted">Ya entraron</option>
                    <option value="void">Anuladas</option>
                </select>
            </div>

            {loading && !attendees.length ? <SimpleLoading label="Cargando asistentes" /> : attendees.length === 0 ? (
                <p className="simple-card p-6 text-(--fg-muted)">{q || status !== 'all' ? 'Nadie coincide con la búsqueda.' : 'Quienes compren aparecerán aquí.'}</p>
            ) : (
                <ul className={`simple-card px-5 py-2 transition-opacity ${loading ? 'opacity-60' : ''}`}>
                    {attendees.map((att) => (
                        <li key={att.id} className="simple-row">
                            <div className="min-w-0 flex-1">
                                <p className={`simple-row__title ${att.status === 'void' ? 'line-through' : ''}`}>{att.attendeeName ?? 'Sin nombre'}</p>
                                <p className="simple-row__detail">{att.ticketTypeName}{att.seatLabel ? `, ${att.seatLabel}` : ''}</p>
                                <p className="simple-row__detail">{[att.code, att.attendeeEmail].filter(Boolean).join(', ')}</p>
                                {att.answers?.map((a) => <p key={a.label} className="text-sm text-(--fg-muted)">{a.label}: {a.value}</p>)}
                            </div>
                            {att.status === 'admitted' ? <span className="simple-tag simple-tag--ink">Entró{att.checkedInAt ? ` ${formatShortDate(att.checkedInAt)}` : ''}</span> : att.status === 'void' ? <span className="simple-tag">Anulada</span> : (
                                <SimpleMenu label={`Opciones de ${att.attendeeName ?? att.code}`} items={[{ label: 'Anular entrada', icon: <IconBan size={20} />, onSelect: () => void handleVoid(att) }]} />
                            )}
                        </li>
                    ))}
                </ul>
            )}
        </div>
    );
}
