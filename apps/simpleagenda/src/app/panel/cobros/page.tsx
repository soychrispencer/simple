'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
    IconAlertTriangle,
    IconArrowBackUp,
    IconBan,
    IconBrandWhatsapp,
    IconCheck,
    IconLoader2,
    IconLock,
    IconMail,
} from '@tabler/icons-react';
import { SimpleLoading, SimpleMenu } from '@simple/ui/layout';
import { PanelEmptyState, ClpInput, PanelSectionTabs } from '@simple/ui/panel';
import { AgendaScrollModal } from '@/components/panel/agenda-scroll-modal';
import { financeTabs } from '@/components/panel/panel-section-tabs';
import { useAgendaVocab } from '@/components/panel/agenda-vocab-context';
import {
    fetchAgendaProfile,
    fetchAgendaReceivables,
    dueReceivables,
    totalReceivables,
    hasAgendaFullAccess,
    markAppointmentPaid,
    patchAgendaPayment,
    resendAppointmentReminderEmail,
    waiveAppointmentPayment,
    type AgendaPaymentMethod,
    type AgendaReceivable,
} from '@/lib/agenda-api';
import { formatClp, fmtDateMedium } from '@/lib/format';
import {
    buildPaymentReminderWaMessage,
    buildWhatsAppClickUrl,
    resolveClientWhatsAppPhone,
} from '@/lib/whatsapp-click';

/** Primero lo que te deben; al final, la plata de las citas que vienen. */
type SectionKey = AgendaReceivable['kind'] | 'upcoming';
const SECTION_ORDER: SectionKey[] = ['confirm', 'balance', 'manual', 'upcoming', 'online'];
const sectionOf = (item: AgendaReceivable): SectionKey => (item.kind === 'confirm' && !item.isDue ? 'upcoming' : item.kind);

const SECTION_COPY: Record<SectionKey, { title: string; hint: string }> = {
    confirm: {
        title: 'Por confirmar',
        hint: 'Citas que ya pasaron y siguen sin pago confirmado. Revisa tu cuenta y confírmalas.',
    },
    upcoming: {
        title: 'De citas que vienen',
        hint: 'Pagos por adelantado que aún no confirmas. No se suman a lo que te deben.',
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
        const map = new Map<SectionKey, AgendaReceivable[]>();
        // Quien avisó que transfirió va primero: solo falta revisar la cuenta.
        for (const item of [...items].sort((a, b) => Number(Boolean(b.transferNotifiedAt)) - Number(Boolean(a.transferNotifiedAt)))) {
            map.set(sectionOf(item), [...(map.get(sectionOf(item)) ?? []), item]);
        }
        return SECTION_ORDER.filter((kind) => map.has(kind)).map((kind) => ({ kind, items: map.get(kind)! }));
    }, [items]);

    const due = useMemo(() => dueReceivables(items), [items]);
    const totalDue = totalReceivables(due);
    const totalUpcoming = totalReceivables(items.filter((item) => sectionOf(item) === 'upcoming'));
    const summary = [
        due.length > 0 ? `${due.length} ${due.length === 1 ? 'cobro pendiente' : 'cobros pendientes'}` : null,
        totalUpcoming > 0 ? `${formatClp(totalUpcoming)} de citas que vienen` : null,
    ].filter(Boolean).join(', y ');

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
                    scope: paying.isDeposit ? 'deposit' : 'balance',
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
            amountLabel: formatClp(item.amountDue),
        }));
    };

    return (
        <div className="container-app panel-page py-4 lg:pt-0 lg:pb-8">
            <header className="panel-title-row mb-5">
                <h1 className="type-page-title">
                    {loading || loadError ? 'Finanzas' : totalDue > 0 ? <>Te deben <span className="whitespace-nowrap">{formatClp(totalDue)}</span></> : 'Estás al día'}
                </h1>
                {!loading && summary ? (
                    <p className="mt-2 text-(--fg-muted)">{summary}</p>
                ) : null}
            </header>
            <div className="mb-5">
                <PanelSectionTabs items={financeTabs} activeKey="por-cobrar" ariaLabel="Secciones de finanzas" />
            </div>

            {loadError && (
                <div role="alert" className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-error-border bg-error-subtle px-4 py-3 text-sm text-error">
                    <span>{loadError}</span>
                    <button type="button" className="font-semibold underline" onClick={() => void load()}>Reintentar</button>
                </div>
            )}
            {actionError && !paying && (
                <p role="alert" className="mb-4 text-sm text-(--color-error)">{actionError}</p>
            )}
            {emailSentNotice && (
                <div role="status" className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border px-4 py-3 text-sm bg-(--surface) text-(--fg) border-(--border)">
                    <span className="inline-flex items-center gap-2">
                        <IconCheck size={15} className="text-(--accent-ink)" />
                        {emailSentNotice}
                    </span>
                    <button type="button" onClick={() => setEmailSentNotice(null)} className="text-xs font-medium underline text-(--fg-muted)">
                        Cerrar
                    </button>
                </div>
            )}
            {waived && (
                <div role="status" className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border px-4 py-3 text-sm bg-(--surface) text-(--fg) border-(--border)">
                    <span>No se cobrará la cita de {waived.clientName ?? vocab.client}.</span>
                    <button type="button" onClick={() => void undoWaive()} className="inline-flex items-center gap-1 font-semibold text-(--accent-ink)">
                        <IconArrowBackUp size={14} /> Deshacer
                    </button>
                </div>
            )}

            {loading ? (
                <div className="simple-card flex justify-center py-16"><SimpleLoading label="Cargando tus cobros" /></div>
            ) : items.length === 0 ? (
                <PanelEmptyState
                    title="No tienes cobros pendientes"
                    description={`Aquí aparecen las transferencias por confirmar y las citas atendidas de los últimos ${windowDays} días que aún no registras como pagadas.`}
                    action={<Link href="/panel/cobros/pagados" className="simple-chip simple-chip--soft">Ver lo que te pagaron</Link>}
                />
            ) : (
                <>
                    <div className="flex flex-col gap-6">
                        {grouped.map(({ kind, items: sectionItems }) => (
                            <section key={kind} aria-labelledby={`cobros-${kind}`}>
                                <div className="mb-2">
                                    <h2 id={`cobros-${kind}`} className="text-xl font-semibold tracking-tight">
                                        {SECTION_COPY[kind].title} <span className="agenda-pagos-muted font-normal">· {sectionItems.length}</span>
                                    </h2>
                                    <p className="text-xs mt-0.5 agenda-pagos-muted">{SECTION_COPY[kind].hint}</p>
                                </div>
                                <div className="simple-card">
                                    {sectionItems.map((item, index) => {
                                        const key = itemKey(item);
                                        const busy = busyKey === key;
                                        const sendingEmail = sendingEmailKey === key;
                                        const reminder = isPro && kind !== 'online' ? reminderHref(item) : null;
                                        const canSendEmail = kind !== 'online' && Boolean(item.appointmentId && item.clientEmail);
                                        const isDepositDue = item.isDeposit;
                                        const overdue = kind === 'balance' && item.startsAt
                                            && Date.now() - new Date(item.startsAt).getTime() > 7 * 86_400_000;
                                        return (
                                            <div
                                                key={key}
                                                className={`flex flex-wrap items-center gap-3 px-5 py-4 ${index < sectionItems.length - 1 ? 'border-b border-b-(--border)' : 'border-b-0'}`}
                                            >
                                                <div className="flex-1 min-w-[12rem]">
                                                    <div className="flex items-center gap-2 flex-wrap">
                                                        <p className="text-xl font-semibold tracking-tight">{formatClp(item.amountDue)}</p>
                                                        {isDepositDue ? (
                                                            <span className="px-2 py-0.5 rounded-full text-2xs font-medium bg-(--accent-soft) text-(--accent-ink)">Abono</span>
                                                        ) : null}
                                                        {kind === 'balance' && item.paidSoFar > 0 ? (
                                                            <span className="text-xs agenda-pagos-muted">Saldo · ya pagó {formatClp(item.paidSoFar)}</span>
                                                        ) : null}
                                                        {item.kind === 'confirm' && item.bookingPaymentMethod ? (
                                                            <span className="text-xs agenda-pagos-muted">{BOOKING_METHOD_LABELS[item.bookingPaymentMethod] ?? item.bookingPaymentMethod}</span>
                                                        ) : null}
                                                        {item.transferNotifiedAt ? (
                                                            <span
                                                                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-2xs font-semibold bg-(--accent-soft) text-(--accent-ink)"
                                                                title={`Avisó el ${fmtDateMedium(item.transferNotifiedAt)}`}
                                                            >
                                                                <IconCheck size={11} /> Avisó que transfirió
                                                            </span>
                                                        ) : null}
                                                        {overdue ? (
                                                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-2xs font-semibold bg-(--color-error-subtle) text-(--color-error)">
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
                                                {item.appointmentId && kind !== 'manual' && kind !== 'online' ? (
                                                    <button
                                                        type="button"
                                                        onClick={() => void waive(item)}
                                                        disabled={busy}
                                                        className={`simple-link shrink-0 px-2 text-(--fg-muted) disabled:opacity-60 ${canSendEmail && reminder ? 'hidden sm:inline-flex' : ''}`}
                                                    >
                                                        No cobrar
                                                    </button>
                                                ) : null}
                                                {/* En el celular quedan a la vista solo los dos botones que más se usan. */}
                                                {canSendEmail && reminder ? (
                                                    <SimpleMenu
                                                        className="sm:hidden"
                                                        label={`Más opciones del cobro a ${item.clientName ?? vocab.client}`}
                                                        disabled={busy || sendingEmail}
                                                        items={[
                                                            { label: 'Enviar por correo', icon: <IconMail size={18} aria-hidden />, onSelect: () => void sendEmailReminder(item) },
                                                            Boolean(item.appointmentId) && kind !== 'manual' && { label: 'No cobrar', icon: <IconBan size={18} aria-hidden />, onSelect: () => void waive(item) },
                                                        ]}
                                                    />
                                                ) : null}
                                                {kind !== 'online' ? (
                                                    <div className="flex w-full flex-wrap items-center gap-2 lg:w-auto">
                                                        {canSendEmail ? (
                                                            <button
                                                                type="button"
                                                                onClick={() => void sendEmailReminder(item)}
                                                                disabled={sendingEmail}
                                                                aria-label="Enviar cobro por correo"
                                                                title={`Enviar cobro por correo a ${item.clientEmail}`}
                                                                className={`simple-chip simple-chip--soft disabled:opacity-60 ${reminder ? 'hidden sm:inline-flex' : ''}`}
                                                            >
                                                                {sendingEmail ? <IconLoader2 size={18} className="animate-spin" aria-hidden /> : <IconMail size={18} aria-hidden className="hidden sm:block" />} Correo
                                                            </button>
                                                        ) : null}
                                                        {reminder ? (
                                                            <a
                                                                href={reminder}
                                                                target="_blank"
                                                                rel="noopener noreferrer"
                                                                aria-label="Recordar por WhatsApp"
                                                                title="Recordar por WhatsApp"
                                                                className="simple-chip simple-chip--soft disabled:opacity-60"
                                                            >
                                                                <IconBrandWhatsapp size={18} aria-hidden className="hidden sm:block" /> Recordar
                                                            </a>
                                                        ) : null}
                                                        <button
                                                            type="button"
                                                            onClick={() => openPay(item)}
                                                            disabled={busy}
                                                            className="simple-chip simple-chip--soft ml-auto font-semibold! disabled:opacity-60"
                                                        >
                                                            {busy ? <IconLoader2 size={13} className="animate-spin" /> : <IconCheck size={18} aria-hidden />}
                                                            {item.kind === 'confirm' ? 'Confirmar' : 'Pagado'}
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
                            <IconLock size={16} className="mt-0.5 shrink-0 text-(--accent-ink)" />
                            <p className="agenda-pagos-muted">
                                Con Pro puedes recordar cobros por WhatsApp con un clic, ver reportes y exportar. <Link href="/panel/configuracion/plan" className="font-semibold text-(--accent-ink)">Ver planes</Link>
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
                        <div className="modal-actions">
                            <button
                                type="button"
                                onClick={() => setPaying(null)}
                                className="inline-flex items-center justify-center gap-2 border transition-colors hover:bg-(--bg-subtle) disabled:opacity-60 agenda-panel-btn-outline h-10 rounded-button px-4 text-sm font-medium"
                            >
                                Cancelar
                            </button>
                            <button
                                type="button"
                                onClick={() => void confirmPay()}
                                disabled={busyKey !== null}
                                className="inline-flex items-center justify-center gap-2 disabled:opacity-60 agenda-panel-btn-accent h-10 rounded-button px-4 text-sm font-medium"
                            >
                                {busyKey !== null && <IconLoader2 size={14} className="animate-spin" />}
                                Marcar como pagado
                            </button>
                        </div>
                    )}
                >
                    <div className="flex flex-col gap-4">
                        <p className="text-sm text-(--fg-secondary)">
                            {paying.clientName ?? vocab.Client}
                            {paying.serviceName ? ` · ${paying.serviceName}` : ''}
                            {paying.startsAt ? ` · ${fmtDateMedium(paying.startsAt)}` : ''}
                        </p>
                        {paying.kind === 'confirm' && paying.depositAmount !== null ? (
                            <p className="text-xs rounded-xl border px-3 py-2 text-(--fg-muted) border-(--border)">
                                Es el abono para reservar. El resto ({formatClp(paying.price - paying.depositAmount)}) se cobra en la cita y aparecerá aquí después.
                            </p>
                        ) : null}
                        <label className="flex flex-col gap-1.5">
                            <span className="text-xs font-medium text-(--fg-muted)">Monto recibido</span>
                            <ClpInput
                                value={payAmount}
                                onValueChange={setPayAmount}
                                className="field-input"
                            />
                        </label>
                        <div className="flex flex-col gap-1.5">
                            <span className="text-xs font-medium text-(--fg-muted)">Cómo te pagó</span>
                            <div className="grid grid-cols-2 gap-2">
                                {METHOD_OPTIONS.map((option) => (
                                    <button
                                        key={option.value}
                                        type="button"
                                        onClick={() => setPayMethod(option.value)}
                                        className={`py-2 px-3 rounded-button border text-xs transition-colors ${payMethod === option.value ? 'border-(--accent) bg-[color-mix(in_srgb,var(--accent)_14%,var(--surface))] text-(--accent-ink) font-semibold' : 'border-(--border) bg-transparent text-(--fg-secondary) font-normal'}`}
                                    >
                                        {option.label}
                                    </button>
                                ))}
                            </div>
                        </div>
                        {actionError && <p role="alert" className="text-sm text-(--color-error)">{actionError}</p>}
                    </div>
                </AgendaScrollModal>
            )}
        </div>
    );
}
