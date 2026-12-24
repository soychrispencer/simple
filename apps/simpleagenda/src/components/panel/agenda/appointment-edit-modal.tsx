import { useState } from 'react';
import { IconLoader2 } from '@tabler/icons-react';
import { ModernDateInput, ModernTimeSelect } from '@simple/ui';
import { ClpInput } from '@simple/ui/panel';
import { parseDateTimeInTimezone } from '@simple/utils';
import { AgendaScrollModal } from '@/components/panel/agenda-scroll-modal';
import { updateAgendaAppointment, type AgendaAppointment, type AgendaProfile } from '@/lib/agenda-api';
import { getTimeSlotOptions, mergeDateTimeParts, splitDateTimeParts } from '@/lib/date-time-fields';
import { DEFAULT_TIMEZONE, defaultManualPaymentMethod, isValidEmail, toDatetimeLocalValue, type ManualPaymentMethod } from './agenda-helpers';

const PAYMENT_METHODS = ['mp', 'transfer', 'link', 'cash'];

type AppointmentEditModalProps = {
    appointment: AgendaAppointment;
    profile: AgendaProfile | null;
    onSaved: (changes: Partial<AgendaAppointment>) => void;
    onClose: () => void;
};

export function AppointmentEditModal({ appointment, profile, onSaved, onClose }: AppointmentEditModalProps) {
    const timezone = profile?.timezone ?? DEFAULT_TIMEZONE;
    const [form, setForm] = useState(() => ({
        startsAt: toDatetimeLocalValue(appointment.startsAt, timezone),
        durationMinutes: appointment.durationMinutes,
        price: appointment.price ?? '',
        internalNotes: appointment.internalNotes ?? '',
        clientEmail: appointment.clientEmail ?? appointment.client?.email ?? '',
        clientPhone: appointment.clientPhone ?? appointment.client?.whatsapp ?? appointment.client?.phone ?? '',
        bookingPaymentMethod: (PAYMENT_METHODS.includes(appointment.bookingPaymentMethod ?? '')
            ? appointment.bookingPaymentMethod
            : defaultManualPaymentMethod(profile)) as ManualPaymentMethod,
    }));
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState('');
    const { date, time } = splitDateTimeParts(form.startsAt);

    const handleSave = async () => {
        if (!Number.isFinite(form.durationMinutes) || form.durationMinutes < 15) {
            setError('La duración mínima es de 15 minutos.');
            return;
        }
        const email = form.clientEmail.trim();
        if (email && !isValidEmail(email)) {
            setError('Ingresa un correo electrónico válido.');
            return;
        }
        setSaving(true);
        setError('');
        try {
            const start = parseDateTimeInTimezone(form.startsAt, timezone);
            const canChangePayment = appointment.paymentStatus !== 'paid' && appointment.paymentStatus !== 'partial' && Number(form.price) > 0;
            const result = await updateAgendaAppointment(appointment.id, {
                startsAt: Number.isNaN(start.getTime()) ? form.startsAt : start.toISOString(),
                durationMinutes: form.durationMinutes,
                price: form.price || null,
                internalNotes: form.internalNotes || null,
                clientEmail: email || null,
                clientPhone: form.clientPhone.trim() || null,
                ...(canChangePayment ? { bookingPaymentMethod: form.bookingPaymentMethod } : {}),
            } as Partial<AgendaAppointment>);
            if (result.ok && result.appointment) onSaved(result.appointment);
            else setError(result.error ?? 'No se pudo guardar los cambios.');
        } catch (err) {
            setError(err instanceof Error ? err.message : 'No se pudo guardar los cambios.');
        } finally {
            setSaving(false);
        }
    };

    return (
        <AgendaScrollModal title="Editar cita" onClose={onClose} size="md">
                <div className="flex flex-col gap-4">
                    <div className="flex flex-col gap-3">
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
                        <div className="grid grid-cols-2 gap-3">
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
                            <div className="flex flex-col gap-1.5">
                                <label htmlFor="agenda-agenda-duracion-min" className="text-xs font-medium">Duración (min)</label>
                                <input id="agenda-agenda-duracion-min"
                                    type="number"
                                    min={15}
                                    step={5}
                                    value={form.durationMinutes}
                                    onChange={(e) => setForm((p) => ({ ...p, durationMinutes: Number(e.target.value) }))}
                                    className="field-input"
                                />
                            </div>
                        </div>
                    </div>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div className="flex flex-col gap-1.5">
                        <label htmlFor="agenda-agenda-correo-electronico" className="text-xs font-medium">Correo electrónico</label>
                        <input id="agenda-agenda-correo-electronico"
                            type="email"
                            placeholder="Para avisos gratis"
                            value={form.clientEmail}
                            onChange={(e) => setForm((p) => ({ ...p, clientEmail: e.target.value }))}
                            className="field-input"
                            autoComplete="off"
                        />
                    </div>
                    <div className="flex flex-col gap-1.5">
                        <label htmlFor="agenda-agenda-telefono-whatsapp" className="text-xs font-medium">Teléfono / WhatsApp</label>
                        <input id="agenda-agenda-telefono-whatsapp"
                            type="tel"
                            placeholder="Opcional"
                            value={form.clientPhone}
                            onChange={(e) => setForm((p) => ({ ...p, clientPhone: e.target.value }))}
                            className="field-input"
                            autoComplete="off"
                        />
                    </div>
                </div>
                <div className="flex flex-col gap-1.5">
                    <label htmlFor="agenda-agenda-precio-clp" className="text-xs font-medium">Precio (CLP)</label>
                    <ClpInput id="agenda-agenda-precio-clp"
                        placeholder="Opcional"
                        value={form.price}
                        onValueChange={(price) => setForm((p) => ({ ...p, price }))}
                        className="field-input"
                    />
                </div>
                {Number(form.price) > 0 && appointment.paymentStatus !== 'paid' && appointment.paymentStatus !== 'partial' && (() => {
                    const hasMp = Boolean(profile?.acceptsMp && profile?.mpConnected);
                    const hasTransfer = Boolean(profile?.acceptsTransfer && profile?.bankTransferData);
                    const hasLink = Boolean(profile?.acceptsPaymentLink && profile?.paymentLinkUrl);
                    return (
                        <div className="flex flex-col gap-1.5">
                            <label htmlFor="agenda-agenda-metodo-de-pago" className="text-xs font-medium">Método de pago</label>
                            <select id="agenda-agenda-metodo-de-pago"
                                value={form.bookingPaymentMethod}
                                onChange={(e) => setForm((p) => ({ ...p, bookingPaymentMethod: e.target.value as ManualPaymentMethod }))}
                                className="field-input"
                            >
                                {hasMp && <option value="mp">Mercado Pago</option>}
                                {hasTransfer && <option value="transfer">Transferencia bancaria</option>}
                                {hasLink && <option value="link">Link de pago</option>}
                                <option value="cash">Efectivo / en consulta</option>
                            </select>
                            {form.bookingPaymentMethod === 'mp' ? (
                                <p className="text-xs agenda-panel-muted">
                                    Quedará pendiente de pago y al reenviar el recordatorio incluirá el enlace de Mercado Pago.
                                </p>
                            ) : form.bookingPaymentMethod === 'transfer' ? (
                                <p className="text-xs agenda-panel-muted">
                                    Quedará pendiente de pago e incluirá tus datos de transferencia al reenviar el recordatorio.
                                </p>
                            ) : null}
                        </div>
                    );
                })()}
                <div className="flex flex-col gap-1.5">
                    <label htmlFor="agenda-agenda-notas-internas" className="text-xs font-medium">Notas internas</label>
                    <textarea id="agenda-agenda-notas-internas"
                        value={form.internalNotes}
                        onChange={(e) => setForm((p) => ({ ...p, internalNotes: e.target.value }))}
                        rows={3}
                        placeholder="Opcional"
                        className="field-input resize-none"
                    />
                </div>
                {error ? <p role="alert" className="text-sm text-(--color-error)">{error}</p> : null}
                <div className="flex gap-3 pt-2 border-t">
                    <button
                        onClick={() => void handleSave()}
                        disabled={saving}
                        className="flex-1 inline-flex items-center justify-center gap-2 disabled:opacity-60 agenda-panel-btn-accent h-10 rounded-button text-sm font-medium"
                    >
                        {saving && <IconLoader2 size={14} className="animate-spin" />}
                        {saving ? 'Guardando…' : 'Guardar cambios'}
                    </button>
                    <button
                        onClick={() => onClose()}
                        className="px-4 border transition-colors hover:bg-(--bg-subtle) agenda-panel-btn-outline inline-flex items-center justify-center h-10 rounded-button text-sm font-medium"
                    >
                        Cancelar
                    </button>
                </div>
            </div>
        </AgendaScrollModal>
    );
}
