import Link from 'next/link';
import { useEffect, useState, type Dispatch, type SetStateAction } from 'react';
import { IconLoader2 } from '@tabler/icons-react';
import { ModernDateInput, ModernTimeSelect } from '@simple/ui';
import { ClpInput } from '@simple/ui/panel';
import { parseDateTimeInTimezone } from '@simple/utils';
import { AgendaScrollModal } from '@/components/panel/agenda-scroll-modal';
import { useAgendaVocab } from '@/components/panel/agenda-vocab-context';
import {
    createAgendaAppointment,
    createAgendaClient,
    fetchClientPacks,
    type AgendaAppointment,
    type AgendaClient,
    type AgendaClientPack,
    type AgendaLocation,
    type AgendaProfile,
    type AgendaService,
    type BlockedSlot,
    type WaitlistEntry,
} from '@/lib/agenda-api';
import { getTimeSlotOptions, mergeDateTimeParts, splitDateTimeParts } from '@/lib/date-time-fields';
import { appointmentModalityOptions, dayModalityOf, DEFAULT_TIMEZONE, isValidEmail, type ManualPaymentMethod, type WeekRule } from './agenda-helpers';
import { AppointmentClientField } from './appointment-client-field';
import { newAppointmentForm, withService, type AppointmentForm } from './appointment-form';
import { AppointmentMoreOptions } from './appointment-more-options';

/** Datos con los que se abre la ventana. */
export type CreateAppointmentRequest = { start?: Date; clientId?: string; waitlistEntry?: WaitlistEntry };

type AppointmentCreateModalProps = {
    request: CreateAppointmentRequest;
    services: AgendaService[];
    clients: AgendaClient[];
    locations: AgendaLocation[];
    profile: AgendaProfile | null;
    weekRules: WeekRule[];
    appointments: AgendaAppointment[];
    blockedSlots: BlockedSlot[];
    onClientsChange: Dispatch<SetStateAction<AgendaClient[]>>;
    onCreated: (clientId: string | null) => void;
    onClose: () => void;
};

function withClient(form: AppointmentForm, client: AgendaClient | undefined): AppointmentForm {
    return {
        ...form,
        clientId: client?.id ?? '',
        clientName: client ? `${client.firstName} ${client.lastName ?? ''}`.trim() : '',
        clientEmail: client?.email ?? '',
        clientPhone: client?.whatsapp ?? client?.phone ?? '',
        clientPackId: '',
    };
}

export function AppointmentCreateModal({
    request, services, clients, locations, profile, weekRules, appointments, blockedSlots, onClientsChange, onCreated, onClose,
}: AppointmentCreateModalProps) {
    const vocab = useAgendaVocab();
    const timezone = profile?.timezone ?? DEFAULT_TIMEZONE;
    const requestedClientId = request.clientId ?? request.waitlistEntry?.clientId ?? '';
    const initialClient = clients.find((client) => client.id === requestedClientId);
    const [form, setForm] = useState<AppointmentForm>(() => {
        const { start, waitlistEntry } = request;
        let next = newAppointmentForm({ start, service: services[0], locations, profile });
        if (initialClient) next = withClient(next, initialClient);
        else if (waitlistEntry) next = { ...next, clientName: waitlistEntry.clientName, clientPhone: waitlistEntry.clientPhone ?? '' };
        return waitlistEntry?.serviceId ? withService(next, waitlistEntry.serviceId, services, locations) : next;
    });
    const [clientMode, setClientMode] = useState<'existing' | 'new'>(
        initialClient || (!request.waitlistEntry && clients.length > 0) ? 'existing' : 'new',
    );
    const [activeClientPacks, setActiveClientPacks] = useState<AgendaClientPack[]>([]);
    const [creating, setCreating] = useState(false);
    const [error, setError] = useState('');
    const { date, time } = splitDateTimeParts(form.startsAt);

    // Al elegir día o servicio, propone la modalidad que atiendes ese día. Después se puede cambiar.
    const dayModality = dayModalityOf(weekRules, date);
    useEffect(() => {
        if (!dayModality) return;
        const service = services.find((item) => item.id === form.serviceId);
        if (!appointmentModalityOptions(service).includes(dayModality)) return;
        setForm((prev) => (prev.modality === dayModality ? prev : { ...prev, modality: dayModality }));
    }, [dayModality, form.serviceId, form.startsAt, services]);

    // Bonos vigentes del cliente elegido.
    useEffect(() => {
        setActiveClientPacks([]);
        if (!form.clientId) return;
        let active = true;
        void fetchClientPacks({ clientId: form.clientId, status: 'active' }).then((packs) => {
            if (active) setActiveClientPacks(packs);
        });
        return () => { active = false; };
    }, [form.clientId]);

    const start = parseDateTimeInTimezone(form.startsAt, timezone);
    const startMs = start.getTime();
    const endMs = startMs + Math.max(15, Number(form.durationMinutes) || 50) * 60_000;
    const overlaps = (item: { startsAt: string; endsAt: string }) => (
        new Date(item.startsAt).getTime() < endMs && new Date(item.endsAt).getTime() > startMs
    );
    const overlappingAppt = appointments.find((appt) => appt.status !== 'cancelled' && overlaps(appt));
    const overlappingBlock = overlappingAppt ? undefined : blockedSlots.find(overlaps);

    const hasMp = Boolean(profile?.acceptsMp && profile?.mpConnected);
    const hasTransfer = Boolean(profile?.acceptsTransfer && profile?.bankTransferData);
    const hasLink = Boolean(profile?.acceptsPaymentLink && profile?.paymentLinkUrl);

    const handleCreate = async () => {
        setError('');
        const clientName = form.clientName.trim();
        const email = form.clientEmail.trim();
        const phone = form.clientPhone.trim();
        if (!clientName && !form.clientId) {
            setError(`Indica el nombre del ${vocab.client} o selecciona uno existente.`);
            return;
        }
        if (email && !isValidEmail(email)) {
            setError('Ingresa un correo electrónico válido.');
            return;
        }
        if (!Number.isFinite(form.durationMinutes) || form.durationMinutes < 15) {
            setError('La duración mínima es de 15 minutos.');
            return;
        }
        if (startMs < Date.now() - 60_000) {
            setError('No puedes agendar una cita en una fecha u hora que ya pasó.');
            return;
        }
        setCreating(true);
        try {
            const { recurrenceFrequency, recurrenceCount, startsAt, ...restForm } = form;
            const recurring = recurrenceFrequency !== 'none';
            // Cliente nuevo: se crea su ficha antes de la cita, para que quede en Clientes.
            let clientId = form.clientId || null;
            if (!clientId) {
                const [firstName = '', ...rest] = clientName.split(/\s+/);
                const created = await createAgendaClient({
                    firstName, lastName: rest.join(' ') || null, email: email || null, phone: phone || null, whatsapp: phone || null,
                });
                if (!created.ok || !created.client) {
                    setError(created.error ?? `No pudimos crear la ficha del ${vocab.client}.`);
                    return;
                }
                const newClient = created.client;
                clientId = newClient.id;
                onClientsChange((prev) => [...prev, newClient]);
                // Si la cita falla, reintentar no debe crear la ficha otra vez.
                setForm((prev) => ({ ...prev, clientId: newClient.id }));
                setClientMode('existing');
            }
            const result = await createAgendaAppointment({
                ...restForm,
                startsAt: Number.isNaN(startMs) ? startsAt : start.toISOString(),
                clientId,
                clientPhone: phone || null,
                clientName: clientName || null,
                clientEmail: email || null,
                serviceId: form.serviceId || null,
                location: form.modality === 'presential' ? (form.location || null) : null,
                price: form.clientPackId ? null : (form.price || null),
                bookingPaymentMethod: form.clientPackId || !(Number(form.price) > 0) ? null : form.bookingPaymentMethod,
                whatsappReminderOptIn: Boolean(form.whatsappReminderOptIn && phone),
                recurrenceFrequency: recurring ? recurrenceFrequency : undefined,
                recurrenceCount: recurring ? Math.max(2, Math.min(52, recurrenceCount)) : undefined,
                clientPackId: form.clientPackId || null,
            });
            if (!result.ok) {
                setError(result.error ?? 'Error al crear la cita.');
                return;
            }
            if (email) {
                onClientsChange((prev) => prev.map((client) => (client.id === clientId && !client.email ? { ...client, email } : client)));
            }
            onCreated(clientId);
        } catch (err) {
            setError(err instanceof Error ? err.message : 'Error al crear la cita.');
        } finally {
            setCreating(false);
        }
    };

    const footer = (
        <div className="modal-actions">
            <button
                type="button"
                onClick={() => onClose()}
                className="inline-flex items-center justify-center gap-2 border transition-colors hover:bg-(--bg-subtle) disabled:opacity-60 agenda-panel-btn-outline h-10 rounded-button px-4 text-sm font-medium"
            >
                Cancelar
            </button>
            <button
                type="button"
                onClick={() => void handleCreate()}
                disabled={creating}
                className="inline-flex items-center justify-center gap-2 disabled:opacity-60 agenda-panel-btn-accent h-10 rounded-button px-4 text-sm font-medium"
            >
                {creating && <IconLoader2 size={14} className="animate-spin" />}
                {creating ? 'Guardando…' : 'Crear cita'}
            </button>
        </div>
    );

    return (
        <AgendaScrollModal title="Nueva cita" onClose={onClose} size="md" footer={footer}>
            <div className="flex flex-col gap-4">
                <AppointmentClientField
                    form={form}
                    setForm={setForm}
                    clients={clients}
                    profile={profile}
                    mode={clientMode}
                    onModeChange={setClientMode}
                    onClientChange={(clientId) => setForm((prev) => withClient(prev, clients.find((client) => client.id === clientId)))}
                />

                {/* Service */}
                {services.length > 0 && (
                    <div className="flex flex-col gap-1.5">
                        <label htmlFor="agenda-agenda-servicio" className="text-xs font-medium">Servicio</label>
                        <select id="agenda-agenda-servicio" value={form.serviceId} onChange={(e) => setForm((p) => withService(p, e.target.value, services, locations))} className="field-input">
                            <option value="">— Sin servicio —</option>
                            {services.map((s) => (
                                <option key={s.id} value={s.id}>{s.name} ({s.durationMinutes} min)</option>
                            ))}
                        </select>
                    </div>
                )}

                {/* Fecha y hora */}
                <div className="flex flex-col gap-2">
                    <div className="grid grid-cols-2 gap-3">
                        <div className="flex flex-col gap-1.5">
                            <label className="text-xs font-medium">Fecha</label>
                            <ModernDateInput
                                value={date}
                                onChange={(newDate) => {
                                    setForm((p) => ({ ...p, startsAt: mergeDateTimeParts(newDate, time) }));
                                }}
                                placeholder="Seleccionar fecha"
                            />
                        </div>
                        <div className="flex flex-col gap-1.5">
                            <label className="text-xs font-medium">Hora</label>
                            <ModernTimeSelect
                                value={time}
                                onChange={(newTime) => {
                                    setForm((p) => ({ ...p, startsAt: mergeDateTimeParts(date, newTime) }));
                                }}
                                options={getTimeSlotOptions(time)}
                                placeholder="Seleccionar hora"
                            />
                        </div>
                    </div>
                    {(overlappingAppt || overlappingBlock) && (
                        <p className="rounded-xl border px-3 py-2 text-xs text-(--fg) border-(--color-warning) bg-(--color-warning)/10">
                            {overlappingAppt
                                ? `Aviso: ya tienes una cita con ${overlappingAppt.clientName || vocab.client} en este horario. Puedes agendar igual si es sobrecupo.`
                                : 'Aviso: tienes un bloqueo en este horario. Puedes agendar igual si lo necesitas.'}
                        </p>
                    )}
                </div>

                {/* Bono activo del paciente (visible directo para evitar cobrar por error) */}
                {form.clientId && activeClientPacks.length > 0 && (
                    <div className="flex flex-col gap-1.5 rounded-xl border p-3 bg-(--bg-subtle) border-(--border)">
                        <label className="text-xs font-medium">Usar bono del {vocab.client}</label>
                        <select aria-label={`Usar bono del ${vocab.client}`}
                            value={form.clientPackId}
                            onChange={(e) => setForm((p) => ({ ...p, clientPackId: e.target.value }))}
                            className="field-input"
                        >
                            <option value="">No usar bono</option>
                            {activeClientPacks.map((cp) => {
                                const remaining = cp.sessionsTotal - cp.sessionsUsed;
                                return (
                                    <option key={cp.id} value={cp.id}>
                                        {cp.name} — {remaining} sesión(es) disponibles
                                    </option>
                                );
                            })}
                        </select>
                        {form.clientPackId && (
                            <p className="text-xs agenda-panel-muted">
                                Se descontará una sesión del bono{form.recurrenceFrequency !== 'none' ? ` por cada cita de la serie (${form.recurrenceCount} en total)` : ''}. No se cobrará precio.
                            </p>
                        )}
                    </div>
                )}

                {/* Precio + Método de pago (cuando no usa bono) */}
                {!form.clientPackId && (
                    <div className="flex flex-col gap-1.5">
                        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                            <div className="flex flex-col gap-1.5">
                                <label htmlFor="agenda-agenda-precio-clp-2" className="text-xs font-medium">Precio (CLP)</label>
                                <ClpInput id="agenda-agenda-precio-clp-2"
                                    placeholder="Ej: 35.000"
                                    value={form.price}
                                    onValueChange={(price) => setForm((p) => ({ ...p, price }))}
                                    className="field-input"
                                />
                            </div>
                            {Number(form.price) > 0 && (
                                <div className="flex flex-col gap-1.5">
                                    <label htmlFor="agenda-agenda-metodo-de-pago-2" className="text-xs font-medium">Método de pago</label>
                                    <select id="agenda-agenda-metodo-de-pago-2"
                                        value={form.bookingPaymentMethod}
                                        onChange={(e) => setForm((p) => ({ ...p, bookingPaymentMethod: e.target.value as ManualPaymentMethod }))}
                                        className="field-input"
                                    >
                                        {hasMp && <option value="mp">Mercado Pago</option>}
                                        {hasTransfer && <option value="transfer">Transferencia bancaria</option>}
                                        {hasLink && <option value="link">Link de pago</option>}
                                        <option value="cash">Efectivo / en consulta</option>
                                    </select>
                                </div>
                            )}
                        </div>
                        {Number(form.price) > 0 && (
                            form.bookingPaymentMethod === 'mp' ? (
                                <p className="text-xs agenda-panel-muted">
                                    Generaremos el botón de pago de Mercado Pago en el correo de la cita y quedará pendiente en Cobros.
                                </p>
                            ) : form.bookingPaymentMethod === 'transfer' ? (
                                <p className="text-xs agenda-panel-muted">
                                    Enviaremos tus datos de transferencia en el correo de la cita y quedará pendiente en Cobros.
                                </p>
                            ) : form.bookingPaymentMethod === 'link' ? (
                                <p className="text-xs agenda-panel-muted">
                                    Enviaremos tu link de pago en el correo de la cita y quedará pendiente en Cobros.
                                </p>
                            ) : !hasTransfer && !hasMp ? (
                                <p className="text-xs agenda-panel-muted">
                                    ¿Quieres cobrar por transferencia o Mercado Pago?{' '}
                                    <Link href="/panel/cobros/como-te-pagan" className="underline">
                                        Configúralo en Cómo te pagan
                                    </Link>.
                                </p>
                            ) : null
                        )}
                    </div>
                )}

                <AppointmentMoreOptions form={form} setForm={setForm} services={services} locations={locations} dayModality={dayModality} />

                {error ? <p role="alert" className="text-sm text-(--color-error)">{error}</p> : null}
            </div>
        </AgendaScrollModal>
    );
}
