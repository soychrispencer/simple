'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { use } from 'react';
import {
    IconUserPlus, IconLoader2, IconTrash, IconCheck, IconAlertCircle, IconUsersGroup, IconCalendarEvent, IconMapPin, IconVideo, IconUser, IconUserCheck, IconUserX, IconMail, IconPhone, IconCurrencyDollar, IconEdit, IconPlayerStop, IconCircleCheck, IconArrowBackUp, } from '@tabler/icons-react';
import { PanelCard, usePanelConfirm, usePanelUndo } from '@simple/ui/panel';
import { PanelButton, PanelField, PanelNotice, PanelEmptyState, AGENDA_BUSINESS_SERVICIOS_PAGE } from '@simple/ui/panel';
import type { AgendaGroupAttendeeStatus, AgendaGroupSessionStatus } from '@simple/utils';
import { isAgendaGroupService } from '@simple/utils';
import { AgendaScrollModal } from '@/components/panel/agenda-scroll-modal';
import { AgendaMisServiciosShell, AgendaMisServiciosLoading } from '@/components/panel/agenda-mis-servicios-shell';
import { CalendarMascot } from '@/components/agenda/calendar-mascot';
import { useAgendaVocab } from '@/components/panel/agenda-vocab-context';
import {
    fetchAgendaService,
    updateAgendaService,
    addServiceAttendee,
    patchGroupAttendee,
    deleteGroupAttendee,
    fetchAgendaClients,
    type AgendaService,
    type AgendaGroupAttendee,
    type AgendaGroupSession,
    type AgendaClient,
} from '@/lib/agenda-api';

type AttendeeForm = {
    clientId: string;
    clientName: string;
    clientEmail: string;
    clientPhone: string;
    pricePaid: string;
    notes: string;
};

const emptyForm = (): AttendeeForm => ({
    clientId: '',
    clientName: '',
    clientEmail: '',
    clientPhone: '',
    pricePaid: '',
    notes: '',
});

const formatCLP = (n: number) => n.toLocaleString('es-CL');

const formatDateTime = (iso: string): string => {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '';
    return d.toLocaleString('es-CL', {
        weekday: 'long',
        day: 'numeric',
        month: 'long',
        hour: '2-digit',
        minute: '2-digit',
    });
};

const statusLabel: Record<AgendaGroupAttendeeStatus, string> = {
    registered: 'Inscrito',
    attended: 'Asistió',
    no_show: 'No asistió',
    cancelled: 'Cancelado',
};

const statusTone: Record<AgendaGroupAttendeeStatus, { bg: string; color: string }> = {
    registered: { bg: 'var(--accent-soft)', color: 'var(--accent-ink)' },
    attended: { bg: 'var(--color-success-subtle)', color: 'var(--color-success)' },
    no_show: { bg: 'var(--color-warning-subtle)', color: 'var(--color-warning)' },
    cancelled: { bg: 'var(--bg-muted)', color: 'var(--fg-muted)' },
};

const paymentLabel: Record<string, string> = {
    paid: 'Pagado',
    partial: 'Abono pagado',
    pending: 'Pago pendiente',
    waived: 'No se cobra',
};

const formatChip = (iso: string): string =>
    new Date(iso).toLocaleString('es-CL', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

const sameMoment = (a: string | null | undefined, b: string | null | undefined) =>
    Boolean(a && b && new Date(a).getTime() === new Date(b).getTime());

const sessionStatusLabel: Record<AgendaGroupSessionStatus, string> = {
    scheduled: 'Programada',
    completed: 'Finalizada',
    cancelled: 'Cancelada',
};

const sessionStatusTone: Record<AgendaGroupSessionStatus, { bg: string; color: string }> = {
    scheduled: { bg: 'var(--accent-soft)', color: 'var(--accent-ink)' },
    completed: { bg: 'var(--color-success-subtle)', color: 'var(--color-success)' },
    cancelled: { bg: 'var(--color-error-bg)', color: 'var(--color-error)' },
};

export default function GroupServiceDetailPage({ params }: { params: Promise<{ id: string }> }) {
    const vocab = useAgendaVocab();
    const undo = usePanelUndo();
    const { confirm } = usePanelConfirm();
    const { id } = use(params);

    const [service, setService] = useState<AgendaService | null>(null);
    const [attendees, setAttendees] = useState<AgendaGroupAttendee[]>([]);
    const [clients, setClients] = useState<AgendaClient[]>([]);
    const [sessions, setSessions] = useState<AgendaGroupSession[]>([]);
    const [selectedStart, setSelectedStart] = useState<string | null>(null);
    const [loading, setLoading] = useState(true);
    const [notFound, setNotFound] = useState(false);

    const [formOpen, setFormOpen] = useState(false);
    const [editingAttendeeId, setEditingAttendeeId] = useState<string | null>(null);
    const [form, setForm] = useState<AttendeeForm>(emptyForm());
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [flash, setFlash] = useState<string | null>(null);
    const [actionId, setActionId] = useState<string | null>(null);
    const [sessionStatusBusy, setSessionStatusBusy] = useState(false);

    const reload = async () => {
        const data = await fetchAgendaService(id);
        if (!data || !isAgendaGroupService(data.service.kind)) {
            setNotFound(true);
            return;
        }
        setService(data.service);
        setAttendees(data.attendees);
        setSessions(data.sessions);
    };

    useEffect(() => {
        const load = async () => {
            const [data, cls] = await Promise.all([fetchAgendaService(id), fetchAgendaClients()]);
            if (!data || !isAgendaGroupService(data.service.kind)) {
                setNotFound(true);
                setLoading(false);
                return;
            }
            setService(data.service);
            setAttendees(data.attendees);
            setSessions(data.sessions);
            setSelectedStart(new URLSearchParams(window.location.search).get('fecha'));
            setClients(cls);
            setLoading(false);
        };
        void load();
    }, [id]);

    const session = sessions.find((item) => sameMoment(item.startsAt, selectedStart)) ?? sessions[0] ?? null;
    const bookings = session?.bookings ?? [];
    const sessionAttendees = useMemo(
        () => attendees.filter((a) => sameMoment(a.sessionStartsAt ?? service?.startsAt, session?.startsAt)),
        [attendees, service?.startsAt, session?.startsAt]
    );
    const taken = bookings.length + sessionAttendees.filter((a) => a.status !== 'cancelled').length;
    const capacityFull = service ? taken >= (service.capacity ?? 0) : false;

    const openNew = () => {
        setEditingAttendeeId(null);
        setForm(emptyForm());
        setError(null);
        setFormOpen(true);
    };

    const openEditAttendee = (a: AgendaGroupAttendee) => {
        setEditingAttendeeId(a.id);
        setForm({
            clientId: a.clientId ?? '',
            clientName: a.clientName,
            clientEmail: a.clientEmail ?? '',
            clientPhone: a.clientPhone ?? '',
            pricePaid: a.pricePaid ?? '',
            notes: a.notes ?? '',
        });
        setError(null);
        setFormOpen(true);
    };

    const closeForm = () => {
        setFormOpen(false);
        setEditingAttendeeId(null);
        setError(null);
    };

    const handleClientSelect = (clientId: string) => {
        if (!clientId) {
            setForm((f) => ({ ...f, clientId: '', clientName: '', clientEmail: '', clientPhone: '' }));
            return;
        }
        const client = clients.find((c) => c.id === clientId);
        if (!client) return;
        const name = `${client.firstName} ${client.lastName ?? ''}`.trim();
        setForm((f) => ({
            ...f,
            clientId,
            clientName: name,
            clientEmail: client.email ?? '',
            clientPhone: client.phone ?? '',
        }));
    };

    const handleSubmit = async () => {
        setError(null);
        const clientName = form.clientName.trim();
        if (!clientName) { setError('Falta el nombre del asistente.'); return; }
        const pricePaid = form.pricePaid.trim() === '' ? null : Number(form.pricePaid);
        if (pricePaid !== null && (!Number.isFinite(pricePaid) || pricePaid < 0)) {
            setError('Monto inválido.'); return;
        }

        setSaving(true);
        const payload = {
            clientName,
            clientEmail: form.clientEmail.trim() || null,
            clientPhone: form.clientPhone.trim() || null,
            pricePaid,
            notes: form.notes.trim() || null,
        };
        const res = editingAttendeeId
            ? await patchGroupAttendee(editingAttendeeId, payload)
            : await addServiceAttendee(id, { ...payload, clientId: form.clientId || null, sessionStartsAt: session?.startsAt });
        setSaving(false);

        if (!res.ok) { setError(res.error ?? 'No se pudo guardar.'); return; }
        await reload();
        setFlash(editingAttendeeId ? 'Asistente actualizado.' : 'Asistente agregado.');
        closeForm();
    };

    const handleChangeStatus = async (attendee: AgendaGroupAttendee, status: AgendaGroupAttendeeStatus) => {
        setActionId(attendee.id);
        const res = await patchGroupAttendee(attendee.id, { status });
        setActionId(null);
        if (res.ok) {
            setAttendees((prev) => prev.map((a) => a.id === attendee.id ? { ...a, status } : a));
            setFlash('Estado actualizado.');
        }
    };

    const handleDelete = (attendeeId: string) => {
        const attendee = attendees.find((a) => a.id === attendeeId);
        if (!attendee) return;
        setAttendees((prev) => prev.filter((a) => a.id !== attendeeId));
        undo.run({
            message: 'Asistente eliminado',
            commit: () => deleteGroupAttendee(attendeeId),
            revert: () => setAttendees((prev) => (prev.some((a) => a.id === attendeeId) ? prev : [...prev, attendee])),
            errorMessage: 'No se pudo eliminar al asistente.',
        });
    };

    const handleSessionStatus = async (status: AgendaGroupSessionStatus) => {
        if (!service) return;
        if (status === 'cancelled') {
            const ok = await confirm({
                title: 'Cancelar la sesión',
                message: 'Deja de publicarse y no podrás agregar asistentes. Las reservas ya hechas no se cancelan solas: cancélalas desde tu agenda.',
                confirmLabel: 'Cancelar sesión',
                cancelLabel: 'Volver',
                tone: 'danger',
            });
            if (!ok) return;
        }
        setSessionStatusBusy(true);
        const res = await updateAgendaService(service.id, { sessionStatus: status });
        setSessionStatusBusy(false);
        if (res.ok) {
            setService((prev) => prev ? { ...prev, sessionStatus: status } : prev);
            setFlash(
                status === 'completed' ? 'Sesión marcada como finalizada.'
                    : status === 'cancelled' ? 'Sesión cancelada.'
                        : 'Sesión reactivada.'
            );
        }
    };

    if (loading) {
        return (
            <AgendaMisServiciosLoading
                activeKey="servicios"
                title="Sesión grupal"
                subsectionBack={{ href: '/panel/mis-servicios', label: AGENDA_BUSINESS_SERVICIOS_PAGE.title }}
            />
        );
    }

    if (notFound || !service) {
        return (
            <AgendaMisServiciosShell
                title="Sesión no encontrada"
                subsectionBack={{ href: '/panel/mis-servicios', label: AGENDA_BUSINESS_SERVICIOS_PAGE.title }}
            >
                <PanelEmptyState
                    title="No encontramos esta sesión"
                    description="Puede que haya sido eliminada."
                />
            </AgendaMisServiciosShell>
        );
    }

    const sessionStatus = service.sessionStatus ?? 'scheduled';
    const statusTone_ = sessionStatusTone[sessionStatus];

    return (
        <AgendaMisServiciosShell
            title={service.name}
            description={session ? `${formatChip(session.startsAt)} · ${taken}/${service.capacity ?? 0} inscritos` : 'Sin fechas próximas'}
            subsectionBack={{ href: '/panel/mis-servicios', label: AGENDA_BUSINESS_SERVICIOS_PAGE.title }}
            headerActions={
                <PanelButton
                    variant="accent"
                    size="sm"
                    onClick={openNew}
                    disabled={!session || capacityFull || sessionStatus !== 'scheduled'}
                >
                    <IconUserPlus size={14} /> Agregar
                </PanelButton>
            }
        >
            {flash && (
                <div className="mb-4">
                    <PanelNotice tone="success">
                        <span className="flex items-center gap-2">
                            <IconCheck size={14} /> {flash}
                        </span>
                    </PanelNotice>
                </div>
            )}

            <PanelCard size="md" className="mb-4">
                <div className="flex items-start gap-3">
                    <div className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0" style={{ background: 'var(--accent-soft)', color: 'var(--accent-ink)' }}>
                        <IconUsersGroup size={18} />
                    </div>
                    <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2 flex-wrap mb-2">
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium" style={statusTone_}>
                                {sessionStatusLabel[sessionStatus]}
                            </span>
                        </div>
                        <div className="flex items-center gap-3 flex-wrap text-xs mb-1" style={{ color: 'var(--fg-muted)' }}>
                            <span className="flex items-center gap-1">
                                <IconCalendarEvent size={12} /> {session ? formatDateTime(session.startsAt) : '—'} · {service.durationMinutes} min{service.sessionRepeatWeekly ? ' · cada semana' : ''}
                            </span>
                            {service.isOnline ? (
                                <span className="flex items-center gap-1">
                                    <IconVideo size={12} /> Online
                                </span>
                            ) : null}
                            {service.isPresential ? (
                                <span className="flex items-center gap-1">
                                    <IconMapPin size={12} /> {service.location ?? 'Presencial'}
                                </span>
                            ) : null}
                            {service.price && (
                                <span className="flex items-center gap-1">
                                    <IconCurrencyDollar size={12} /> ${formatCLP(Number(service.price))}
                                </span>
                            )}
                        </div>
                        {service.description && (
                            <p className="text-xs mt-2" style={{ color: 'var(--fg-muted)' }}>{service.description}</p>
                        )}

                        <div className="flex items-center gap-2 flex-wrap mt-3 pt-3" style={{ borderTop: '1px solid var(--border)' }}>
                            {sessionStatus === 'scheduled' && (
                                <>
                                    <PanelButton
                                        variant="secondary"
                                        size="sm"
                                        onClick={() => void handleSessionStatus('completed')}
                                        disabled={sessionStatusBusy}
                                    >
                                        <IconCircleCheck size={13} /> Marcar finalizada
                                    </PanelButton>
                                    <PanelButton
                                        variant="ghost"
                                        size="sm"
                                        onClick={() => void handleSessionStatus('cancelled')}
                                        disabled={sessionStatusBusy}
                                    >
                                        <IconPlayerStop size={13} /> Cancelar sesión
                                    </PanelButton>
                                </>
                            )}
                            {(sessionStatus === 'completed' || sessionStatus === 'cancelled') && (
                                <PanelButton
                                    variant="ghost"
                                    size="sm"
                                    onClick={() => void handleSessionStatus('scheduled')}
                                    disabled={sessionStatusBusy}
                                >
                                    <IconArrowBackUp size={13} /> Volver a programada
                                </PanelButton>
                            )}
                        </div>
                    </div>
                </div>
            </PanelCard>

            {sessions.length > 1 ? (
                <div className="mb-4 flex flex-wrap gap-2" role="tablist" aria-label="Fechas de la sesión">
                    {sessions.map((item) => {
                        const active = item === session;
                        const count = item.bookings.length + attendees.filter((a) => a.status !== 'cancelled' && sameMoment(a.sessionStartsAt ?? service.startsAt, item.startsAt)).length;
                        return (
                            <button
                                key={item.startsAt}
                                type="button"
                                role="tab"
                                aria-selected={active}
                                onClick={() => setSelectedStart(item.startsAt)}
                                className={`rounded-full border px-3 py-1.5 text-xs transition-colors ${active
                                    ? 'border-transparent bg-(--signal,var(--accent)) font-semibold text-[#101113]'
                                    : `border-border hover:border-(--fg-muted)/50 ${item.past ? 'text-fg-muted' : ''}`}`}
                            >
                                {formatChip(item.startsAt)} · {count}/{service.capacity ?? 0}
                            </button>
                        );
                    })}
                </div>
            ) : null}

            {bookings.length > 0 ? (
                <div className="mb-2 flex flex-col gap-2">
                    {bookings.map((booking) => (
                        <PanelCard key={booking.id} size="sm">
                            <div className="flex items-start gap-3">
                                <div className="flex size-9 shrink-0 items-center justify-center rounded-full bg-(--bg-muted) text-fg-muted">
                                    <IconUser size={14} />
                                </div>
                                <div className="min-w-0 flex-1">
                                    <div className="flex flex-wrap items-center gap-2">
                                        <span className="text-sm font-semibold">{booking.clientName ?? 'Sin nombre'}</span>
                                        {paymentLabel[booking.paymentStatus] ? (
                                            <span className="rounded-full bg-(--bg-muted) px-2 py-0.5 text-[11px] font-medium text-fg-muted">{paymentLabel[booking.paymentStatus]}</span>
                                        ) : null}
                                    </div>
                                    <div className="mt-0.5 flex flex-wrap items-center gap-3 text-xs text-fg-muted">
                                        {booking.clientEmail ? <span className="flex items-center gap-1"><IconMail size={11} /> {booking.clientEmail}</span> : null}
                                        {booking.clientPhone ? <span className="flex items-center gap-1"><IconPhone size={11} /> {booking.clientPhone}</span> : null}
                                    </div>
                                </div>
                                <Link href={`/panel/agenda?appt=${booking.id}&fecha=${new Date(session!.startsAt).toLocaleDateString('en-CA')}`} className="shrink-0 text-xs text-accent-ink hover:underline">Ver en agenda</Link>
                            </div>
                        </PanelCard>
                    ))}
                </div>
            ) : null}

            {sessionAttendees.length === 0 ? (bookings.length > 0 ? null : (
                <PanelEmptyState
                    title="Aún no hay asistentes"
                    description={`Agrega ${vocab.clients} o personas externas a esta sesión.`}
                    illustration={<CalendarMascot className="h-auto w-20" />}
                    action={
                        <PanelButton variant="accent" size="sm" onClick={openNew} disabled={!session || capacityFull || sessionStatus !== 'scheduled'}>
                            <IconUserPlus size={14} /> Agregar asistente
                        </PanelButton>
                    }
                />
            )) : (
                <div className="flex flex-col gap-2">
                    {sessionAttendees.map((a) => {
                        const tone = statusTone[a.status];
                        return (
                            <PanelCard key={a.id} size="sm">
                                <div className="flex items-start gap-3">
                                    <div className="w-9 h-9 rounded-full flex items-center justify-center shrink-0" style={{ background: 'var(--bg-muted)', color: 'var(--fg-muted)' }}>
                                        <IconUser size={14} />
                                    </div>
                                    <div className="flex-1 min-w-0">
                                        <div className="flex items-center gap-2 flex-wrap">
                                            <span className="text-sm font-semibold" style={{ color: 'var(--fg)' }}>{a.clientName}</span>
                                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium" style={tone}>
                                                {statusLabel[a.status]}
                                            </span>
                                        </div>
                                        <div className="flex items-center gap-3 flex-wrap text-xs mt-0.5" style={{ color: 'var(--fg-muted)' }}>
                                            {a.clientEmail && (
                                                <span className="flex items-center gap-1">
                                                    <IconMail size={11} /> {a.clientEmail}
                                                </span>
                                            )}
                                            {a.clientPhone && (
                                                <span className="flex items-center gap-1">
                                                    <IconPhone size={11} /> {a.clientPhone}
                                                </span>
                                            )}
                                            {a.pricePaid && (
                                                <span className="flex items-center gap-1">
                                                    <IconCurrencyDollar size={11} /> ${formatCLP(Number(a.pricePaid))} pagado
                                                </span>
                                            )}
                                        </div>
                                    </div>
                                    <div className="flex items-center gap-1 shrink-0">
                                        {a.status === 'registered' && (
                                            <>
                                                <span title="Marcar como asistió">
                                                    <PanelButton
                                                        variant="ghost"
                                                        size="sm"
                                                        onClick={() => void handleChangeStatus(a, 'attended')}
                                                        disabled={actionId === a.id}
                                                    >
                                                        <IconUserCheck size={14} style={{ color: 'var(--color-success)' }} />
                                                    </PanelButton>
                                                </span>
                                                <span title="Marcar como no asistió">
                                                    <PanelButton
                                                        variant="ghost"
                                                        size="sm"
                                                        onClick={() => void handleChangeStatus(a, 'no_show')}
                                                        disabled={actionId === a.id}
                                                    >
                                                        <IconUserX size={14} style={{ color: 'var(--color-warning)' }} />
                                                    </PanelButton>
                                                </span>
                                            </>
                                        )}
                                        {(a.status === 'attended' || a.status === 'no_show') && (
                                            <span title="Volver a inscrito">
                                                <PanelButton
                                                    variant="ghost"
                                                    size="sm"
                                                    onClick={() => void handleChangeStatus(a, 'registered')}
                                                    disabled={actionId === a.id}
                                                >
                                                    <IconUser size={14} />
                                                </PanelButton>
                                            </span>
                                        )}
                                        <span title="Editar">
                                            <PanelButton
                                                variant="ghost"
                                                size="sm"
                                                onClick={() => openEditAttendee(a)}
                                                disabled={actionId === a.id}
                                            >
                                                <IconEdit size={14} />
                                            </PanelButton>
                                        </span>
                                        <PanelButton
                                            variant="ghost"
                                            size="sm"
                                            onClick={() => handleDelete(a.id)}
                                            disabled={actionId === a.id}
                                        >
                                            {actionId === a.id ? <IconLoader2 size={14} className="animate-spin" /> : <IconTrash size={14} />}
                                        </PanelButton>
                                    </div>
                                </div>
                            </PanelCard>
                        );
                    })}
                </div>
            )}

            {formOpen && (
                <AgendaScrollModal
                    title={editingAttendeeId ? 'Editar asistente' : 'Agregar asistente'}
                    size="md"
                    onClose={closeForm}
                    bodyClassName="px-0 py-0"
                    footer={(
                        <div className="flex items-center justify-end gap-2">
                            <PanelButton variant="secondary" size="sm" onClick={closeForm}>Cancelar</PanelButton>
                            <PanelButton variant="accent" size="sm" onClick={() => void handleSubmit()} disabled={saving}>
                                {saving ? <IconLoader2 size={13} className="animate-spin" /> : <IconCheck size={13} />}
                                {editingAttendeeId ? 'Guardar' : 'Agregar'}
                            </PanelButton>
                        </div>
                    )}
                >
                    <div className="flex flex-col gap-4 px-5 py-4">
                            {error && (
                                <div className="flex items-start gap-2 p-3 rounded-xl text-xs" style={{ background: 'var(--color-error-bg)', color: 'var(--color-error)' }}>
                                    <IconAlertCircle size={14} style={{ flexShrink: 0, marginTop: 1 }} />
                                    {error}
                                </div>
                            )}

                            {!editingAttendeeId && clients.length > 0 && (
                                <PanelField label={`Seleccionar ${vocab.client} existente`} hint="Opcional. O ingresa los datos manualmente.">
                                    <select
                                        value={form.clientId}
                                        onChange={(e) => handleClientSelect(e.target.value)}
                                        className="w-full h-9 px-3 rounded-xl text-sm"
                                        style={{ background: 'var(--bg)', border: '1px solid var(--border)', color: 'var(--fg)' }}
                                    >
                                        <option value="">Otro / invitado</option>
                                        {clients.map((c) => (
                                            <option key={c.id} value={c.id}>
                                                {`${c.firstName} ${c.lastName ?? ''}`.trim()}
                                            </option>
                                        ))}
                                    </select>
                                </PanelField>
                            )}

                            <PanelField label="Nombre" required>
                                <input
                                    type="text"
                                    value={form.clientName}
                                    onChange={(e) => setForm((f) => ({ ...f, clientName: e.target.value }))}
                                    placeholder="Nombre del asistente"
                                    className="w-full h-9 px-3 rounded-xl text-sm"
                                    style={{ background: 'var(--bg)', border: '1px solid var(--border)', color: 'var(--fg)' }}
                                />
                            </PanelField>

                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                <PanelField label="Email">
                                    <input
                                        type="email"
                                        value={form.clientEmail}
                                        onChange={(e) => setForm((f) => ({ ...f, clientEmail: e.target.value }))}
                                        placeholder="email@ejemplo.com"
                                        className="w-full h-9 px-3 rounded-xl text-sm"
                                        style={{ background: 'var(--bg)', border: '1px solid var(--border)', color: 'var(--fg)' }}
                                    />
                                </PanelField>
                                <PanelField label="Teléfono">
                                    <input
                                        type="tel"
                                        value={form.clientPhone}
                                        onChange={(e) => setForm((f) => ({ ...f, clientPhone: e.target.value }))}
                                        placeholder="+56 9..."
                                        className="w-full h-9 px-3 rounded-xl text-sm"
                                        style={{ background: 'var(--bg)', border: '1px solid var(--border)', color: 'var(--fg)' }}
                                    />
                                </PanelField>
                            </div>

                            <PanelField label="Monto pagado" hint="Opcional. Deja vacío si aún no paga.">
                                <input
                                    type="number"
                                    min={0}
                                    step={100}
                                    value={form.pricePaid}
                                    onChange={(e) => setForm((f) => ({ ...f, pricePaid: e.target.value }))}
                                    placeholder={service.price ?? '0'}
                                    className="w-full h-9 px-3 rounded-xl text-sm"
                                    style={{ background: 'var(--bg)', border: '1px solid var(--border)', color: 'var(--fg)' }}
                                />
                            </PanelField>

                            <PanelField label="Notas" hint="Opcional.">
                                <textarea
                                    value={form.notes}
                                    onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))}
                                    rows={2}
                                    className="w-full px-3 py-2 rounded-xl text-sm resize-none"
                                    style={{ background: 'var(--bg)', border: '1px solid var(--border)', color: 'var(--fg)' }}
                                />
                            </PanelField>
                    </div>
                </AgendaScrollModal>
            )}
        </AgendaMisServiciosShell>
    );
}
