import { useState, type Dispatch, type SetStateAction } from 'react';
import { IconCalendarEvent, IconMapPin, IconVideo } from '@tabler/icons-react';
import { agendaNoShowSettlement } from '@simple/utils';
import { AgendaScrollModal } from '@/components/panel/agenda-scroll-modal';
import { useAgendaVocab } from '@/components/panel/agenda-vocab-context';
import { AppointmentMeetingLink } from '@/components/panel/appointment-meeting-link';
import {
    cancelAppointmentSeries,
    markAppointmentPaid,
    patchAppointmentStatus,
    resendAppointmentReminderEmail,
    type AgendaAppointment,
    type AgendaClient,
    type AgendaProfile,
    type AgendaService,
} from '@/lib/agenda-api';
import { STATUS_COLORS, STATUS_LABELS } from '@/lib/appointment-status';
import { fmtDateShort, fmtDateTz, formatClp } from '@/lib/format';
import { meetingProviderLabel } from '@/lib/meeting-url';
import { appointmentServiceName, capitalize, DEFAULT_TIMEZONE, isOpenAppointment, isValidEmail } from './agenda-helpers';
import { AppointmentActions } from './appointment-actions';
import { AppointmentCancelConfirm } from './appointment-cancel-confirm';
import { AppointmentEditModal } from './appointment-edit-modal';
import { AppointmentNotes, useAppointmentNotes } from './appointment-notes';
import { AppointmentReminders, type ReminderFeedback } from './appointment-reminders';
import { AppointmentSurvey } from './appointment-survey';
import { appointmentWhatsApp } from './appointment-whatsapp';
import { SessionDocumentModal } from './session-document-modal';

type AppointmentDetailModalProps = {
    appointment: AgendaAppointment;
    profile: AgendaProfile | null;
    services: AgendaService[];
    timeLabel: (iso: string) => string;
    /** Actualiza esta cita en la ventana y en el calendario. */
    onChange: (changes: Partial<AgendaAppointment>) => void;
    onAppointmentsChange: Dispatch<SetStateAction<AgendaAppointment[]>>;
    onClientsChange: Dispatch<SetStateAction<AgendaClient[]>>;
    onSlotFreed: (appt: AgendaAppointment) => void;
    onReload: () => Promise<void>;
    onClose: () => void;
};

/**
 * Orden: quién y cuándo arriba, datos en dos columnas, avisos, nota de sesión y acciones fijas abajo.
 * Lo secundario vive en el menú «Más acciones».
 */
export function AppointmentDetailModal({
    appointment: appt, profile, services, timeLabel, onChange, onAppointmentsChange, onClientsChange, onSlotFreed, onReload, onClose,
}: AppointmentDetailModalProps) {
    const vocab = useAgendaVocab();
    const [error, setError] = useState<string | null>(null);
    const [editing, setEditing] = useState(false);
    const [documentOpen, setDocumentOpen] = useState(false);
    const [confirmCancel, setConfirmCancel] = useState(false);
    const [savingStatus, setSavingStatus] = useState<string | null>(null);
    const [markingPaid, setMarkingPaid] = useState(false);
    const [sendingEmail, setSendingEmail] = useState(false);
    const [emailPromptOpen, setEmailPromptOpen] = useState(false);
    const [feedback, setFeedback] = useState<ReminderFeedback | null>(null);
    const notes = useAppointmentNotes(appt.id, setError);
    const timezone = profile?.timezone ?? DEFAULT_TIMEZONE;

    const handleStatusChange = async (status: string) => {
        const previous = appt.status;
        onChange({ status });
        setConfirmCancel(false);
        setSavingStatus(status);
        setError(null);
        try {
            const result = await patchAppointmentStatus(appt.id, status);
            if (!result.ok) {
                onChange({ status: previous });
                setError(result.error ?? 'No se pudo guardar el cambio.');
            } else if (status === 'cancelled') {
                onSlotFreed(appt);
            }
        } catch (err) {
            onChange({ status: previous });
            setError(err instanceof Error ? err.message : 'No se pudo guardar el cambio.');
        } finally {
            setSavingStatus(null);
        }
    };

    const handleCancelSeries = async (scope: 'future' | 'all') => {
        setSavingStatus('cancelled');
        setError(null);
        try {
            const result = await cancelAppointmentSeries(appt.id, scope);
            setConfirmCancel(false);
            if (!result.ok) {
                setError(result.error ?? 'No se pudo cancelar la serie.');
                return;
            }
            const anchor = new Date(appt.startsAt).getTime();
            onAppointmentsChange((prev) => prev.map((item) => {
                if (item.seriesId !== appt.seriesId || (item.status !== 'confirmed' && item.status !== 'pending')) return item;
                if (scope === 'future' && new Date(item.startsAt).getTime() < anchor) return item;
                return { ...item, status: 'cancelled' };
            }));
            onChange({ status: 'cancelled' });
            onSlotFreed(appt);
        } catch (err) {
            setError(err instanceof Error ? err.message : 'No se pudo cancelar la serie.');
        } finally {
            setSavingStatus(null);
        }
    };

    const handleMarkPaid = async (method: 'cash' | 'transfer') => {
        if (markingPaid) return;
        setMarkingPaid(true);
        setError(null);
        try {
            const result = await markAppointmentPaid(appt.id, { method });
            // Con abono: la API decide si quedó con abono pagado o pagada completa.
            if (result.ok) onChange({ paymentStatus: result.appointment?.paymentStatus ?? 'paid' });
            else setError(result.error ?? 'No pudimos registrar el pago.');
        } catch (err) {
            setError(err instanceof Error ? err.message : 'No pudimos registrar el pago.');
        } finally {
            setMarkingPaid(false);
        }
    };

    const handleSendEmail = async (typedEmail?: string) => {
        const email = (typedEmail ?? appt.clientEmail ?? appt.client?.email ?? '').trim();
        setFeedback(null);
        if (!email) {
            setEmailPromptOpen(true);
            return;
        }
        if (!isValidEmail(email)) {
            setFeedback({ kind: 'error', text: 'Ingresa un correo electrónico válido.' });
            return;
        }
        setSendingEmail(true);
        try {
            const result = await resendAppointmentReminderEmail(appt.id, typedEmail ? email : null);
            if (!result.ok) {
                setFeedback({ kind: 'error', text: result.error ?? 'No pudimos enviar el recordatorio por correo.' });
                return;
            }
            const savedEmail = result.email ?? email;
            if (result.appointment) onChange({ ...result.appointment, clientEmail: savedEmail });
            if (appt.clientId) {
                onClientsChange((prev) => prev.map((client) => (client.id === appt.clientId && !client.email ? { ...client, email: savedEmail } : client)));
            }
            setEmailPromptOpen(false);
            setFeedback({ kind: 'success', text: `Recordatorio enviado por correo a ${savedEmail}.` });
        } catch (err) {
            setFeedback({ kind: 'error', text: err instanceof Error ? err.message : 'No pudimos enviar el recordatorio por correo.' });
        } finally {
            setSendingEmail(false);
        }
    };

    if (editing) {
        return (
            <AppointmentEditModal
                appointment={appt}
                profile={profile}
                onSaved={(changes) => {
                    onChange(changes);
                    setEditing(false);
                    void onReload();
                }}
                onClose={() => setEditing(false)}
            />
        );
    }

    const isOpenStatus = isOpenAppointment(appt);
    const whatsapp = appointmentWhatsApp(appt, profile, vocab.client);
    const clientLabel = appt.clientName ?? appt.client?.firstName ?? 'Cita';
    const serviceLabel = appt.service?.name ?? null;
    // El teal de "confirmada" casi no se ve en tema oscuro: en el chip usamos el color de marca.
    const statusColor = appt.status === 'confirmed' ? 'var(--accent)' : (STATUS_COLORS[appt.status] ?? 'var(--agenda-status-confirmed)');
    const dateTitle = capitalize(profile ? fmtDateTz(appt.startsAt, profile.timezone) : fmtDateShort(new Date(appt.startsAt)));
    const priceLabel = appt.price ? formatClp(appt.price) : null;
    const modalityLabel = appt.modality === 'online'
        ? 'Online'
        : appt.modality === 'presential' ? (appt.location ?? 'Presencial') : null;

    return (
        <>
            <AgendaScrollModal
                title="Detalle de cita"
                onClose={onClose}
                size="md"
                footer={(
                    <AppointmentActions
                        appointment={appt}
                        whatsapp={whatsapp}
                        savingStatus={savingStatus}
                        markingPaid={markingPaid}
                        resendingEmail={sendingEmail}
                        onStatusChange={(status) => void handleStatusChange(status)}
                        onEdit={() => setEditing(true)}
                        onMarkPaid={(method) => void handleMarkPaid(method)}
                        onResendEmail={() => void handleSendEmail()}
                        onAskCancel={() => setConfirmCancel(true)}
                    />
                )}
            >
                <div className="flex flex-col gap-5">
                {/* Quién */}
                <div>
                    <div className="flex flex-wrap items-center gap-2">
                        <span
                            className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold text-(--fg)"
                            style={{ background: `color-mix(in srgb, ${statusColor} 16%, transparent)` }}
                        >
                            <span className="h-2 w-2 rounded-full" style={{ background: statusColor }} aria-hidden />
                            {STATUS_LABELS[appt.status] ?? appt.status}
                        </span>
                        {appt.seriesId && (
                            <span className="agenda-panel-series-badge rounded-full px-2.5 py-1 text-xs font-medium">
                                {appt.recurrenceFrequency === 'biweekly' ? 'Serie quincenal' : appt.recurrenceFrequency === 'monthly' ? 'Serie mensual' : 'Serie semanal'}
                            </span>
                        )}
                    </div>
                    <p className="mt-3 text-xl font-bold leading-tight agenda-panel-fg">{clientLabel}</p>
                    <p className="mt-1 text-sm text-(--fg-muted)">
                        {[serviceLabel, `${appt.durationMinutes} min`].filter(Boolean).join(' · ')}
                    </p>
                </div>

                {/* Cuándo */}
                <div className="flex flex-wrap items-center gap-3 rounded-2xl p-3.5 bg-(--bg-subtle)">
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-(--surface) text-(--fg-secondary)">
                        <IconCalendarEvent size={18} />
                    </span>
                    <div className="min-w-44 flex-1">
                        {dateTitle && <p className="text-sm font-semibold agenda-panel-fg">{dateTitle}</p>}
                        <p className="text-sm text-(--fg-muted)">
                            {timeLabel(appt.startsAt)} – {timeLabel(appt.endsAt)}
                        </p>
                    </div>
                    {appt.modality === 'online' && !appt.meetingUrl && isOpenStatus && (
                        <AppointmentMeetingLink
                            key={appt.id}
                            appointmentId={appt.id}
                            onSaved={(meetingUrl) => {
                                onChange({ meetingUrl });
                            }}
                        />
                    )}
                    {appt.modality === 'online' && appt.meetingUrl && (
                        <a
                            href={appt.meetingUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="agenda-panel-btn-outline inline-flex items-center gap-1.5 border px-3 transition-colors hover:bg-(--surface) justify-center h-9 rounded-button text-sm font-medium"
                        >
                            <IconVideo size={14} /> {meetingProviderLabel(appt.meetingUrl) === 'Videollamada' ? 'Unirse' : `Unirse a ${meetingProviderLabel(appt.meetingUrl)}`}
                        </a>
                    )}
                </div>

                {/* Datos */}
                {(modalityLabel || priceLabel || appt.paymentStatus === 'paid' || appt.paymentStatus === 'pending' || appt.paymentStatus === 'partial') && (
                    <dl className="grid grid-cols-2 gap-x-4 gap-y-3">
                        {modalityLabel && (
                            <div className="min-w-0">
                                <dt className="text-xs text-(--fg-muted)">Modalidad</dt>
                                <dd className="mt-0.5 flex items-center gap-1.5 text-sm agenda-panel-fg">
                                    {appt.modality === 'online' ? <IconVideo size={14} /> : <IconMapPin size={14} />}
                                    <span className="truncate">{modalityLabel}</span>
                                </dd>
                            </div>
                        )}
                        {(priceLabel || appt.paymentStatus === 'paid' || appt.paymentStatus === 'pending' || appt.paymentStatus === 'partial') && (
                            <div className="min-w-0">
                                <dt className="text-xs text-(--fg-muted)">Pago</dt>
                                <dd className="mt-0.5 text-sm agenda-panel-fg">
                                    {priceLabel ?? '—'}
                                    {appt.paymentStatus === 'paid' ? (
                                        <span className="text-(--accent-ink)"> · pagada</span>
                                    ) : appt.paymentStatus === 'partial' ? (
                                        <span className="text-(--accent-ink)"> · abono pagado, falta el saldo</span>
                                    ) : appt.paymentStatus === 'pending' ? (
                                        <span className="text-(--color-warning)">
                                            {appt.depositAmount ? ` · abono de ${formatClp(appt.depositAmount)} pendiente` : ' · pendiente'}
                                        </span>
                                    ) : appt.paymentStatus === 'waived' ? (
                                        <span className="text-(--fg-muted)"> · no se cobra</span>
                                    ) : null}
                                </dd>
                            </div>
                        )}
                    </dl>
                )}

                {appt.status === 'no_show' && (() => {
                    const paid = appt.paymentStatus === 'paid'
                        ? Number(appt.price ?? 0)
                        : appt.paymentStatus === 'partial' ? Number(appt.depositAmount ?? 0) : 0;
                    if (!(paid > 0)) return null;
                    const settlement = agendaNoShowSettlement(profile?.depositNoShowPolicy ?? 'forfeit', paid);
                    return (
                        <div className="rounded-xl border p-3 text-sm leading-relaxed bg-(--bg-subtle) border-(--border)">
                            <p className="font-semibold agenda-panel-fg">Según tu regla de inasistencia</p>
                            <p className="mt-0.5 text-(--fg-secondary)">
                                {settlement.credit > 0
                                    ? `Pagó ${formatClp(paid)}: queda como saldo a favor para otra cita.`
                                    : settlement.refund > 0
                                        ? `Pagó ${formatClp(paid)}: devuélvele ${formatClp(settlement.refund)}${settlement.kept > 0 ? ` y conservas ${formatClp(settlement.kept)}` : ''}.`
                                        : `Pagó ${formatClp(paid)}: lo conservas completo.`}
                            </p>
                            {settlement.refund > 0 ? (
                                <p className="mt-1 text-xs text-(--fg-muted)">
                                    La devolución la haces tú desde Mercado Pago o por transferencia. Puedes cambiar la regla en Reglas de reserva.
                                </p>
                            ) : null}
                        </div>
                    );
                })()}

                {appt.internalNotes && (
                    <div className="rounded-xl p-3 text-sm bg-(--bg-subtle) text-(--fg-muted)">
                        {appt.internalNotes}
                    </div>
                )}

                {appt.preconsultResponses && appt.preconsultResponses.length > 0 && (
                    <div>
                        <p className="mb-2 text-xs font-semibold agenda-panel-fg">Pre-consulta</p>
                        <div className="flex flex-col gap-2">
                            {appt.preconsultResponses.map((r, i) => (
                                <div key={i} className="rounded-lg p-2.5 bg-(--bg-subtle)">
                                    <p className="mb-0.5 text-2xs font-medium">{r.label}</p>
                                    <p className="whitespace-pre-wrap text-sm">{r.value || <span>—</span>}</p>
                                </div>
                            ))}
                        </div>
                    </div>
                )}

                <AppointmentReminders
                    appointment={appt}
                    whatsapp={whatsapp}
                    sending={sendingEmail}
                    promptOpen={emailPromptOpen}
                    feedback={feedback}
                    onSend={(email) => void handleSendEmail(email)}
                />

                <AppointmentNotes notes={notes} timezone={timezone} onOpenDocument={() => setDocumentOpen(true)} />

                {error ? (
                    <div role="alert" className="rounded-xl border px-3 py-2 text-xs bg-(--color-error-bg) text-(--color-error) border-(--color-error-border)">
                        {error}
                    </div>
                ) : null}

                {confirmCancel ? (
                    <AppointmentCancelConfirm
                        isSeries={Boolean(appt.seriesId)}
                        savingStatus={savingStatus}
                        onCancelOne={() => void handleStatusChange('cancelled')}
                        onCancelSeries={(scope) => void handleCancelSeries(scope)}
                        onClose={() => setConfirmCancel(false)}
                    />
                ) : null}

                {appt.status === 'completed' ? <AppointmentSurvey appointmentId={appt.id} phone={whatsapp.phone} /> : null}
                </div>
            </AgendaScrollModal>
            <SessionDocumentModal
                open={documentOpen}
                onClose={() => setDocumentOpen(false)}
                appointment={appt}
                profile={profile}
                noteContent={notes.content}
                serviceName={appointmentServiceName(appt, services)}
            />
        </>
    );
}
