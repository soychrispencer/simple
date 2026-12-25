'use client';

import { useCallback, useEffect, useState } from 'react';
import { NoEvents } from '@/components/panel/no-events';
import { IconBan, IconDownload } from '@tabler/icons-react';
import { SimpleLoading, SimpleMenu } from '@simple/ui/layout';
import { countTitle, PanelCard, PanelEmptyState, PanelPeopleList, PanelSearchField, usePanelConfirm, useToast } from '@simple/ui/panel';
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
            <header className="panel-title-row flex flex-wrap items-center justify-between gap-3">
                <h1 className="type-page-title">{q || status !== 'all' ? 'Asistentes' : countTitle(attendees.length, 'asistente', 'asistentes')}</h1>
                {selectedEventId ? <a href={getAttendeesExportCsvUrl(selectedEventId, { q, status })} download className="simple-chip"><IconDownload size={18} aria-hidden />Exportar</a> : null}
            </header>
            <div className="grid gap-3 lg:grid-cols-[20rem_minmax(0,1fr)_12rem]">
                <PanelSearchField label="Buscar asistentes" value={q} onChange={setQ} placeholder="Nombre, correo o código" />
                <select aria-label="Evento" className="form-select" value={selectedEventId} onChange={(e) => setSelectedEventId(e.target.value)}>
                    {events.map((ev) => <option key={ev.id} value={ev.id}>{ev.title}</option>)}
                </select>
                <select aria-label="Estado" className="form-select" value={status} onChange={(e) => setStatus(e.target.value as TicketAttendeeStatus)}>
                    <option value="all">Todos</option>
                    <option value="pending">Por entrar</option>
                    <option value="admitted">Ya entraron</option>
                    <option value="void">Anuladas</option>
                </select>
            </div>

            {loading && !attendees.length ? <SimpleLoading label="Cargando asistentes" /> : attendees.length === 0 ? (
                <PanelCard><PanelEmptyState title={q || status !== 'all' ? 'Sin resultados' : 'Aún no hay nadie'} description={q || status !== 'all' ? 'Nadie coincide con la búsqueda.' : 'Quienes compren su entrada aparecerán aquí.'} /></PanelCard>
            ) : (
                <PanelPeopleList
                    label="Asistentes"
                    busy={loading}
                    people={attendees.map((att) => ({
                        key: att.id,
                        name: att.attendeeName ?? 'Sin nombre',
                        off: att.status === 'void',
                        detail: [att.ticketTypeName, att.seatLabel, att.code, att.attendeeEmail, ...(att.answers ?? []).map((a) => `${a.label}: ${a.value}`)].filter(Boolean).join(', '),
                        tag: att.status === 'admitted' ? `Entró${att.checkedInAt ? ` ${formatShortDate(att.checkedInAt)}` : ''}` : att.status === 'void' ? 'Anulada' : undefined,
                        menu: att.status === 'admitted' || att.status === 'void' ? undefined : (
                            <SimpleMenu label={`Opciones de ${att.attendeeName ?? att.code}`} items={[{ label: 'Anular entrada', icon: <IconBan size={20} />, onSelect: () => void handleVoid(att) }]} />
                        ),
                    }))}
                />
            )}
        </div>
    );
}
