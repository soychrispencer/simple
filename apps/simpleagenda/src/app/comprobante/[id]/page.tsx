'use client';

import { useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import { IconAlertCircle, IconLoader2, IconPrinter } from '@tabler/icons-react';
import { API_BASE } from '@simple/config';

type ReceiptPayment = {
    amount: string;
    method: string | null;
    paidAt: string | null;
    isDeposit: boolean;
};

type ReceiptData = {
    id: string;
    clientName: string;
    clientRut: string | null;
    professionalName: string;
    professionalProfession: string | null;
    professionalRut: string | null;
    professionalRegistry: string | null;
    professionalAddress: string | null;
    professionalSlug: string;
    serviceName: string;
    startsAt: string;
    endsAt: string;
    durationMinutes: number;
    modality: string;
    location: string | null;
    price: string | null;
    currency: string;
    paymentStatus: string;
    status: string;
    timezone: string;
    payments?: ReceiptPayment[];
    paidTotal?: number;
    depositAmount?: string | null;
};

const PAYMENT_LABELS: Record<string, string> = {
    paid: 'Pagada',
    partial: 'Abono pagado, falta el saldo',
    pending: 'Pendiente de pago',
    not_required: 'Sin pago registrado',
    refunded: 'Reembolsada',
    waived: 'Sin cobro',
};

const METHOD_LABELS: Record<string, string> = {
    transfer: 'Transferencia',
    cash: 'Efectivo',
    card: 'Tarjeta',
    mercadopago: 'Mercado Pago',
    link: 'Link de pago',
    other: 'Otro',
};

function money(value: number | string | null | undefined, currency: string): string {
    const amount = Number(value);
    if (!Number.isFinite(amount)) return '—';
    return new Intl.NumberFormat('es-CL', { style: 'currency', currency: currency || 'CLP', maximumFractionDigits: 0 }).format(amount);
}

/** 12345678-9 → 12.345.678-9, como se escribe en documentos. */
function rutWithDots(rut: string | null | undefined): string | null {
    if (!rut) return null;
    const match = /^(\d{1,9})-([\dkK])$/.exec(rut.replace(/\./g, '').trim());
    if (!match) return rut;
    return `${match[1].replace(/\B(?=(\d{3})+(?!\d))/g, '.')}-${match[2].toUpperCase()}`;
}

function inZone(iso: string, timezone: string, options: Intl.DateTimeFormatOptions): string {
    try {
        return new Intl.DateTimeFormat('es-CL', { timeZone: timezone, ...options }).format(new Date(iso));
    } catch {
        return new Intl.DateTimeFormat('es-CL', options).format(new Date(iso));
    }
}

/**
 * Comprobante de atención y pago: respaldo para pedir reembolso a la Isapre o a un
 * seguro. Se abre con el enlace de la cita (lo comparte el profesional o llega por correo).
 */
export default function ComprobantePage() {
    const { id } = useParams<{ id: string }>();
    const [receipt, setReceipt] = useState<ReceiptData | null>(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');

    useEffect(() => {
        if (!id) return;
        let active = true;
        fetch(`${API_BASE}/api/public/agenda/appointments/${encodeURIComponent(id)}/receipt`)
            .then((res) => res.json())
            .then((data: { ok: boolean; receipt?: ReceiptData; error?: string }) => {
                if (!active) return;
                if (!data.ok || !data.receipt) {
                    setError(data.error ?? 'Comprobante no encontrado.');
                    return;
                }
                setReceipt(data.receipt);
            })
            .catch(() => {
                if (active) setError('No pudimos cargar el comprobante.');
            })
            .finally(() => {
                if (active) setLoading(false);
            });
        return () => { active = false; };
    }, [id]);

    if (loading) {
        return (
            <div className="flex min-h-[60vh] items-center justify-center gap-2 text-sm" style={{ color: 'var(--fg-muted)' }}>
                <IconLoader2 size={16} className="animate-spin" /> Cargando comprobante…
            </div>
        );
    }

    if (error || !receipt) {
        return (
            <div className="mx-auto flex min-h-[60vh] max-w-md flex-col items-center justify-center gap-3 px-6 text-center">
                <IconAlertCircle size={28} style={{ color: 'var(--fg-muted)' }} />
                <p className="text-sm" style={{ color: 'var(--fg)' }}>{error || 'Comprobante no disponible.'}</p>
            </div>
        );
    }

    const tz = receipt.timezone || 'America/Santiago';
    const day = inZone(receipt.startsAt, tz, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
    const from = inZone(receipt.startsAt, tz, { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
    const to = inZone(receipt.endsAt, tz, { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
    const payments = receipt.payments ?? [];
    const paidTotal = receipt.paidTotal ?? 0;
    const price = Number(receipt.price ?? 0);
    const pending = price > 0 ? Math.max(0, price - paidTotal) : 0;
    const modality = receipt.modality === 'online' ? 'Online (videollamada)' : (receipt.location || 'Presencial');
    const cancelled = receipt.status === 'cancelled';
    const professionalRut = rutWithDots(receipt.professionalRut);
    const clientRut = rutWithDots(receipt.clientRut);

    const row = (label: string, value: string | null | undefined) => (
        <div className="flex justify-between gap-4 py-1.5 text-sm">
            <dt style={{ color: '#475569' }}>{label}</dt>
            <dd className="text-right font-medium" style={{ color: '#0f172a' }}>{value || '—'}</dd>
        </div>
    );

    return (
        <div className="receipt-root min-h-screen py-6 md:py-10" style={{ background: 'var(--bg-subtle)' }}>
            <style>{`
                @page { size: A4; margin: 18mm; }
                @media print {
                    body > *:not(:has(.receipt-root)) { display: none !important; }
                    :has(> main > .receipt-root) > :not(main) { display: none !important; }
                    main:has(> .receipt-root) { padding: 0 !important; margin: 0 !important; }
                    .receipt-root { background: #fff !important; padding: 0 !important; min-height: 0 !important; }
                    .receipt-tools { display: none !important; }
                    .receipt-sheet { box-shadow: none !important; border: 0 !important; margin: 0 !important; max-width: none !important; padding: 0 !important; }
                }
            `}</style>

            <div className="receipt-tools mx-auto mb-5 flex max-w-3xl flex-wrap items-center justify-between gap-3 rounded-2xl border p-4" style={{ borderColor: 'var(--border)', background: 'var(--surface)' }}>
                <div>
                    <p className="text-sm font-semibold" style={{ color: 'var(--fg)' }}>Comprobante para reembolso</p>
                    <p className="text-xs" style={{ color: 'var(--fg-muted)' }}>Imprímelo o guárdalo como PDF para pedir el reembolso a tu Isapre o seguro.</p>
                </div>
                <button
                    type="button"
                    onClick={() => window.print()}
                    className="inline-flex items-center gap-2 rounded-button px-4 h-10 text-sm font-medium"
                    style={{ background: 'var(--accent)', color: 'var(--accent-contrast)' }}
                >
                    <IconPrinter size={16} /> Imprimir o guardar PDF
                </button>
            </div>

            <article className="receipt-sheet mx-auto max-w-3xl rounded-2xl border bg-white p-8 shadow-sm md:p-12" style={{ borderColor: '#e2e8f0', color: '#0f172a' }}>
                <header className="flex flex-wrap items-start justify-between gap-4 border-b pb-5" style={{ borderColor: '#e2e8f0' }}>
                    <div>
                        <h1 className="text-xl font-bold">{receipt.professionalName}</h1>
                        {receipt.professionalProfession ? <p className="text-sm" style={{ color: '#475569' }}>{receipt.professionalProfession}</p> : null}
                        <p className="mt-1 text-xs" style={{ color: '#475569' }}>
                            {[
                                professionalRut ? `RUT ${professionalRut}` : null,
                                receipt.professionalRegistry ? `Registro Superintendencia de Salud N° ${receipt.professionalRegistry}` : null,
                            ].filter(Boolean).join(' · ')}
                        </p>
                        {receipt.professionalAddress ? <p className="text-xs" style={{ color: '#475569' }}>{receipt.professionalAddress}</p> : null}
                    </div>
                    <div className="text-right text-xs" style={{ color: '#475569' }}>
                        <p>Comprobante N.º</p>
                        <p className="font-mono text-sm font-semibold" style={{ color: '#0f172a' }}>{receipt.id.slice(0, 8).toUpperCase()}</p>
                    </div>
                </header>

                <h2 className="mt-6 text-center text-lg font-bold tracking-wide">COMPROBANTE DE ATENCIÓN Y PAGO</h2>
                {cancelled ? (
                    <p className="mt-2 text-center text-sm font-semibold" style={{ color: '#b91c1c' }}>Esta cita fue cancelada.</p>
                ) : null}

                <section className="mt-6 grid gap-6 md:grid-cols-2">
                    <div>
                        <h3 className="mb-1 text-xs font-semibold uppercase tracking-wide" style={{ color: '#64748b' }}>Paciente</h3>
                        <dl>
                            {row('Nombre', receipt.clientName)}
                            {row('RUT', clientRut)}
                        </dl>
                    </div>
                    <div>
                        <h3 className="mb-1 text-xs font-semibold uppercase tracking-wide" style={{ color: '#64748b' }}>Atención</h3>
                        <dl>
                            {row('Prestación', receipt.serviceName)}
                            {row('Fecha', day)}
                            {row('Hora', `${from} a ${to} (${receipt.durationMinutes} min)`)}
                            {row('Modalidad', modality)}
                        </dl>
                    </div>
                </section>

                <section className="mt-6">
                    <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide" style={{ color: '#64748b' }}>Pagos</h3>
                    {payments.length > 0 ? (
                        <table className="w-full text-sm">
                            <thead>
                                <tr className="border-b text-left text-xs" style={{ borderColor: '#e2e8f0', color: '#64748b' }}>
                                    <th className="py-1.5 font-medium">Fecha</th>
                                    <th className="py-1.5 font-medium">Medio de pago</th>
                                    <th className="py-1.5 text-right font-medium">Monto</th>
                                </tr>
                            </thead>
                            <tbody>
                                {payments.map((payment, index) => (
                                    <tr key={index} className="border-b" style={{ borderColor: '#f1f5f9' }}>
                                        <td className="py-1.5">{payment.paidAt ? inZone(payment.paidAt, tz, { day: 'numeric', month: 'short', year: 'numeric' }) : '—'}</td>
                                        <td className="py-1.5">
                                            {METHOD_LABELS[payment.method ?? ''] ?? payment.method ?? '—'}
                                            {payment.isDeposit ? ' (abono)' : ''}
                                        </td>
                                        <td className="py-1.5 text-right">{money(payment.amount, receipt.currency)}</td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    ) : (
                        <p className="text-sm" style={{ color: '#475569' }}>No hay pagos registrados para esta atención.</p>
                    )}
                    <dl className="mt-3 ml-auto max-w-xs">
                        {row('Valor de la atención', price > 0 ? money(price, receipt.currency) : '—')}
                        {row('Total pagado', money(paidTotal, receipt.currency))}
                        {pending > 0 && receipt.paymentStatus !== 'waived' ? row('Saldo pendiente', money(pending, receipt.currency)) : null}
                        {row('Estado', PAYMENT_LABELS[receipt.paymentStatus] ?? receipt.paymentStatus)}
                    </dl>
                </section>

                <div className="mt-14 flex justify-center">
                    <div className="w-64 border-t pt-2 text-center text-sm" style={{ borderColor: '#94a3b8' }}>
                        <p className="font-semibold">{receipt.professionalName}</p>
                        {professionalRut ? <p className="text-xs" style={{ color: '#475569' }}>RUT {professionalRut}</p> : null}
                    </div>
                </div>

                <p className="mt-10 text-[11px] leading-relaxed" style={{ color: '#64748b' }}>
                    Documento de respaldo emitido a través de SimpleAgenda para solicitar reembolso. No reemplaza la boleta de honorarios ni otro documento tributario del SII: si tu Isapre o seguro la pide, solicítala al profesional.
                </p>
            </article>
        </div>
    );
}
