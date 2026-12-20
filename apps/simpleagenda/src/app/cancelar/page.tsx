'use client';

import { useEffect, useState, Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import {
    cancelPublicAppointment,
    confirmPublicAppointment,
    fetchPublicRescheduleAvailability,
    notifyPublicTransferSent,
    reschedulePublicAppointment,
    type PublicRescheduleAvailability,
    type TimeSlot,
} from '@/lib/agenda-api';
import { IconCheck, IconLoader2, IconAlertCircle, IconCalendarEvent, IconCopy, IconCreditCard, IconDownload } from '@tabler/icons-react';

function toCalendarStamp(date: Date): string {
    return date.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z');
}

function buildGoogleCalendarUrl(input: {
    title: string;
    startsAt: string;
    endsAt?: string;
    durationMinutes?: number;
    location?: string | null;
    details?: string | null;
}): string {
    const start = new Date(input.startsAt);
    const end = input.endsAt
        ? new Date(input.endsAt)
        : new Date(start.getTime() + (input.durationMinutes ?? 50) * 60_000);
    const params = new URLSearchParams({
        action: 'TEMPLATE',
        text: input.title,
        dates: `${toCalendarStamp(start)}/${toCalendarStamp(end)}`,
    });
    if (input.location?.trim()) params.set('location', input.location.trim());
    if (input.details?.trim()) params.set('details', input.details.trim());
    return `https://calendar.google.com/calendar/render?${params.toString()}`;
}

function downloadIcsFile(input: {
    uid: string;
    title: string;
    startsAt: string;
    endsAt?: string;
    durationMinutes?: number;
    location?: string | null;
    description?: string | null;
}) {
    const start = new Date(input.startsAt);
    const end = input.endsAt
        ? new Date(input.endsAt)
        : new Date(start.getTime() + (input.durationMinutes ?? 50) * 60_000);
    const esc = (s: string) => s.replace(/\\/g, '\\\\').replace(/\n/g, '\\n').replace(/,/g, '\\,').replace(/;/g, '\\;');
    const lines = [
        'BEGIN:VCALENDAR',
        'VERSION:2.0',
        'PRODID:-//SimpleAgenda//ES',
        'BEGIN:VEVENT',
        `UID:${input.uid}@simpleagenda.app`,
        `DTSTAMP:${toCalendarStamp(new Date())}`,
        `DTSTART:${toCalendarStamp(start)}`,
        `DTEND:${toCalendarStamp(end)}`,
        `SUMMARY:${esc(input.title)}`,
        ...(input.location?.trim() ? [`LOCATION:${esc(input.location.trim())}`] : []),
        ...(input.description?.trim() ? [`DESCRIPTION:${esc(input.description.trim())}`] : []),
        'END:VEVENT',
        'END:VCALENDAR',
    ];
    const blob = new Blob([lines.join('\r\n')], { type: 'text/calendar;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'cita-simpleagenda.ics';
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
}

function CancelPage() {
    const params = useSearchParams();
    const appointmentId = params.get('appt') ?? '';
    const slug = params.get('slug') ?? '';

    const [state, setState] = useState<'idle' | 'loading' | 'rescheduling' | 'done' | 'error'>('idle');
    const [reason, setReason] = useState('');
    const [errorMsg, setErrorMsg] = useState('');

    const [appointmentPreview, setAppointmentPreview] = useState<PublicRescheduleAvailability | null>(null);
    const [copiedTransfer, setCopiedTransfer] = useState(false);
    const [confirming, setConfirming] = useState(false);
    const [confirmError, setConfirmError] = useState('');
    const [notifyingTransfer, setNotifyingTransfer] = useState(false);
    const [transferNotified, setTransferNotified] = useState(false);
    const [transferNotifyError, setTransferNotifyError] = useState('');

    useEffect(() => {
        if (!slug || !appointmentId) return;
        let active = true;
        void fetchPublicRescheduleAvailability(slug, appointmentId)
            .then((data) => {
                if (!active || !data.ok || !data.startsAt) return;
                setAppointmentPreview(data);
            })
            .catch(() => {});
        return () => { active = false; };
    }, [slug, appointmentId]);

    const handleCancel = async () => {
        if (!appointmentId) return;
        setState('loading');
        try {
            const res = await cancelPublicAppointment(appointmentId, reason);
            if (!res.ok) throw new Error(res.error ?? 'No se pudo cancelar la cita.');
            setState('done');
        } catch (error) {
            setErrorMsg(error instanceof Error ? error.message : 'No se pudo cancelar la cita.');
            setState('error');
        }
    };

    const [availability, setAvailability] = useState<PublicRescheduleAvailability | null>(null);
    const [date, setDate] = useState('');
    const [slot, setSlot] = useState<TimeSlot | null>(null);
    const [busy, setBusy] = useState(false);
    const [rescheduledAt, setRescheduledAt] = useState('');

    const loadAvailability = async (nextDate?: string) => {
        setDate(nextDate ?? '');
        setSlot(null);
        setErrorMsg('');
        setBusy(true);
        try {
            const result = await fetchPublicRescheduleAvailability(slug, appointmentId, nextDate);
            if (!result.ok) throw new Error(result.error ?? 'No se pudieron consultar los horarios.');
            setAvailability(result);
        } catch (error) {
            setAvailability((previous) => previous && { ...previous, slots: [] });
            const message = error instanceof Error ? error.message : 'No se pudieron consultar los horarios.';
            setErrorMsg(message);
            if (!nextDate) setState('error');
        } finally {
            setBusy(false);
        }
    };

    const handleReschedule = async () => {
        if (!appointmentId || !slug) return;
        setState('rescheduling');
        await loadAvailability();
    };

    const confirmNewSlot = async () => {
        if (!slot || !availability?.startsAt) return;
        setBusy(true);
        setErrorMsg('');
        try {
            const result = await reschedulePublicAppointment(slug, appointmentId, availability.startsAt, slot.startsAt);
            if (!result.ok || !result.startsAt) throw new Error(result.error ?? 'No se pudo confirmar el nuevo horario.');
            setRescheduledAt(result.startsAt);
        } catch (error) {
            setSlot(null);
            setErrorMsg(error instanceof Error ? error.message : 'No se pudo confirmar el nuevo horario.');
        } finally {
            setBusy(false);
        }
    };

    const formatSlot = (startsAt: string, timeOnly = false) => new Intl.DateTimeFormat('es-CL', {
        ...(timeOnly ? { timeStyle: 'short' } : { dateStyle: 'full', timeStyle: 'short' }),
        timeZone: availability?.timezone ?? 'America/Santiago',
    }).format(new Date(startsAt));

    if (!appointmentId) {
        return (
            <div className="min-h-screen flex items-center justify-center p-6">
                <div className="text-center max-w-sm">
                    <IconAlertCircle size={48} className="mx-auto mb-4 text-(--color-error)" aria-hidden="true" />
                    <h1 className="text-xl font-bold mb-2">Enlace inválido</h1>
                    <p className="text-sm text-[var(--fg-muted)]">El enlace de cancelación no es válido. Por favor contacta al profesional.</p>
                </div>
            </div>
        );
    }

    if (state === 'rescheduling') {
        return (
            <main className="min-h-screen bg-(--bg) flex items-center justify-center p-4 sm:p-6">
                <div className="w-full max-w-md rounded-2xl border border-(--border) bg-(--surface) p-6 sm:p-8">
                    {rescheduledAt ? (
                        <>
                            <IconCheck size={32} aria-hidden="true" className="mb-3 text-(--color-success)" />
                            <h1 className="mb-2 text-xl font-bold">Cita reprogramada</h1>
                            <p className="text-sm text-(--fg-muted)">{formatSlot(rescheduledAt)}</p>
                            <a href={`/${encodeURIComponent(slug)}`} className="mt-4 inline-block text-sm font-semibold underline">Volver al perfil</a>
                        </>
                    ) : (
                        <>
                            <h1 className="mb-2 text-xl font-bold">Elige otro horario</h1>
                            <p className="mb-5 text-sm text-(--fg-muted)">Tu cita conserva su horario hasta que confirmes el cambio.</p>
                            {availability?.startsAt && (
                                <p className="mb-5 rounded-xl bg-(--bg-subtle) p-3 text-sm">
                                    <strong className="block">Horario actual</strong>
                                    {formatSlot(availability.startsAt)}
                                </p>
                            )}
                            {errorMsg && <p role="alert" className="mb-4 rounded-xl bg-(--color-error-subtle) p-3 text-sm text-(--color-error)">{errorMsg}</p>}
                            <label htmlFor="next-date" className="mb-1 block text-sm font-medium">Nueva fecha</label>
                            <input id="next-date" type="date" min={availability?.minimumDate} max={availability?.maximumDate}
                                value={date} onChange={(event) => {
                                    if (event.target.value) void loadAvailability(event.target.value);
                                    else { setDate(''); setSlot(null); }
                                }} disabled={busy}
                                className="mb-4 w-full rounded-xl border border-(--border) bg-(--bg) p-3 text-sm" />
                            {busy && <p className="mb-4 text-sm text-(--fg-muted)" role="status">Consultando la agenda…</p>}
                            {!busy && date && !availability?.slots?.length && !errorMsg && (
                                <p className="mb-4 text-sm text-(--fg-muted)">No hay horarios disponibles para esta fecha.</p>
                            )}
                            {date && !!availability?.slots?.length && (
                                <div role="group" aria-label="Horas disponibles" className="mb-5 grid grid-cols-3 gap-2">
                                    {availability.slots.map((candidate) => {
                                        const active = candidate.startsAt === slot?.startsAt;
                                        return (
                                            <button key={candidate.startsAt} onClick={() => setSlot(candidate)} aria-pressed={active}
                                                className={`rounded-xl border p-2.5 text-sm font-semibold ${active ? 'border-(--accent) bg-(--accent) text-(--accent-contrast)' : 'border-(--border)'}`}
                                                disabled={busy}>{formatSlot(candidate.startsAt, true)}</button>
                                        );
                                    })}
                                </div>
                            )}
                            <button onClick={() => void confirmNewSlot()} disabled={busy || !slot}
                                className="w-full disabled:opacity-60 agenda-panel-btn-accent inline-flex items-center justify-center h-10 rounded-button text-sm font-medium">
                                Confirmar nuevo horario
                            </button>
                            <button disabled={busy} onClick={() => { setState('idle'); setErrorMsg(''); }}
                                className="mt-3 w-full rounded-xl p-3 text-sm text-(--fg-muted)">
                                Volver sin cambiar la cita
                            </button>
                        </>
                    )}
                </div>
            </main>
        );
    }

    if (state === 'done') {
        return (
            <div className="min-h-screen flex items-center justify-center p-6">
                <div className="text-center max-w-sm">
                    <div className="mx-auto mb-4 flex size-16 items-center justify-center rounded-card bg-(--color-success-subtle) text-(--color-success)">
                        <IconCheck size={32} aria-hidden="true" />
                    </div>
                    <h1 className="text-xl font-bold mb-2">Cita cancelada</h1>
                    <p className="text-sm text-[var(--fg-muted)]">Tu cita ha sido cancelada correctamente. Si tenías un correo de confirmación, ya no aplica.</p>
                    {slug && (
                        <a
                            href={`/${encodeURIComponent(slug)}`}
                            className="mt-6 inline-block px-4 py-2 rounded-xl text-sm font-medium"
                            style={{ background: 'var(--accent)', color: 'var(--accent-contrast)' }}
                        >
                            Reservar nueva cita
                        </a>
                    )}
                </div>
            </div>
        );
    }

    return (
        <div className="min-h-screen flex items-center justify-center p-4 sm:p-6" style={{ background: 'var(--bg)' }}>
            <div className="w-full max-w-md rounded-2xl border p-6 sm:p-8" style={{ borderColor: 'var(--border)', background: 'var(--surface)' }}>
                <div className="w-14 h-14 rounded-2xl flex items-center justify-center mb-5 mx-auto" style={{ background: 'var(--bg-subtle)' }}>
                    <IconCalendarEvent size={28} style={{ color: 'var(--fg)' }} aria-hidden="true" />
                </div>
                <h1 className="text-xl font-bold text-center mb-1" style={{ color: 'var(--fg)' }}>Tu cita</h1>
                <p className="text-sm text-center mb-5" style={{ color: 'var(--fg-muted)' }}>
                    Puedes cambiarla a otra fecha o cancelarla.
                </p>

                {appointmentPreview?.startsAt ? (() => {
                    const tz = appointmentPreview.timezone ?? 'America/Santiago';
                    const title = appointmentPreview.professionalName
                        ? `Cita con ${appointmentPreview.professionalName}`
                        : 'Cita en SimpleAgenda';
                    const calLocation = appointmentPreview.modality === 'online'
                        ? (appointmentPreview.meetingUrl || 'Online')
                        : (appointmentPreview.location || 'Presencial');
                    const gcalHref = buildGoogleCalendarUrl({
                        title,
                        startsAt: appointmentPreview.startsAt,
                        endsAt: appointmentPreview.endsAt,
                        durationMinutes: appointmentPreview.durationMinutes,
                        location: calLocation,
                    });
                    const pendingAmount = Number(appointmentPreview.depositAmount ?? 0) > 0
                        ? Number(appointmentPreview.depositAmount)
                        : Number(appointmentPreview.price ?? 0);
                    const amountLabel = pendingAmount > 0
                        ? new Intl.NumberFormat('es-CL', {
                            style: 'currency',
                            currency: appointmentPreview.currency || 'CLP',
                            maximumFractionDigits: 0,
                        }).format(pendingAmount)
                        : null;
                    const bt = appointmentPreview.bankTransferData;
                    const payUrl = appointmentPreview.mpCheckoutUrl || appointmentPreview.paymentLinkUrl || null;

                    const copyTransfer = async () => {
                        if (!bt) return;
                        const text = [
                            bt.holderName,
                            bt.holderRut,
                            bt.bank,
                            bt.accountType,
                            bt.accountNumber,
                            bt.holderEmail,
                            amountLabel ? `Monto: ${amountLabel}` : null,
                        ].filter(Boolean).join('\n');
                        try {
                            await navigator.clipboard.writeText(text);
                            setCopiedTransfer(true);
                            setTimeout(() => setCopiedTransfer(false), 2500);
                        } catch {
                            /* noop */
                        }
                    };

                    const handleConfirmAttendance = async () => {
                        if (!slug || !appointmentId) return;
                        setConfirming(true);
                        setConfirmError('');
                        try {
                            const res = await confirmPublicAppointment(slug, appointmentId);
                            if (!res.ok) throw new Error(res.error ?? 'No pudimos confirmar tu asistencia.');
                            setAppointmentPreview((prev) => prev
                                ? { ...prev, clientConfirmedAt: res.clientConfirmedAt ?? new Date().toISOString(), clientConfirmedVia: 'web' }
                                : prev);
                        } catch (err) {
                            setConfirmError(err instanceof Error ? err.message : 'No pudimos confirmar tu asistencia.');
                        } finally {
                            setConfirming(false);
                        }
                    };

                    const handleNotifyTransfer = async () => {
                        if (!slug || !appointmentId) return;
                        setNotifyingTransfer(true);
                        setTransferNotifyError('');
                        try {
                            const res = await notifyPublicTransferSent(slug, appointmentId);
                            if (!res.ok) throw new Error(res.error ?? 'No pudimos enviar el aviso.');
                            setTransferNotified(true);
                        } catch (err) {
                            setTransferNotifyError(err instanceof Error ? err.message : 'No pudimos enviar el aviso.');
                        } finally {
                            setNotifyingTransfer(false);
                        }
                    };

                    const canConfirmAttendance = !appointmentPreview.clientConfirmedAt
                        && (!appointmentPreview.status || appointmentPreview.status === 'pending' || appointmentPreview.status === 'confirmed')
                        && Boolean(slug);

                    return (
                        <div className="mb-5 flex flex-col gap-3">
                            <div className="rounded-xl border p-3.5 text-center text-sm" style={{ borderColor: 'var(--border)', background: 'var(--bg)' }}>
                                {appointmentPreview.professionalName ? (
                                    <p className="mb-1 text-xs font-medium" style={{ color: 'var(--fg-muted)' }}>
                                        {appointmentPreview.professionalName}
                                    </p>
                                ) : null}
                                <p className="text-sm font-semibold capitalize" style={{ color: 'var(--fg)' }}>
                                    {new Date(appointmentPreview.startsAt).toLocaleDateString('es-CL', { weekday: 'long', day: 'numeric', month: 'long', timeZone: tz })}
                                    {' · '}
                                    {new Date(appointmentPreview.startsAt).toLocaleTimeString('es-CL', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: tz })}
                                </p>
                                {appointmentPreview.clientConfirmedAt ? (
                                    <div className="mt-2.5 inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold" style={{ background: 'var(--color-success-subtle)', color: 'var(--color-success)' }}>
                                        <IconCheck size={13} aria-hidden="true" />
                                        Asistencia confirmada
                                    </div>
                                ) : canConfirmAttendance ? (
                                    <div className="mt-3">
                                        <button
                                            type="button"
                                            disabled={confirming}
                                            onClick={() => void handleConfirmAttendance()}
                                            className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold transition-opacity hover:opacity-90 disabled:opacity-60"
                                            style={{ background: 'var(--accent)', color: 'var(--accent-contrast)' }}
                                        >
                                            {confirming ? <IconLoader2 size={13} className="animate-spin" /> : <IconCheck size={13} aria-hidden="true" />}
                                            {confirming ? 'Confirmando...' : 'Confirmar asistencia'}
                                        </button>
                                        {confirmError ? (
                                            <p className="mt-1.5 text-xs text-(--color-error)" role="alert">{confirmError}</p>
                                        ) : null}
                                    </div>
                                ) : null}
                                <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
                                    <a
                                        href={gcalHref}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className="inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors hover:bg-(--bg-subtle)"
                                        style={{ borderColor: 'var(--border)', color: 'var(--fg)' }}
                                    >
                                        <IconCalendarEvent size={13} aria-hidden="true" />
                                        Google Calendar
                                    </a>
                                    <button
                                        type="button"
                                        onClick={() => downloadIcsFile({
                                            uid: appointmentId,
                                            title,
                                            startsAt: appointmentPreview.startsAt!,
                                            endsAt: appointmentPreview.endsAt,
                                            durationMinutes: appointmentPreview.durationMinutes,
                                            location: calLocation,
                                        })}
                                        className="inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors hover:bg-(--bg-subtle)"
                                        style={{ borderColor: 'var(--border)', color: 'var(--fg)' }}
                                    >
                                        <IconDownload size={13} aria-hidden="true" />
                                        Descargar .ics
                                    </button>
                                    {appointmentPreview.modality === 'presential' && appointmentPreview.location?.trim() && (
                                        <a
                                            href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(appointmentPreview.location.trim())}`}
                                            target="_blank"
                                            rel="noopener noreferrer"
                                            className="inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors hover:bg-(--bg-subtle)"
                                            style={{ borderColor: 'var(--border)', color: 'var(--fg)' }}
                                        >
                                            Cómo llegar
                                        </a>
                                    )}
                                </div>
                            </div>

                            {appointmentPreview.paymentStatus === 'pending' && bt && (
                                <div className="rounded-xl border p-3.5 text-xs" style={{ borderColor: 'var(--border)', background: 'var(--bg)' }}>
                                    <div className="mb-2 flex items-center justify-between gap-2">
                                        <span className="font-semibold" style={{ color: 'var(--fg)' }}>
                                            Pago pendiente por transferencia
                                        </span>
                                        {amountLabel ? (
                                            <span className="font-bold" style={{ color: 'var(--fg)' }}>{amountLabel}</span>
                                        ) : null}
                                    </div>
                                    <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-xs" style={{ color: 'var(--fg-muted)' }}>
                                        <dt>Banco:</dt><dd className="font-medium" style={{ color: 'var(--fg)' }}>{bt.bank}</dd>
                                        <dt>Tipo:</dt><dd className="font-medium" style={{ color: 'var(--fg)' }}>{bt.accountType}</dd>
                                        <dt>N° cuenta:</dt><dd className="font-mono font-medium" style={{ color: 'var(--fg)' }}>{bt.accountNumber}</dd>
                                        <dt>Titular:</dt><dd className="font-medium" style={{ color: 'var(--fg)' }}>{bt.holderName}</dd>
                                        <dt>RUT:</dt><dd className="font-mono font-medium" style={{ color: 'var(--fg)' }}>{bt.holderRut}</dd>
                                        {bt.alias ? (<><dt>Alias:</dt><dd className="font-medium" style={{ color: 'var(--fg)' }}>{bt.alias}</dd></>) : null}
                                    </dl>
                                    <button
                                        type="button"
                                        onClick={() => void copyTransfer()}
                                        className="mt-3 inline-flex w-full items-center justify-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-semibold transition-colors hover:bg-(--bg-subtle)"
                                        style={{ borderColor: 'var(--border)', color: 'var(--fg)' }}
                                    >
                                        {copiedTransfer ? <IconCheck size={14} /> : <IconCopy size={14} />}
                                        {copiedTransfer ? '¡Datos copiados!' : 'Copiar datos de transferencia'}
                                    </button>
                                    {transferNotified ? (
                                        <p className="mt-2.5 flex items-center gap-1.5 rounded-lg px-2.5 py-2 text-xs font-medium" style={{ background: 'var(--color-success-subtle)', color: 'var(--color-success)' }} role="status">
                                            <IconCheck size={13} className="shrink-0" aria-hidden="true" />
                                            ¡Listo! Avisamos al profesional para que verifique tu transferencia.
                                        </p>
                                    ) : (
                                        <button
                                            type="button"
                                            disabled={notifyingTransfer}
                                            onClick={() => void handleNotifyTransfer()}
                                            className="mt-2 inline-flex w-full items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold transition-opacity hover:opacity-90 disabled:opacity-60"
                                            style={{ background: 'var(--accent)', color: 'var(--accent-contrast)' }}
                                        >
                                            {notifyingTransfer ? <IconLoader2 size={13} className="animate-spin" /> : <IconCheck size={13} aria-hidden="true" />}
                                            {notifyingTransfer ? 'Avisando...' : 'Ya transferí — avisar al profesional'}
                                        </button>
                                    )}
                                    {transferNotifyError ? (
                                        <p className="mt-1.5 text-xs text-(--color-error)" role="alert">{transferNotifyError}</p>
                                    ) : null}
                                </div>
                            )}

                            {appointmentPreview.paymentStatus === 'pending' && !bt && payUrl && (
                                <a
                                    href={payUrl}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="inline-flex w-full items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold transition-opacity hover:opacity-90"
                                    style={{ background: 'var(--accent)', color: 'var(--accent-contrast)' }}
                                >
                                    <IconCreditCard size={16} aria-hidden="true" />
                                    {amountLabel ? `Pagar ahora (${amountLabel})` : 'Pagar ahora'}
                                </a>
                            )}
                        </div>
                    );
                })() : null}

                {state === 'error' && (
                    <div role="alert" className="mb-4 rounded-button border border-(--color-error-border) bg-(--color-error-subtle) p-3 text-sm text-(--color-error)">
                        {errorMsg}
                    </div>
                )}

                <div className="mb-4">
                    <label htmlFor="cancel-reason" className="block text-sm font-medium mb-1" style={{ color: 'var(--fg)' }}>
                        Motivo <span style={{ color: 'var(--fg-muted)' }}>(opcional)</span>
                    </label>
                    <textarea
                        id="cancel-reason"
                        rows={3}
                        className="w-full rounded-xl border px-3 py-2 text-sm resize-none"
                        style={{ borderColor: 'var(--border)', background: 'var(--bg)', color: 'var(--fg)' }}
                        placeholder="Ej: Cambio de horario, enfermedad, etc."
                        value={reason}
                        onChange={(e) => setReason(e.target.value)}
                        disabled={state === 'loading'}
                    />
                </div>

                <div className="flex flex-col gap-2">
                    {slug ? (
                        <button
                            onClick={() => void handleReschedule()}
                            disabled={state === 'loading'}
                            className="w-full py-3 rounded-xl font-semibold text-sm flex items-center justify-center gap-2 transition-opacity hover:opacity-90 disabled:opacity-60"
                            style={{ background: 'var(--accent)', color: 'var(--accent-contrast)' }}
                        >
                            <IconCalendarEvent size={16} aria-hidden="true" />
                            Cambiar a otra fecha
                        </button>
                    ) : (
                        <p className="text-center text-xs py-1" style={{ color: 'var(--fg-muted)' }}>
                            Para reprogramar, abre este enlace desde tu correo de confirmación.
                        </p>
                    )}
                    <button
                        onClick={() => void handleCancel()}
                        disabled={state === 'loading'}
                        className="w-full py-3 rounded-xl font-medium text-sm flex items-center justify-center gap-2 transition-opacity hover:opacity-90 disabled:opacity-60 border"
                        style={{ borderColor: 'var(--color-error-border)', background: 'transparent', color: 'var(--color-error)' }}
                    >
                        {state === 'loading' && <IconLoader2 size={16} className="animate-spin" />}
                        {state === 'loading' ? 'Cancelando...' : 'Cancelar definitivamente'}
                    </button>
                </div>

                {slug && (
                    <a
                        href={`/${encodeURIComponent(slug)}`}
                        className="mt-4 block text-center text-sm transition-opacity hover:opacity-70"
                        style={{ color: 'var(--fg-muted)' }}
                    >
                        Volver sin hacer cambios
                    </a>
                )}
            </div>
        </div>
    );
}

export default function CancelPageWrapper() {
    return (
        <Suspense fallback={
            <div className="min-h-screen flex items-center justify-center">
                <IconLoader2 size={32} className="animate-spin text-[var(--fg-faint)]" />
            </div>
        }>
            <CancelPage />
        </Suspense>
    );
}
