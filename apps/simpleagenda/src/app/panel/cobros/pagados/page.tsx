'use client';

import { useEffect, useMemo, useState, useCallback } from 'react';
import Link from 'next/link';
import {
    IconPlus,
    IconLoader2,
    IconCheck,
    IconCash,
    IconBuildingBank,
    IconEdit,
    IconTrash,
    IconBrandWhatsapp,
    IconAlertTriangle,
    IconDownload,
    IconLock,
    IconReceipt,
    IconFileInvoice,
} from '@tabler/icons-react';
import { BoletaHonorariosModal } from '@/components/panel/payments/boleta-honorarios-modal';
import { AgendaScrollModal } from '@/components/panel/agenda-scroll-modal';
import {
    fetchAgendaPayments,
    createAgendaPayment,
    patchAgendaPayment,
    deleteAgendaPayment,
    fetchAgendaClients,
    fetchAgendaAppointments,
    fetchAgendaProfile,
    hasAgendaFullAccess,
    type AgendaPayment,
    type AgendaClient,
    type AgendaAppointment,
} from '@/lib/agenda-api';
import { MERCADO_PAGO_FEE_LABELS, mercadoPagoFeeEstimate, dateKey } from '@simple/utils';
import { formatClp, fmtDateMedium as fmtDate } from '@/lib/format';
import { useAgendaVocab } from '@/components/panel/agenda-vocab-context';
import { ClpInput, FinancePeriodFilter, PanelChoiceCard, PanelEmptyState, PanelSectionTabs, PanelStatCard, PanelStatusBadge, usePanelUndo } from '@simple/ui/panel';
import { ProfessionalRutNotice } from '@/components/panel/payments/professional-rut-notice';
import { paymentsTabs } from '@/components/panel/panel-section-tabs';
import {
    buildPaymentReminderWaMessage,
    buildWhatsAppClickUrl,
    resolveClientWhatsAppPhone,
} from '@/lib/whatsapp-click';
import { METHOD_LABELS } from '@/lib/payment-methods';

const STATUS_LABELS: Record<string, string> = {
    pending: 'Pendiente',
    paid: 'Pagado',
    refunded: 'Devuelto',
    waived: 'Condonado',
};

const STATUS_TONES: Record<string, 'neutral' | 'warning' | 'success' | 'info'> = {
    pending: 'warning',
    paid: 'success',
    refunded: 'info',
    waived: 'neutral',
};

type Period = 'month' | '30d' | '90d' | 'all';

const PERIOD_LABELS: Record<Period, string> = {
    month: 'Este mes',
    '30d': '30 días',
    '90d': '90 días',
    all: 'Todo',
};

const OVERDUE_DAYS = 7;

const startOfPeriod = (period: Period): Date | null => {
    const now = new Date();
    if (period === 'month') return new Date(now.getFullYear(), now.getMonth(), 1);
    if (period === '30d') {
        const d = new Date(now);
        d.setDate(d.getDate() - 30);
        return d;
    }
    if (period === '90d') {
        const d = new Date(now);
        d.setDate(d.getDate() - 90);
        return d;
    }
    return null;
};

const monthLabel = (d: Date) =>
    d.toLocaleDateString('es-CL', { month: 'short' }).replace('.', '');

const csvEscape = (val: string | number | null | undefined) => {
    const s = val == null ? '' : String(val);
    if (/[",\n]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
    return s;
};

export default function PagadosPage() {
    const vocab = useAgendaVocab();
    const undo = usePanelUndo();
    const [payments, setPayments] = useState<AgendaPayment[]>([]);
    const [clients, setClients] = useState<AgendaClient[]>([]);
    const [appointments, setAppointments] = useState<AgendaAppointment[]>([]);
    const [loading, setLoading] = useState(true);
    const [loadError, setLoadError] = useState('');
    const [isPro, setIsPro] = useState(false);
    const [hasProfessionalRut, setHasProfessionalRut] = useState(true);
    const [showCreate, setShowCreate] = useState(false);
    const [markingPaid, setMarkingPaid] = useState<string | null>(null);
    const [boletaPaymentId, setBoletaPaymentId] = useState<string | null>(null);
    const [editingPayment, setEditingPayment] = useState<AgendaPayment | null>(null);
    const [editAmount, setEditAmount] = useState('');
    const [editMethod, setEditMethod] = useState('transfer');
    const [editNotes, setEditNotes] = useState('');
    const [editSaving, setEditSaving] = useState(false);

    const [period, setPeriod] = useState<Period>('month');

    const [form, setForm] = useState({
        clientId: '',
        appointmentId: '',
        amount: '',
        method: 'transfer',
        notes: '',
        status: 'pending',
    });
    const [creating, setCreating] = useState(false);
    const [createError, setCreateError] = useState('');

    const load = useCallback(async () => {
        setLoading(true);
        setLoadError('');
        try {
            const profile = await fetchAgendaProfile();
            setIsPro(profile ? hasAgendaFullAccess(profile) : false);
            setHasProfessionalRut(Boolean(profile?.professionalRut));
            const [p, c, a] = await Promise.all([
                fetchAgendaPayments(),
                fetchAgendaClients(),
                fetchAgendaAppointments(),
            ]);
            setPayments(p);
            setClients(c);
            // Only show appointments with a price that don't already have a payment
            const paidApptIds = new Set(p.map((pay) => pay.appointmentId).filter(Boolean));
            setAppointments(a.filter((appt) => appt.price && !paidApptIds.has(appt.id)));
        } catch {
            setLoadError('Revisa tu conexión e inténtalo de nuevo.');
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => { void load(); }, [load]);

    const pending = useMemo(() => payments.filter((p) => p.status === 'pending'), [payments]);
    // Lo pendiente se ve en «Por cobrar»; aquí, lo pagado (más reciente primero).
    const settledPayments = useMemo(
        () => payments
            .filter((p) => p.status !== 'pending')
            .sort((a, b) => new Date(b.paidAt ?? b.createdAt).getTime() - new Date(a.paidAt ?? a.createdAt).getTime()),
        [payments],
    );

    const periodStart = useMemo(() => startOfPeriod(period), [period]);

    const paidInPeriod = useMemo(
        () =>
            payments.filter((p) => {
                if (p.status !== 'paid' || !p.paidAt) return false;
                if (!periodStart) return true;
                return new Date(p.paidAt).getTime() >= periodStart.getTime();
            }),
        [payments, periodStart],
    );

    const totalInPeriod = useMemo(
        () => paidInPeriod.reduce((s, p) => s + Number(p.amount), 0),
        [paidInPeriod],
    );

    const avgInPeriod = useMemo(
        () => (paidInPeriod.length === 0 ? 0 : Math.round(totalInPeriod / paidInPeriod.length)),
        [paidInPeriod, totalInPeriod],
    );

    // Caja: lo cobrado en efectivo hoy y en el período.
    const cashBox = useMemo(() => {
        const today = new Date();
        today.setHours(0, 0, 0, 0);
        let todayTotal = 0;
        let todayCount = 0;
        payments.forEach((p) => {
            if (p.status !== 'paid' || p.method !== 'cash' || !p.paidAt) return;
            if (new Date(p.paidAt).getTime() < today.getTime()) return;
            todayTotal += Number(p.amount);
            todayCount += 1;
        });
        const inPeriod = paidInPeriod.filter((p) => p.method === 'cash');
        const periodTotal = inPeriod.reduce((s, p) => s + Number(p.amount), 0);
        if (periodTotal === 0 && todayTotal === 0) return null;
        return { todayTotal, todayCount, periodTotal, periodCount: inPeriod.length };
    }, [payments, paidInPeriod]);

    // Cobros con Mercado Pago en el período: bruto, comisión estimada y neto.
    const mercadoPagoInPeriod = useMemo(() => {
        const gross = paidInPeriod
            .filter((p) => p.method === 'mp')
            .reduce((s, p) => s + Number(p.amount), 0);
        return gross > 0 ? mercadoPagoFeeEstimate(gross) : null;
    }, [paidInPeriod]);

    // Mini gráfico: últimos 6 meses (incluye el actual)
    const monthlySeries = useMemo(() => {
        const now = new Date();
        const buckets: { label: string; total: number }[] = [];
        for (let i = 5; i >= 0; i -= 1) {
            const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
            buckets.push({ label: monthLabel(d), total: 0 });
        }
        payments.forEach((p) => {
            if (p.status !== 'paid' || !p.paidAt) return;
            const d = new Date(p.paidAt);
            const diff = (now.getFullYear() - d.getFullYear()) * 12 + (now.getMonth() - d.getMonth());
            if (diff < 0 || diff > 5) return;
            const idx = 5 - diff;
            buckets[idx].total += Number(p.amount);
        });
        const max = Math.max(...buckets.map((b) => b.total), 1);
        return { buckets, max };
    }, [payments]);

    // Desglose por método dentro del período
    const methodBreakdown = useMemo(() => {
        const totals: Record<string, number> = {};
        paidInPeriod.forEach((p) => {
            const key = p.method ?? 'otro';
            totals[key] = (totals[key] ?? 0) + Number(p.amount);
        });
        const sum = Object.values(totals).reduce((s, n) => s + n, 0);
        return Object.entries(totals)
            .map(([key, value]) => ({
                key,
                label: METHOD_LABELS[key] ?? key,
                value,
                pct: sum === 0 ? 0 : Math.round((value / sum) * 100),
            }))
            .sort((a, b) => b.value - a.value);
    }, [paidInPeriod]);

    const overdueIds = useMemo(() => {
        const cutoff = Date.now() - OVERDUE_DAYS * 86400 * 1000;
        return new Set(
            pending
                .filter((p) => new Date(p.createdAt).getTime() < cutoff)
                .map((p) => p.id),
        );
    }, [pending]);

    const handleMarkPaid = async (payment: AgendaPayment) => {
        setMarkingPaid(payment.id);
        setLoadError('');
        try {
            await patchAgendaPayment(payment.id, { status: 'paid' });
            await load();
        } catch (err) {
            setLoadError(err instanceof Error ? err.message : 'No se pudo marcar el cobro como pagado.');
        } finally {
            setMarkingPaid(null);
        }
    };

    const handleOpenEdit = (payment: AgendaPayment) => {
        setEditingPayment(payment);
        setEditAmount(String(payment.amount));
        setEditMethod(payment.method ?? 'transfer');
        setEditNotes(payment.notes ?? '');
    };

    const handleSaveEdit = async () => {
        if (!editingPayment) return;
        const parsedAmount = Number(editAmount);
        if (!editAmount || !Number.isFinite(parsedAmount) || parsedAmount <= 0) return;
        setEditSaving(true);
        setLoadError('');
        try {
            await patchAgendaPayment(editingPayment.id, {
                amount: editAmount,
                method: editMethod,
                notes: editNotes.trim() || null,
            });
            setEditingPayment(null);
            await load();
        } catch (err) {
            setLoadError(err instanceof Error ? err.message : 'No se pudo actualizar el cobro.');
        } finally {
            setEditSaving(false);
        }
    };

    const handleDelete = (payment: AgendaPayment) => {
        setLoadError('');
        setPayments((prev) => prev.filter((p) => p.id !== payment.id));
        undo.run({
            message: 'Cobro eliminado',
            commit: async () => { await deleteAgendaPayment(payment.id); },
            revert: () => setPayments((prev) => (prev.some((p) => p.id === payment.id) ? prev : [...prev, payment])),
            onCommitted: () => void load(),
            errorMessage: 'No se pudo eliminar el cobro.',
        });
    };

    const handleCreate = async () => {
        setCreateError('');
        const parsedAmount = Number(form.amount);
        if (!form.amount || !Number.isFinite(parsedAmount) || parsedAmount <= 0) {
            setCreateError('Ingresa un monto válido.');
            return;
        }
        setCreating(true);
        try {
            // If appointment selected, pre-fill client
            let clientId = form.clientId;
            if (form.appointmentId && !clientId) {
                const appt = appointments.find((a) => a.id === form.appointmentId);
                if (appt?.clientId) clientId = appt.clientId;
            }

            await createAgendaPayment({
                clientId: clientId || undefined,
                appointmentId: form.appointmentId || undefined,
                amount: form.amount,
                method: form.method,
                notes: form.notes || undefined,
                status: form.status,
            } as Partial<AgendaPayment>);
            setShowCreate(false);
            setForm({ clientId: '', appointmentId: '', amount: '', method: 'transfer', notes: '', status: 'pending' });
            await load();
        } catch (err) {
            setCreateError(err instanceof Error ? err.message : 'No se pudo registrar el cobro.');
        } finally {
            setCreating(false);
        }
    };

    const clientName = (clientId: string | null) => {
        if (!clientId) return null;
        const c = clients.find((cl) => cl.id === clientId);
        return c ? `${c.firstName} ${c.lastName ?? ''}`.trim() : null;
    };

    const buildReminderHref = (payment: AgendaPayment) => {
        if (!payment.clientId) return null;
        const client = clients.find((c) => c.id === payment.clientId);
        if (!client) return null;
        const phone = resolveClientWhatsAppPhone(client.whatsapp, client.phone);
        if (!phone) return null;
        return buildWhatsAppClickUrl(
            phone,
            buildPaymentReminderWaMessage({
                clientFirstName: client.firstName,
                amountLabel: formatClp(payment.amount),
            }),
        );
    };

    const handleExportCsv = () => {
        const formatCsvDate = (isoOrDate: string | Date) => {
            const d = typeof isoOrDate === 'string' ? new Date(isoOrDate) : isoOrDate;
            return Number.isNaN(d.getTime())
                ? String(isoOrDate).slice(0, 10)
                : dateKey(d);
        };
        const header = ['Fecha', vocab.Client, 'Monto', 'Moneda', 'Método', 'Estado', 'Notas', 'Boleta'];
        const rows = payments.map((p) => [
            formatCsvDate(p.paidAt ?? p.createdAt),
            clientName(p.clientId) ?? '',
            p.amount,
            p.currency || 'CLP',
            METHOD_LABELS[p.method ?? ''] ?? p.method ?? '',
            STATUS_LABELS[p.status] ?? p.status,
            p.notes ?? '',
            p.boletaIssuedAt ? (p.boletaNumber ? `Emitida N° ${p.boletaNumber}` : 'Emitida') : '',
        ]);
        const csv = [header, ...rows].map((r) => r.map(csvEscape).join(',')).join('\n');
        const blob = new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8;' });
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        const today = formatCsvDate(new Date());
        link.href = url;
        link.download = `finanzas-${today}.csv`;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        URL.revokeObjectURL(url);
    };

    return (
        <div className="container-app panel-page py-4 lg:pt-0 lg:pb-8">
            <div className="panel-title-row flex items-start justify-between gap-3 mb-5 lg:mb-6 flex-wrap">
                <div className="min-w-0">
                    <h1 className="type-page-title">{!loading && isPro ? `Has cobrado ${formatClp(totalInPeriod)}` : 'Cobros'}</h1>
                    <p className="text-sm mt-0.5 agenda-pagos-muted">
                        {!loading && isPro ? `${PERIOD_LABELS[period]}, ${paidInPeriod.length} ${paidInPeriod.length === 1 ? 'cobro' : 'cobros'}` : 'Lo que te pagaron'}
                    </p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                    {isPro && payments.length > 0 && (
                        <button
                            onClick={handleExportCsv}
                            aria-label="Descargar histórico en CSV"
                            className="simple-round"
                            title="Descargar histórico en CSV"
                        >
                            <IconDownload size={20} aria-hidden />
                        </button>
                    )}
                    <button
                        onClick={() => setShowCreate(true)}
                        aria-label="Registrar cobro"
                        className="simple-chip simple-chip--ink"
                    >
                        <IconPlus size={18} aria-hidden />
                        Registrar cobro
                    </button>
                </div>
            </div>
            <div className="mb-5">
                <PanelSectionTabs items={paymentsTabs} activeKey="pagados" ariaLabel="Secciones de cobros" />
            </div>

            {loadError && (
                <div role="alert" className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-error-border bg-error-subtle px-4 py-3 text-sm text-error">
                    <span>No se pudieron cargar los datos financieros: {loadError}</span>
                    <button type="button" className="font-semibold underline" onClick={() => void load()}>Reintentar</button>
                </div>
            )}

            {isPro ? (
                <div className="mb-4">
                    <FinancePeriodFilter
                        options={(Object.keys(PERIOD_LABELS) as Period[]).map((key) => ({ key, label: PERIOD_LABELS[key] }))}
                        value={period}
                        onChange={(key) => setPeriod(key as Period)}
                    />
                </div>
            ) : null}

            {!loading && !hasProfessionalRut && settledPayments.some((p) => p.appointmentId) && (
                <ProfessionalRutNotice onSaved={() => setHasProfessionalRut(true)} />
            )}

            {!loading && !isPro && (
                <div className="mb-6 flex items-start gap-3 simple-card p-5 text-sm">
                    <IconLock size={16} className="mt-0.5 shrink-0 text-(--accent-ink)" />
                    <p className="agenda-pagos-muted">
                        Con Pro ves cuánto cobraste por mes, por método de pago y puedes exportar a Excel. <Link href="/panel/configuracion/plan" className="font-semibold text-(--accent-ink)">Ver planes</Link>
                    </p>
                </div>
            )}

            {/* Summary cards */}
            <div className={`grid grid-cols-2 gap-3 mb-6 max-lg:[&>:first-child]:col-span-2 lg:grid-cols-3 ${isPro ? '' : 'hidden'}`}>
                {loading ? null : (
                    <>
                        <PanelStatCard label={`Cobrado, ${PERIOD_LABELS[period].toLowerCase()}`} value={formatClp(totalInPeriod)} />
                        <PanelStatCard label="Cobros realizados" value={paidInPeriod.length} />
                        <PanelStatCard label="Promedio por cobro" value={formatClp(avgInPeriod)} />
                    </>
                )}
            </div>

            {!loading && isPro && cashBox ? (
                <div className="mb-6 simple-card p-5">
                    <p className="text-lg font-semibold tracking-tight">Caja en efectivo</p>
                    <dl className="mt-2 grid grid-cols-2 gap-3">
                        <div>
                            <dt className="text-xs agenda-pagos-muted">Hoy</dt>
                            <dd className="text-xl font-semibold tracking-tight">{formatClp(cashBox.todayTotal)}</dd>
                            <dd className="text-xs agenda-pagos-muted">{cashBox.todayCount} {cashBox.todayCount === 1 ? 'cobro' : 'cobros'}</dd>
                        </div>
                        <div>
                            <dt className="text-xs agenda-pagos-muted">{PERIOD_LABELS[period]}</dt>
                            <dd className="text-xl font-semibold tracking-tight">{formatClp(cashBox.periodTotal)}</dd>
                            <dd className="text-xs agenda-pagos-muted">{cashBox.periodCount} {cashBox.periodCount === 1 ? 'cobro' : 'cobros'}</dd>
                        </div>
                    </dl>
                    <p className="mt-2 text-xs agenda-pagos-muted">Suma lo que marcas como pagado en efectivo. Úsalo para cuadrar la caja al final del día.</p>
                </div>
            ) : null}

            {!loading && isPro && mercadoPagoInPeriod ? (
                <div className="mb-6 simple-card p-5">
                    <p className="text-lg font-semibold tracking-tight">
                        Mercado Pago, {PERIOD_LABELS[period].toLowerCase()}
                    </p>
                    <dl className="mt-2 grid grid-cols-3 gap-3">
                        <div>
                            <dt className="text-xs agenda-pagos-muted">Bruto</dt>
                            <dd className="text-xl font-semibold tracking-tight">{formatClp(mercadoPagoInPeriod.gross)}</dd>
                        </div>
                        <div>
                            <dt className="text-xs agenda-pagos-muted">Comisión aprox.</dt>
                            <dd className="text-xl font-semibold tracking-tight">−{formatClp(mercadoPagoInPeriod.fee)}</dd>
                        </div>
                        <div>
                            <dt className="text-xs agenda-pagos-muted">Neto</dt>
                            <dd className="text-xl font-semibold tracking-tight">{formatClp(mercadoPagoInPeriod.net)}</dd>
                        </div>
                    </dl>
                    <p className="mt-2 text-xs agenda-pagos-muted">
                        Estimado con {MERCADO_PAGO_FEE_LABELS.instant}. Si elegiste recibirlo a los 10 días, la comisión es menor (2,89% + IVA). El detalle exacto está en tu cuenta de Mercado Pago.
                    </p>
                </div>
            ) : null}

            {/* Mini chart + method breakdown */}
            {!loading && isPro && payments.some((p) => p.status === 'paid') && (
                <div className="grid grid-cols-1 lg:grid-cols-3 gap-3 mb-8">
                    {/* 6-month bars */}
                    <div className="lg:col-span-2 simple-card p-5">
                        <div className="flex items-center gap-2 mb-3">
                            <p className="text-lg font-semibold tracking-tight">
                                Últimos 6 meses
                            </p>
                        </div>
                        <div className="flex h-28 gap-2">
                            {monthlySeries.buckets.map((b, i) => {
                                const heightPct = (b.total / monthlySeries.max) * 100;
                                const isCurrent = i === monthlySeries.buckets.length - 1;
                                return (
                                    <div key={i} className="flex-1 flex flex-col items-center gap-1.5 min-w-0" title={formatClp(b.total)}>
                                        <div className="flex-1 w-full flex items-end">
                                            <div
                                                className={`w-full rounded-md transition-all border border-[color:var(--accent-border,var(--border))] ${isCurrent ? 'bg-(--accent)' : 'bg-(--accent-soft)'} ${b.total === 0 ? 'opacity-40' : 'opacity-100'}`}
                                                style={{ height: `${Math.max(heightPct, b.total > 0 ? 6 : 2)}%` }}
                                            />
                                        </div>
                                        <span className="text-2xs capitalize truncate w-full text-center text-(--fg-muted)">
                                            {b.label}
                                        </span>
                                    </div>
                                );
                            })}
                        </div>
                    </div>

                    {/* Method breakdown */}
                    <div className="simple-card p-5">
                        <p className="mb-3 text-lg font-semibold tracking-tight">
                            Por método
                        </p>
                        {methodBreakdown.length === 0 ? (
                            <p className="text-xs text-(--fg-muted)">Sin cobros en este período.</p>
                        ) : (
                            <div className="flex flex-col gap-2.5">
                                {methodBreakdown.map((m) => (
                                    <div key={m.key}>
                                        <div className="flex items-center justify-between mb-1">
                                            <span className="text-xs text-(--fg)">{m.label}</span>
                                            <span className="text-xs font-semibold text-(--fg-muted)">{m.pct}%</span>
                                        </div>
                                        <div className="h-1.5 rounded-full overflow-hidden bg-(--border)">
                                            <div
                                                className="h-full rounded-full transition-all bg-(--accent)"
                                                style={{ width: `${m.pct}%` }}
                                            />
                                        </div>
                                    </div>
                                ))}
                            </div>
                        )}
                    </div>
                </div>
            )}

            {/* Payments list */}
            {loading ? null : settledPayments.length === 0 ? (
                <PanelEmptyState
                    title="Aún no hay pagos registrados"
                    description={`Cuando marques una cita como pagada (o te paguen por Mercado Pago), aparecerá aquí.${pending.length > 0 ? ' Revisa lo que tienes en Por cobrar.' : ''}`}
                />
            ) : (
                <div className="simple-card overflow-hidden">
                    {settledPayments.map((payment, i, arr) => (
                        <div
                            key={payment.id}
                            className={`flex flex-wrap items-center gap-4 px-5 py-4 ${i < arr.length - 1 ? 'border-b border-b-(--border)' : 'border-b-0'}`}
                        >
                            <div
                                className="flex size-11 shrink-0 items-center justify-center rounded-full bg-(--bg-subtle)"
                            >
                                {payment.method === 'cash' ? <IconCash size={20} /> : <IconBuildingBank size={20} />}
                            </div>

                            <div className="min-w-[12rem] flex-1">
                                <div className="flex items-center gap-2 flex-wrap">
                                    <p className="text-xl font-semibold tracking-tight">
                                        {formatClp(payment.amount)}
                                    </p>
                                    <PanelStatusBadge label={STATUS_LABELS[payment.status] ?? payment.status} tone={STATUS_TONES[payment.status]} />
                                    {overdueIds.has(payment.id) && (
                                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-2xs font-semibold bg-(--color-error-subtle) text-(--color-error)">
                                            <IconAlertTriangle size={10} />
                                            Atrasado
                                        </span>
                                    )}
                                    {payment.method && (
                                        <span className="text-xs text-(--fg-muted)">
                                            {METHOD_LABELS[payment.method] ?? payment.method}
                                        </span>
                                    )}
                                    {payment.status === 'paid' && payment.boletaIssuedAt ? (
                                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-2xs font-semibold bg-(--accent-soft) text-(--accent-ink)">
                                            <IconCheck size={10} />
                                            Boleta{payment.boletaNumber ? ` N° ${payment.boletaNumber}` : ' emitida'}
                                        </span>
                                    ) : null}
                                </div>
                                <p className="text-xs mt-0.5 agenda-pagos-muted">
                                    {[
                                        clientName(payment.clientId),
                                        payment.notes,
                                        payment.paidAt ? fmtDate(payment.paidAt) : `anotado el ${fmtDate(payment.createdAt)}`,
                                    ].filter(Boolean).join(', ')}
                                </p>
                            </div>

                            <div className="flex w-full flex-wrap items-center gap-2 lg:w-auto">
                                {payment.status === 'pending' && (() => {
                                    const reminderHref = buildReminderHref(payment);
                                    return reminderHref ? (
                                        <a
                                            href={reminderHref}
                                            target="_blank"
                                            rel="noopener noreferrer"
                                            aria-label="Enviar recordatorio por WhatsApp"
                                            className="simple-chip simple-chip--soft"
                                            title="Enviar recordatorio por WhatsApp"
                                        >
                                            <IconBrandWhatsapp size={18} aria-hidden />
                                            Recordar
                                        </a>
                                    ) : null;
                                })()}
                                {payment.status === 'pending' && (
                                    <button
                                        onClick={() => void handleMarkPaid(payment)}
                                        disabled={markingPaid === payment.id}
                                        aria-label="Marcar como pagado"
                                        className="simple-chip simple-chip--soft disabled:opacity-60"
                                    >
                                        {markingPaid === payment.id ? <IconLoader2 size={14} className="animate-spin" /> : <IconCheck size={14} />}
                                        Pagado
                                    </button>
                                )}
                                {payment.appointmentId && payment.status === 'paid' ? (
                                    <a
                                        href={`/comprobante/${encodeURIComponent(payment.appointmentId)}`}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        aria-label="Comprobante para reembolso"
                                        title="Comprobante para reembolso (Isapre o seguro)"
                                        className="simple-chip simple-chip--soft"
                                    >
                                        <IconReceipt size={18} aria-hidden />
                                        Comprobante
                                    </a>
                                ) : null}
                                {payment.status === 'paid' ? (
                                    <button
                                        type="button"
                                        onClick={() => setBoletaPaymentId(payment.id)}
                                        aria-label="Boleta de honorarios"
                                        title={payment.boletaIssuedAt ? 'Boleta de honorarios (emitida)' : 'Datos para emitir la boleta de honorarios en el SII'}
                                        className="simple-chip simple-chip--soft"
                                    >
                                        <IconFileInvoice size={18} aria-hidden />
                                        Boleta
                                    </button>
                                ) : null}
                                <button
                                    type="button"
                                    aria-label="Editar cobro"
                                    onClick={() => handleOpenEdit(payment)}
                                    className="simple-round simple-round--muted"
                                    title="Editar cobro"
                                >
                                    <IconEdit size={20} aria-hidden />
                                </button>
                                <button
                                    type="button"
                                    aria-label="Eliminar cobro"
                                    onClick={() => handleDelete(payment)}
                                    className="simple-round simple-round--muted"
                                    title="Eliminar cobro"
                                >
                                    <IconTrash size={20} aria-hidden />
                                </button>
                            </div>
                        </div>
                    ))}
                </div>
            )}

            {boletaPaymentId ? (
                <BoletaHonorariosModal
                    paymentId={boletaPaymentId}
                    clientLabel={vocab.client}
                    onClose={() => setBoletaPaymentId(null)}
                    onSaved={(updated) => setPayments((prev) => prev.map((p) => (p.id === updated.id ? { ...p, ...updated } : p)))}
                />
            ) : null}

            {/* Create modal */}
            {showCreate && (
                <AgendaScrollModal
                    title="Registrar cobro"
                    titleId="pagos-create-title"
                    size="md"
                    onClose={() => setShowCreate(false)}
                    footer={(
                        <div className="modal-actions">
                            <button
                                type="button"
                                onClick={() => setShowCreate(false)}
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
                                {creating ? 'Guardando…' : 'Registrar'}
                            </button>
                        </div>
                    )}
                >
                    <div className="flex flex-col gap-4">
                            {/* Client */}
                            {clients.length > 0 && (
                                <div className="flex flex-col gap-1.5">
                                    <label className="text-xs font-medium text-(--fg-muted)">{vocab.Client}</label>
                                    <select aria-label={vocab.Client}
                                        value={form.clientId}
                                        onChange={(e) => setForm((p) => ({ ...p, clientId: e.target.value, appointmentId: '' }))}
                                        className="field-input"
                                    >
                                        <option value="">— Seleccionar —</option>
                                        {clients.map((c) => (
                                            <option key={c.id} value={c.id}>{c.firstName} {c.lastName ?? ''}</option>
                                        ))}
                                    </select>
                                </div>
                            )}

                            {/* Appointment (filtered by client) */}
                            {appointments.filter((a) => !form.clientId || a.clientId === form.clientId).length > 0 && (
                                <div className="flex flex-col gap-1.5">
                                    <label htmlFor="cobros-pagados-cita-opcional" className="text-xs font-medium text-(--fg-muted)">Cita (opcional)</label>
                                    <select id="cobros-pagados-cita-opcional"
                                        value={form.appointmentId}
                                        onChange={(e) => {
                                            const appt = appointments.find((a) => a.id === e.target.value);
                                            setForm((p) => ({
                                                ...p,
                                                appointmentId: e.target.value,
                                                amount: appt?.price ?? p.amount,
                                                clientId: appt?.clientId ?? p.clientId,
                                            }));
                                        }}
                                        className="field-input"
                                    >
                                        <option value="">— Sin cita asociada —</option>
                                        {appointments
                                            .filter((a) => !form.clientId || a.clientId === form.clientId)
                                            .map((a) => (
                                                <option key={a.id} value={a.id}>
                                                    {new Date(a.startsAt).toLocaleDateString('es-CL', { day: 'numeric', month: 'short' })}
                                                    {' — '}
                                                    {a.clientName ?? clientName(a.clientId ?? null) ?? vocab.Client}
                                                    {a.price ? ` ($${Number(a.price).toLocaleString('es-CL')})` : ''}
                                                </option>
                                            ))}
                                    </select>
                                </div>
                            )}

                            {/* Amount */}
                            <div className="flex flex-col gap-1.5">
                                <label htmlFor="cobros-pagados-monto-clp" className="text-xs font-medium text-(--fg-muted)">Monto (CLP) *</label>
                                <ClpInput id="cobros-pagados-monto-clp"
                                    placeholder="Ej: 50.000"
                                    value={form.amount}
                                    onValueChange={(amount) => setForm((p) => ({ ...p, amount }))}
                                    className="field-input"
                                />
                            </div>

                            {/* Method */}
                            <div className="flex flex-col gap-1.5">
                                <label className="text-xs font-medium text-(--fg-muted)">Método de pago</label>
                                <div className="grid grid-cols-2 gap-2">
                                    {(['transfer', 'cash', 'card', 'mercadopago'] as const).map((m) => (
                                        <button
                                            key={m}
                                            onClick={() => setForm((p) => ({ ...p, method: m }))}
                                            className={`py-2 px-3 rounded-button border text-xs transition-colors ${form.method === m ? 'border-(--accent) bg-[color-mix(in_srgb,var(--accent)_14%,var(--surface))] text-(--accent-ink) font-semibold' : 'border-(--border) bg-transparent text-(--fg-secondary) font-normal'}`}
                                        >
                                            {METHOD_LABELS[m]}
                                        </button>
                                    ))}
                                </div>
                            </div>

                            {/* Status */}
                            <div className="flex flex-col gap-1.5">
                                <label className="text-xs font-medium text-(--fg-muted)">Estado</label>
                                <div className="flex gap-2">
                                    {(['pending', 'paid'] as const).map((s) => (
                                        <PanelChoiceCard
                                            key={s}
                                            selected={form.status === s}
                                            onClick={() => setForm((p) => ({ ...p, status: s }))}
                                            className="flex-1 py-2 text-center text-sm"
                                        >
                                            {STATUS_LABELS[s]}
                                        </PanelChoiceCard>
                                    ))}
                                </div>
                            </div>

                            {/* Notes */}
                            <div className="flex flex-col gap-1.5">
                                <label htmlFor="cobros-pagados-nota-interna-opcional" className="text-xs font-medium text-(--fg-muted)">Nota interna (opcional)</label>
                                <input id="cobros-pagados-nota-interna-opcional"
                                    type="text"
                                    placeholder="Ej.: sesión 3, abono"
                                    value={form.notes}
                                    onChange={(e) => setForm((p) => ({ ...p, notes: e.target.value }))}
                                    className="field-input"
                                />
                            </div>

                            {createError && (
                                <p className="text-sm text-(--color-error)">{createError}</p>
                            )}
                    </div>
                </AgendaScrollModal>
            )}

            {/* Edit payment modal */}
            {editingPayment && (
                <AgendaScrollModal
                    title="Editar cobro"
                    titleId="pagos-edit-title"
                    size="md"
                    onClose={() => setEditingPayment(null)}
                    footer={(
                        <div className="modal-actions">
                            <button
                                type="button"
                                onClick={() => setEditingPayment(null)}
                                className="inline-flex items-center justify-center gap-2 border transition-colors hover:bg-(--bg-subtle) disabled:opacity-60 agenda-panel-btn-outline h-10 rounded-button px-4 text-sm font-medium"
                            >
                                Cancelar
                            </button>
                            <button
                                type="button"
                                onClick={() => void handleSaveEdit()}
                                disabled={editSaving || !editAmount || Number(editAmount) <= 0}
                                className="inline-flex items-center justify-center gap-2 disabled:opacity-60 agenda-panel-btn-accent h-10 rounded-button px-4 text-sm font-medium"
                            >
                                {editSaving && <IconLoader2 size={14} className="animate-spin" />}
                                {editSaving ? 'Guardando…' : 'Guardar cambios'}
                            </button>
                        </div>
                    )}
                >
                    <div className="flex flex-col gap-4">
                            <div className="flex flex-col gap-1.5">
                                <label htmlFor="cobros-pagados-monto-clp-2" className="text-xs font-medium text-(--fg-muted)">Monto (CLP) *</label>
                                <ClpInput id="cobros-pagados-monto-clp-2"
                                    value={editAmount}
                                    onValueChange={setEditAmount}
                                    className="field-input"
                                />
                            </div>
                            <div className="flex flex-col gap-1.5">
                                <label className="text-xs font-medium text-(--fg-muted)">Método</label>
                                <div className="grid grid-cols-2 gap-2">
                                    {(['transfer', 'cash', 'card', 'mercadopago'] as const).map((m) => (
                                        <button
                                            key={m}
                                            onClick={() => setEditMethod(m)}
                                            className={`py-2 px-3 rounded-button border text-xs transition-colors ${editMethod === m ? 'border-(--accent) bg-[color-mix(in_srgb,var(--accent)_14%,var(--surface))] text-(--accent-ink) font-semibold' : 'border-(--border) bg-transparent text-(--fg-secondary) font-normal'}`}
                                        >
                                            {METHOD_LABELS[m]}
                                        </button>
                                    ))}
                                </div>
                            </div>
                            <div className="flex flex-col gap-1.5">
                                <label htmlFor="cobros-pagados-nota-interna-opcional-2" className="text-xs font-medium text-(--fg-muted)">Nota interna (opcional)</label>
                                <input id="cobros-pagados-nota-interna-opcional-2"
                                    type="text"
                                    value={editNotes}
                                    onChange={(e) => setEditNotes(e.target.value)}
                                    placeholder="Ej.: sesión 3, abono"
                                    className="field-input"
                                />
                            </div>
                    </div>
                </AgendaScrollModal>
            )}

        </div>
    );
}
