'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
    IconAlertTriangle,
    IconArrowBackUp,
    IconBrandWhatsapp,
    IconCheck,
    IconCircleCheck,
    IconLoader2,
    IconLock,
    IconMail,
} from '@tabler/icons-react';
import { PanelSectionTabs } from '@simple/ui/panel';
import { AgendaScrollModal } from '@/components/panel/agenda-scroll-modal';
import { paymentsTabs } from '@/components/panel/panel-section-tabs';
import { useAgendaVocab } from '@/components/panel/agenda-vocab-context';
import {
    fetchAgendaProfile,
    fetchAgendaReceivables,
    hasAgendaFullAccess,
    markAppointmentPaid,
    patchAgendaPayment,
    resendAppointmentReminderEmail,
    waiveAppointmentPayment,
    type AgendaPaymentMethod,
    type AgendaReceivable,
} from '@/lib/agenda-api';
import { fmtCLP, fmtDateMedium } from '@/lib/format';
import {
    buildPaymentReminderWaMessage,
    buildWhatsAppClickUrl,
    resolveClientWhatsAppPhone,
} from '@/lib/whatsapp-click';

const SECTION_ORDER: Array<AgendaReceivable['kind']> = ['confirm', 'balance', 'manual', 'online'];

const SECTION_COPY: Record<AgendaReceivable['kind'], { title: string; hint: string }> = {
    confirm: {
        title: 'Por confirmar',
        hint: 'Pagos anticipados o abonos que dijeron haber hecho (transferencia, link) o que quedaron por coordinar. Revisa tu cuenta y confírmalos.',
    },
    balance: {
        title: 'Citas ya atendidas',
        hint: 'Atenciones con precio que todavía no registras como pagadas (o a las que les falta el saldo después del abono).',
    },
    manual: {
        title: 'Cobros registrados',
        hint: 'Cobros que anotaste a mano y siguen pendientes.',
    },
    online: {
        title: 'Esperando Mercado Pago',
        hint: 'Se confirman solos cuando Mercado Pago aprueba el pago. Si no se paga en 30 minutos, la hora se libera.',
    },
};

const METHOD_OPTIONS: Array<{ value: AgendaPaymentMethod; label: string }> = [
    { value: 'transfer', label: 'Transferencia' },
    { value: 'cash', label: 'Efectivo' },
    { value: 'card', label: 'Tarjeta' },
    { value: 'link', label: 'Link de pago' },
];

const BOOKING_METHOD_LABELS: Record<string, string> = {
    transfer: 'Dijo que transfiere',
    link: 'Eligió tu link de pago',
    manual: 'Pago a coordinar',
    mp: 'Mercado Pago',
};

function itemKey(item: AgendaReceivable): string {
    return item.paymentId ?? item.appointmentId ?? `${item.kind}-${item.createdAt}`;
}

export default function PorCobrarPage() {
    const vocab = useAgendaVocab();
    const [items, setItems] = useState<AgendaReceivable[]>([]);
    const [windowDays, setWindowDays] = useState(60);
    const [isPro, setIsPro] = useState(false);
    const [loading, setLoading] = useState(true);
    const [loadError, setLoadError] = useState('');
    const [actionError, setActionError] = useState('');
    const [busyKey, setBusyKey] = useState<string | null>(null);
    const [paying, setPaying] = useState<AgendaReceivable | null>(null);
    const [payMethod, setPayMethod] = useState<AgendaPaymentMethod>('transfer');
    const [payAmount, setPayAmount] = useState('');
    const [waived, setWaived] = useState<AgendaReceivable | null>(null);
    const [sendingEmailKey, setSendingEmailKey] = useState<string | null>(null);
    const [emailSentNotice, setEmailSentNotice] = useState<string | null>(null);

    const load = useCallback(async () => {
        setLoading(true);
        setLoadError('');
        try {
            const [profile, receivables] = await Promise.all([fetchAgendaProfile(), fetchAgendaReceivables()]);
            setIsPro(profile ? hasAgendaFullAccess(profile) : false);
            setItems(receivables.items);
            setWindowDays(receivables.windowDays);
        } catch (err) {
            setLoadError(err instanceof Error ? err.message : 'Revisa tu conexión e inténtalo de nuevo.');
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => { void load(); }, [load]);

    const grouped = useMemo(() => {
        const map = new Map<AgendaReceivable['kind'], AgendaReceivable[]>();
        for (const item of items) map.set(item.kind, [...(map.get(item.kind) ?? []), item]);
        return SECTION_ORDER.filter((kind) => map.has(kind)).map((kind) => ({ kind, items: map.get(kind)! }));
    }, [items]);

    const actionable = useMemo(() => items.filter((item) => item.kind !== 'online'), [items]);
    const totalDue = useMemo(() => actionable.reduce((sum, item) => sum + item.amountDue, 0), [actionable]);

    const openPay = (item: AgendaReceivable) => {
        setActionError('');
        setPaying(item);
        setPayAmount(String(Math.round(item.amountDue)));
        const fromBooking = item.bookingPaymentMethod;
        setPayMethod(fromBooking === 'link' ? 'link' : fromBooking === 'cash' ? 'cash' : 'transfer');
    };

    const confirmPay = async () => {
        if (!paying) return;
        const amount = Number(payAmount);
        if (!Number.isFinite(amount) || amount <= 0) {
            setActionError('Ingresa un monto válido.');
            return;
        }
        const key = itemKey(paying);
        setBusyKey(key);
        setActionError('');
        try {
            if (paying.paymentId) {
                const result = await patchAgendaPayment(paying.paymentId, { status: 'paid', method: payMethod, amount: String(amount) });
                if (!result.ok) throw new Error(result.error ?? 'No se pudo registrar el pago.');
            } else if (paying.appointmentId) {
                const result = await markAppointmentPaid(paying.appointmentId, {
                    method: payMethod,
                    amount,
                    // Una cita por confirmar con abono: se registra el abono, no el total.
                    scope: paying.kind === 'confirm' && paying.depositAmount ? 'deposit' : 'balance',
                });
                if (!result.ok) throw new Error(result.error ?? 'No se pudo registrar el pago.');
            }
            setPaying(null);
            await load();
        } catch (err) {
            setActionError(err instanceof Error ? err.message : 'No se pudo registrar el pago.');
        } finally {
            setBusyKey(null);
        }
    };

    const waive = async (item: AgendaReceivable) => {
        if (!item.appointmentId) return;
        const key = itemKey(item);
        setBusyKey(key);
        setActionError('');
        const result = await waiveAppointmentPayment(item.appointmentId);
        setBusyKey(null);
        if (!result.ok) {
            setActionError(result.error ?? 'No se pudo cambiar el cobro.');
            return;
        }
        setItems((prev) => prev.filter((entry) => itemKey(entry) !== key));
        setWaived(item);
    };

    const undoWaive = async () => {
        if (!waived?.appointmentId) return;
        const result = await waiveAppointmentPayment(waived.appointmentId, true);
        setWaived(null);
        if (!result.ok) {
            setActionError(result.error ?? 'No se pudo deshacer.');
            return;
        }
        await load();
    };

    const sendEmailReminder = async (item: AgendaReceivable) => {
        if (!item.appointmentId || !item.clientEmail) return;
        const key = itemKey(item);
        setSendingEmailKey(key);
        setActionError('');
        setEmailSentNotice(null);
        try {
            const res = await resendAppointmentReminderEmail(item.appointmentId, item.clientEmail);
            if (!res.ok) {
                setActionError(res.error ?? 'No se pudo enviar el cobro por correo.');
                return;
            }
            setEmailSentNotice(`Cobro enviado por correo a ${res.email ?? item.clientEmail}.`);
        } catch (err) {
            setActionError(err instanceof Error ? err.message : 'No se pudo enviar el cobro por correo.');
        } finally {
            setSendingEmailKey(null);
        }
    };

    const reminderHref = (item: AgendaReceivable) => {
        const phone = resolveClientWhatsAppPhone(item.clientPhone, null);
        if (!phone) return null;
        const firstName = (item.clientName ?? '').split(' ')[0] || '';
        return buildWhatsAppClickUrl(phone, buildPaymentReminderWaMessage({
            clientFirstName: firstName,
            amountLabel: fmtCLP(item.amountDue),
        }));
    };

    return (
        <div className="container-app panel-page py-4 lg:py-8">
            <div className="flex items-start justify-between gap-3 mb-5 lg:mb-6 flex-wrap">
                <div className="min-w-0">
                    <h1 className="text-2xl font-bold agenda-pagos-title">Cobros</h1>
                    <p className="text-sm mt-0.5 agenda-pagos-muted">Lo que te deben, lo que te pagaron y cómo te pagan.</p>
                </div>
            </div>
            <div className="mb-5">
                <PanelSectionTabs items={paymentsTabs} activeKey="por-cobrar" ariaLabel="Secciones de cobros" />
            </div>

            {loadError && (
                <div role="alert" className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-800 dark:text-red-100">
                    <span>{loadError}</span>
                    <button type="button" className="font-semibold underline" onClick={() => void load()}>Reintentar</button>
                </div>
            )}
            {actionError && !paying && (
                <p role="alert" className="mb-4 text-sm" style={{ color: 'var(--color-error)' }}>{actionError}</p>
            )}
            {emailSentNotice && (
                <div role="status" className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border px-4 py-3 text-sm" style={{ borderColor: 'var(--border)', background: 'var(--surface)', color: 'var(--fg)' }}>
                    <span className="inline-flex items-center gap-2">
                        <IconCheck size={15} style={{ color: 'var(--accent-ink)' }} />
                        {emailSentNotice}
                    </span>
                    <button type="button" onClick={() => setEmailSentNotice(null)} className="text-xs font-medium underline" style={{ color: 'var(--fg-muted)' }}>
                        Cerrar
                    </button>
                </div>
            )}
            {waived && (
                <div role="status" className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border px-4 py-3 text-sm" style={{ borderColor: 'var(--border)', background: 'var(--surface)', color: 'var(--fg)' }}>
                    <span>No se cobrará la cita de {waived.clientName ?? vocab.client}.</span>
                    <button type="button" onClick={() => void undoWaive()} className="inline-flex items-center gap-1 font-semibold" style={{ color: 'var(--accent-ink)' }}>
                        <IconArrowBackUp size={14} /> Deshacer
                    </button>
                </div>
            )}

            {loading ? (
                <div className="flex items-center gap-2 py-10 text-sm agenda-pagos-muted"><IconLoader2 size={16} className="animate-spin" /> Cargando…</div>
            ) : items.length === 0 ? (
                <div className="rounded-2xl border flex flex-col items-center justify-center py-20 text-center px-6" style={{ borderColor: 'var(--border)', background: 'var(--surface)' }}>
                    <div className="w-14 h-14 rounded-2xl flex items-center justify-center mb-4" style={{ background: 'var(--accent-soft)', color: 'var(--accent-ink)' }}>
                        <IconCircleCheck size={26} />
                    </div>
                    <h2 className="text-lg font-semibold mb-2" style={{ color: 'var(--fg)' }}>No tienes cobros pendientes</h2>
                    <p className="text-sm max-w-sm" style={{ color: 'var(--fg-muted)' }}>
                        Aquí aparecen las transferencias por confirmar y las citas atendidas de los últimos {windowDays} días que aún no registras como pagadas.
                    </p>
                    <Link href="/panel/cobros/pagados" className="mt-4 text-sm font-semibold" style={{ color: 'var(--accent-ink)' }}>Ver lo que te pagaron</Link>
                </div>
            ) : (
                <>
                    <div className="grid grid-cols-2 gap-3 mb-6 max-w-xl">
                        <div className="p-4 rounded-2xl border agenda-pagos-surface">
                            <p className="text-xl sm:text-2xl font-bold tracking-tight agenda-pagos-stat-warning">{fmtCLP(totalDue)}</p>
                            <p className="text-xs mt-0.5 agenda-pagos-muted">Por cobrar</p>
                        </div>
                        <div className="p-4 rounded-2xl border agenda-pagos-surface">
                            <p className="text-xl sm:text-2xl font-bold tracking-tight agenda-pagos-stat-fg">{actionable.length}</p>
                            <p className="text-xs mt-0.5 agenda-pagos-muted">{actionable.length === 1 ? 'Cobro pendiente' : 'Cobros pendientes'}</p>
                        </div>
                    </div>

                    <div className="flex flex-col gap-6">
                        {grouped.map(({ kind, items: sectionItems }) => (
                            <section key={kind} aria-labelledby={`cobros-${kind}`}>
                                <div className="mb-2">
                                    <h2 id={`cobros-${kind}`} className="text-sm font-semibold" style={{ color: 'var(--fg)' }}>
                                        {SECTION_COPY[kind].title} <span className="agenda-pagos-muted font-normal">· {sectionItems.length}</span>
                                    </h2>
                                    <p className="text-xs mt-0.5 agenda-pagos-muted">{SECTION_COPY[kind].hint}</p>
                                </div>
                                <div className="rounded-2xl border overflow-hidden" style={{ borderColor: 'var(--border)' }}>
                                    {sectionItems.map((item, index) => {
                                        const key = itemKey(item);
                                        const busy = busyKey === key;
                                        const sendingEmail = sendingEmailKey === key;
                                        const reminder = isPro && kind !== 'online' ? reminderHref(item) : null;
                                        const canSendEmail = kind !== 'online' && Boolean(item.appointmentId && item.clientEmail);
                                        const isDepositDue = kind === 'confirm' && item.depositAmount !== null;
                                        const overdue = kind === 'balance' && item.startsAt
                                            && Date.now() - new Date(item.startsAt).getTime() > 7 * 86_400_000;
                                        return (
                                            <div
                                                key={key}
                                                className="flex flex-wrap items-center gap-3 p-4"
                                                style={{ borderBottom: index < sectionItems.length - 1 ? '1px solid var(--border)' : 'none', background: 'var(--surface)' }}
                                            >
                                                <div className="flex-1 min-w-[12rem]">
                                                    <div className="flex items-center gap-2 flex-wrap">
                                                        <p className="text-sm font-semibold" style={{ color: 'var(--fg)' }}>{fmtCLP(item.amountDue)}</p>
                                                        {isDepositDue ? (
                                                            <span className="px-2 py-0.5 rounded-full text-[11px] font-medium" style={{ background: 'var(--accent-soft)', color: 'var(--accent-ink)' }}>Abono</span>
                                                        ) : null}
                                                        {kind === 'balance' && item.paidSoFar > 0 ? (
                                                            <span className="text-xs agenda-pagos-muted">Saldo · ya pagó {fmtCLP(item.paidSoFar)}</span>
                                                        ) : null}
                                                        {kind === 'confirm' && item.bookingPaymentMethod ? (
                                                            <span className="text-xs agenda-pagos-muted">{BOOKING_METHOD_LABELS[item.bookingPaymentMethod] ?? item.bookingPaymentMethod}</span>
                                                        ) : null}
                                                        {item.transferNotifiedAt ? (
                                                            <span
                                                                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold"
                                                                style={{ background: 'var(--accent-soft)', color: 'var(--accent-ink)' }}
                                                                title={`Avisó el ${fmtDateMedium(item.transferNotifiedAt)}`}
                                                            >
                                                                <IconCheck size={11} /> Avisó que transfirió
                                                            </span>
                                                        ) : null}
                                                        {overdue ? (
                                                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold" style={{ background: 'var(--color-error-subtle)', color: 'var(--color-error)' }}>
                                                                <IconAlertTriangle size={10} /> Hace más de 7 días
                                                            </span>
                                                        ) : null}
                                                    </div>
                                                    <p className="text-xs mt-0.5 agenda-pagos-muted">
                                                        {item.clientId ? (
                                                            <Link href={`/panel/clientes/${encodeURIComponent(item.clientId)}`} className="hover:underline">{item.clientName ?? vocab.Client}</Link>
                                                        ) : (item.clientName ?? '—')}
                                                        {item.serviceName ? ` · ${item.serviceName}` : ''}
                                                        {item.startsAt ? ` · ${fmtDateMedium(item.startsAt)}` : ` · Anotado ${fmtDateMedium(item.createdAt)}`}
                                                    </p>
                                                </div>
                                                {kind !== 'online' ? (
                                                    <div className="flex items-center gap-1.5 shrink-0">
                                                        {canSendEmail ? (
                                                            <button
                                                                type="button"
                                                                onClick={() => void sendEmailReminder(item)}
                                                                disabled={sendingEmail}
                                                                aria-label="Enviar cobro por correo"
                                                                title={`Enviar cobro por correo a ${item.clientEmail}`}
                                                                className="inline-flex items-center justify-center gap-1 w-9 h-9 sm:w-auto sm:h-auto sm:px-2.5 sm:py-1.5 rounded-lg text-xs font-medium border transition-colors hover:bg-(--bg-subtle) disabled:opacity-60"
                                                                style={{ borderColor: 'var(--border)', color: 'var(--fg-secondary)' }}
                                                            >
                                                                {sendingEmail ? <IconLoader2 size={14} className="animate-spin" /> : <IconMail size={14} />}
                                                                <span className="hidden sm:inline">Correo</span>
                                                            </button>
                                                        ) : null}
                                                        {reminder ? (
                                                            <a
                                                                href={reminder}
                                                                target="_blank"
                                                                rel="noopener noreferrer"
                                                                aria-label="Recordar por WhatsApp"
                                                                title="Recordar por WhatsApp"
                                                                className="inline-flex items-center justify-center gap-1 w-9 h-9 sm:w-auto sm:h-auto sm:px-2.5 sm:py-1.5 rounded-lg text-xs font-medium border transition-colors hover:bg-(--bg-subtle)"
                                                                style={{ borderColor: 'var(--border)', color: 'var(--brand-whatsapp)' }}
                                                            >
                                                                <IconBrandWhatsapp size={15} />
                                                                <span className="hidden sm:inline">Recordar</span>
                                                            </a>
                                                        ) : null}
                                                        {item.appointmentId && kind !== 'manual' ? (
                                                            <button
                                                                type="button"
                                                                onClick={() => void waive(item)}
                                                                disabled={busy}
                                                                className="px-2.5 border transition-colors hover:bg-(--bg-subtle) disabled:opacity-60 agenda-panel-btn-outline inline-flex items-center justify-center h-9 rounded-button text-sm font-medium"
                                                                style={{ borderColor: 'var(--border)', color: 'var(--fg-secondary)' }}
                                                            >
                                                                No cobrar
                                                            </button>
                                                        ) : null}
                                                        <button
                                                            type="button"
                                                            onClick={() => openPay(item)}
                                                            disabled={busy}
                                                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-button text-xs font-semibold transition-opacity hover:opacity-90 disabled:opacity-60"
                                                            style={{ background: 'var(--accent)', color: 'var(--accent-contrast)' }}
                                                        >
                                                            {busy ? <IconLoader2 size={13} className="animate-spin" /> : <IconCheck size={13} />}
                                                            {kind === 'confirm' ? 'Confirmar pago' : 'Pagado'}
                                                        </button>
                                                    </div>
                                                ) : null}
                                            </div>
                                        );
                                    })}
                                </div>
                            </section>
                        ))}
                    </div>

                    {!isPro && (
                        <div className="mt-6 flex items-start gap-3 rounded-2xl border p-4 text-sm agenda-pagos-surface">
                            <IconLock size={16} className="mt-0.5 shrink-0" style={{ color: 'var(--accent-ink)' }} />
                            <p className="agenda-pagos-muted">
                                Con Pro puedes recordar cobros por WhatsApp con un clic, ver reportes y exportar. <Link href="/panel/configuracion/plan" className="font-semibold" style={{ color: 'var(--accent-ink)' }}>Ver planes</Link>
                            </p>
                        </div>
                    )}
                </>
            )}

            {paying && (
                <AgendaScrollModal
                    title={paying.kind === 'confirm' ? 'Confirmar pago' : 'Registrar pago'}
                    titleId="por-cobrar-pay-title"
                    size="md"
                    onClose={() => setPaying(null)}
                    footer={(
                        <div className="flex gap-3">
                            <button
                                type="button"
                                onClick={() => void confirmPay()}
                                disabled={busyKey !== null}
                                className="flex-1 inline-flex items-center justify-center gap-2 py-2.5 rounded-xl text-sm font-semibold transition-opacity hover:opacity-90 disabled:opacity-60"
                                style={{ background: 'var(--accent)', color: 'var(--accent-contrast)' }}
                            >
                                {busyKey !== null && <IconLoader2 size={14} className="animate-spin" />}
                                Marcar como pagado
                            </button>
                            <button
                                type="button"
                                onClick={() => setPaying(null)}
                                className="px-4 border transition-colors hover:bg-(--bg-subtle) agenda-panel-btn-outline inline-flex items-center justify-center h-10 rounded-button text-sm font-medium"
                                style={{ borderColor: 'var(--border)', color: 'var(--fg-secondary)' }}
                            >
                                Cancelar
                            </button>
                        </div>
                    )}
                >
                    <div className="flex flex-col gap-4">
                        <p className="text-sm" style={{ color: 'var(--fg-secondary)' }}>
                            {paying.clientName ?? vocab.Client}
                            {paying.serviceName ? ` · ${paying.serviceName}` : ''}
                            {paying.startsAt ? ` · ${fmtDateMedium(paying.startsAt)}` : ''}
                        </p>
                        {paying.kind === 'confirm' && paying.depositAmount !== null ? (
                            <p className="text-xs rounded-xl border px-3 py-2" style={{ borderColor: 'var(--border)', color: 'var(--fg-muted)' }}>
                                Es el abono para reservar. El resto ({fmtCLP(paying.price - paying.depositAmount)}) se cobra en la cita y aparecerá aquí después.
                            </p>
                        ) : null}
                        <label className="flex flex-col gap-1.5">
                            <span className="text-xs font-medium" style={{ color: 'var(--fg-muted)' }}>Monto recibido</span>
                            <input
                                type="number"
                                inputMode="numeric"
                                min={1}
                                value={payAmount}
                                onChange={(event) => setPayAmount(event.target.value)}
                                className="field-input"
                            />
                        </label>
                        <div className="flex flex-col gap-1.5">
                            <span className="text-xs font-medium" style={{ color: 'var(--fg-muted)' }}>Cómo te pagó</span>
                            <div className="grid grid-cols-2 gap-2">
                                {METHOD_OPTIONS.map((option) => (
                                    <button
                                        key={option.value}
                                        type="button"
                                        onClick={() => setPayMethod(option.value)}
                                        className="py-2 px-3 rounded-button border text-xs transition-colors"
                                        style={{
                                            borderColor: payMethod === option.value ? 'var(--signal)' : 'var(--border)',
                                            background: payMethod === option.value ? 'color-mix(in srgb, var(--signal) 14%, var(--surface))' : 'transparent',
                                            color: payMethod === option.value ? 'var(--accent-ink)' : 'var(--fg-secondary)',
                                            fontWeight: payMethod === option.value ? 600 : 400,
                                        }}
                                    >
                                        {option.label}
                                    </button>
                                ))}
                            </div>
                        </div>
                        {actionError && <p role="alert" className="text-sm" style={{ color: 'var(--color-error)' }}>{actionError}</p>}
                    </div>
                </AgendaScrollModal>
            )}
        </div>
    );
}
