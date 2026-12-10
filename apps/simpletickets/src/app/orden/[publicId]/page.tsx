'use client';

import Link from 'next/link';
import { useParams, useSearchParams } from 'next/navigation';
import { Suspense, useCallback, useEffect, useState } from 'react';
import {
    IconAlertCircle,
    IconArrowsExchange,
    IconCalendar,
    IconCheck,
    IconClock,
    IconDownload,
    IconMail,
    IconMapPin,
    IconRefresh,
    IconTicket,
} from '@tabler/icons-react';
import type { TicketOrderPublicView } from '@simple/types';
import { Header } from '@/components/layout/header';
import { Footer } from '@/components/layout/footer';
import { fetchPublicOrder, resendPublicOrderEmail, transferPublicTicket } from '@/lib/tickets-api';
import { formatClp, formatEventDate, orderStatusLabel } from '@/lib/format';

export default function PublicOrderPage() {
    return (
        <Suspense fallback={<div className="p-10 text-center text-sm text-(--fg-muted)">Cargando tus entradas…</div>}>
            <PublicOrderPageInner />
        </Suspense>
    );
}

function PublicOrderPageInner() {
    const params = useParams<{ publicId: string }>();
    const searchParams = useSearchParams();
    const publicId = params?.publicId ?? '';
    const token = searchParams.get('token');

    const [order, setOrder] = useState<TicketOrderPublicView | null>(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const [resending, setResending] = useState(false);
    const [resendMessage, setResendMessage] = useState<string | null>(null);
    const [transferringCode, setTransferringCode] = useState<string | null>(null);
    const [transferName, setTransferName] = useState('');
    const [transferEmail, setTransferEmail] = useState('');
    const [transferBusy, setTransferBusy] = useState(false);
    const [transferFeedback, setTransferFeedback] = useState<string | null>(null);

    const loadOrder = useCallback(async () => {
        if (!publicId) return;
        try {
            const data = await fetchPublicOrder(publicId, token);
            setOrder(data);
            setError(null);
        } catch (err) {
            setError(err instanceof Error ? err.message : 'No se pudo cargar tu orden.');
        } finally {
            setLoading(false);
        }
    }, [publicId, token]);

    useEffect(() => {
        void loadOrder();
    }, [loadOrder]);

    useEffect(() => {
        if (!order) return;
        if (order.status !== 'awaiting_payment' && order.status !== 'pending' && order.status !== 'payment_pending') {
            return;
        }
        const timer = setInterval(() => {
            void loadOrder();
        }, 4000);
        return () => clearInterval(timer);
    }, [order, loadOrder]);

    async function handleResend() {
        if (!order) return;
        setResending(true);
        setResendMessage(null);
        try {
            const res = await resendPublicOrderEmail(order.publicId, token);
            setResendMessage(
                res.deliveryStatus === 'sent'
                    ? 'Correo reenviado correctamente.'
                    : 'Envío registrado (revisa tu carpeta de spam o configuración SMTP).',
            );
        } catch (err) {
            setResendMessage(err instanceof Error ? err.message : 'No pudimos reenviar el correo.');
        } finally {
            setResending(false);
        }
    }

    async function handleTransferSubmit(e: React.FormEvent, ticketCode: string) {
        e.preventDefault();
        if (!order || !transferName.trim() || !transferEmail.trim()) return;
        setTransferBusy(true);
        setTransferFeedback(null);
        try {
            const res = await transferPublicTicket(order.publicId, ticketCode, {
                toName: transferName.trim(),
                toEmail: transferEmail.trim(),
                token,
            });
            setTransferFeedback(`Entrada ${res.ticketCode} transferida a ${res.recipientEmail}. Se generó un nuevo QR y se envió por correo.`);
            setTransferringCode(null);
            setTransferName('');
            setTransferEmail('');
            await loadOrder();
        } catch (err) {
            setTransferFeedback(err instanceof Error ? err.message : 'No pudimos transferir la entrada.');
        } finally {
            setTransferBusy(false);
        }
    }

    return (
        <>
            <Header variant="site" />
            <main className="flex-1">
                <div className="mx-auto max-w-3xl px-4 py-10 sm:px-6">
                    {loading ? (
                        <div className="rounded-2xl border border-(--border) bg-(--surface) p-10 text-center text-sm text-(--fg-muted)">
                            Cargando tus entradas…
                        </div>
                    ) : error || !order ? (
                        <div className="rounded-2xl border border-(--color-error-border) bg-(--color-error-bg) p-6 text-sm text-(--color-error-text)">
                            <div className="flex items-center gap-2 font-semibold">
                                <IconAlertCircle size={18} />
                                <span>No pudimos abrir esta orden</span>
                            </div>
                            <p className="mt-1">{error ?? 'Verifica el enlace recibido en tu correo.'}</p>
                        </div>
                    ) : (
                        <div className="space-y-6">
                            {/* Status banner */}
                            <div className="rounded-2xl border border-(--border) bg-(--surface) p-6">
                                <div className="flex flex-wrap items-center justify-between gap-3">
                                    <div>
                                        <p className="text-xs font-semibold uppercase tracking-wide text-(--fg-muted)">
                                            Orden {order.publicId}
                                        </p>
                                        <h1 className="mt-1 text-2xl font-semibold text-(--fg)">{order.event.title}</h1>
                                    </div>
                                    <span
                                        className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold ${
                                            order.status === 'paid'
                                                ? 'bg-(--color-success-bg) text-(--color-success-text)'
                                                : order.status === 'refunded' || order.status === 'cancelled' || order.status === 'expired'
                                                    ? 'bg-(--color-error-bg) text-(--color-error-text)'
                                                    : 'bg-(--color-warning-bg) text-(--color-warning-text)'
                                        }`}
                                    >
                                        {order.status === 'paid' ? <IconCheck size={14} /> : <IconClock size={14} />}
                                        {orderStatusLabel(order.status)}
                                    </span>
                                </div>

                                <div className="mt-4 grid gap-2 text-sm text-(--fg-secondary) sm:grid-cols-2">
                                    <div className="flex items-center gap-2">
                                        <IconCalendar size={16} className="text-(--accent)" />
                                        <span>{formatEventDate(order.event.startsAt, order.event.timezone)}</span>
                                    </div>
                                    <div className="flex items-center gap-2">
                                        <IconMapPin size={16} className="text-(--accent)" />
                                        <span>{order.event.venueName}</span>
                                    </div>
                                </div>

                                <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-(--border) pt-4 text-xs text-(--fg-muted)">
                                    <span>
                                        Comprador: <strong className="text-(--fg)">{order.buyerName}</strong> · Total:{' '}
                                        <strong className="text-(--fg)">
                                            {order.total === 0 ? 'Gratis' : formatClp(order.total)}
                                        </strong>{' '}
                                        (Comisión SimpleTickets: $0)
                                    </span>
                                    {order.status === 'paid' ? (
                                        <button
                                            type="button"
                                            disabled={resending}
                                            onClick={handleResend}
                                            className="inline-flex items-center gap-1.5 rounded-lg border border-(--border) px-3 py-1.5 font-medium text-(--fg) hover:border-(--border-strong) disabled:opacity-50"
                                        >
                                            <IconMail size={14} />
                                            {resending ? 'Enviando…' : 'Reenviar por correo'}
                                        </button>
                                    ) : (
                                        <button
                                            type="button"
                                            onClick={() => void loadOrder()}
                                            className="inline-flex items-center gap-1.5 rounded-lg border border-(--border) px-3 py-1.5 font-medium text-(--fg)"
                                        >
                                            <IconRefresh size={14} />
                                            Actualizar estado
                                        </button>
                                    )}
                                </div>
                                {resendMessage ? (
                                    <p className="mt-2 text-xs font-medium text-(--accent)">{resendMessage}</p>
                                ) : null}
                                {transferFeedback ? (
                                    <p className="mt-2 text-xs font-medium text-(--accent)">{transferFeedback}</p>
                                ) : null}
                            </div>

                            {/* Waiting payment notice */}
                            {(order.status === 'awaiting_payment' || order.status === 'payment_pending' || order.status === 'pending') ? (
                                order.paymentMethod === 'bank_transfer' ? (
                                    <div className="rounded-2xl border border-(--accent-border) bg-(--accent-soft) p-5 space-y-3 text-sm text-(--fg)">
                                        <p className="font-semibold">
                                            Reserva por transferencia bancaria pendiente de confirmación
                                        </p>
                                        <p className="text-xs leading-relaxed text-(--fg-secondary)">
                                            Transfiere <strong className="text-(--fg)">{formatClp(order.total)}</strong> indicando el código{' '}
                                            <code className="rounded bg-(--surface) px-1.5 py-0.5 font-mono font-semibold text-(--fg)">
                                                {order.publicId}
                                            </code>{' '}
                                            en el asunto. En cuanto el organizador confirme la transferencia, tus códigos QR aparecerán aquí y llegarán a tu correo.
                                        </p>
                                        {order.bankTransferInstructions ? (
                                            <pre className="whitespace-pre-wrap rounded-xl border border-(--border) bg-(--surface) p-3.5 font-sans text-xs leading-relaxed text-(--fg-secondary)">
                                                {order.bankTransferInstructions}
                                            </pre>
                                        ) : null}
                                    </div>
                                ) : (
                                    <div className="rounded-2xl border border-(--color-warning-border) bg-(--color-warning-bg) p-5 text-sm text-(--color-warning-text)">
                                        Estamos esperando la confirmación oficial de la pasarela de pago. Esta página se actualizará automáticamente en cuanto se apruebe la transacción.
                                    </div>
                                )
                            ) : null}

                            {/* Issued QR tickets */}
                            {order.tickets.length > 0 ? (
                                <div className="space-y-4">
                                    <h2 className="text-base font-semibold text-(--fg)">
                                        Tus entradas digitales ({order.tickets.length})
                                    </h2>
                                    {order.tickets.map((ticket) => {
                                        const pdfUrl = `/api/public/tickets/orders/${encodeURIComponent(order.publicId)}/tickets/${encodeURIComponent(ticket.code)}/pdf${token ? `?token=${encodeURIComponent(token)}` : ''}`;
                                        return (
                                            <div
                                                key={ticket.code}
                                                className="flex flex-col items-center justify-between gap-5 rounded-2xl border border-(--border) bg-(--surface) p-5 sm:flex-row"
                                            >
                                                <div className="w-full space-y-2 sm:w-auto">
                                                    <div className="flex items-center gap-2">
                                                        <IconTicket size={16} className="text-(--accent)" />
                                                        <span className="text-sm font-semibold text-(--fg)">
                                                            {ticket.ticketTypeName}
                                                        </span>
                                                        <span className="rounded-full border border-(--border) px-2 py-0.5 text-[11px] font-medium text-(--fg-secondary)">
                                                            {ticket.status === 'used'
                                                                ? 'Utilizada'
                                                                : ticket.status === 'voided' || ticket.status === 'refunded'
                                                                    ? 'Anulada'
                                                                    : 'Válida'}
                                                        </span>
                                                    </div>
                                                    <p className="text-xs text-(--fg-muted)">
                                                        Asistente: <strong className="text-(--fg)">{ticket.attendeeName}</strong>
                                                        {ticket.attendeeEmail ? ` (${ticket.attendeeEmail})` : ''}
                                                    </p>
                                                    {ticket.seatLabel ? (
                                                        <p className="text-xs font-semibold text-(--accent)">
                                                            Asiento asignado: {ticket.seatLabel}
                                                        </p>
                                                    ) : null}
                                                    <p className="font-mono text-xs text-(--fg-secondary)">Código: {ticket.code}</p>
                                                    {order.status === 'paid' ? (
                                                        <div className="mt-2 flex flex-wrap gap-2">
                                                            <a
                                                                href={pdfUrl}
                                                                className="inline-flex items-center gap-1.5 rounded-lg bg-(--fg) px-3.5 py-2 text-xs font-semibold text-(--bg) hover:opacity-90"
                                                            >
                                                                <IconDownload size={14} />
                                                                Descargar PDF
                                                            </a>
                                                            {ticket.status === 'valid' ? (
                                                                <button
                                                                    type="button"
                                                                    onClick={() => {
                                                                        setTransferringCode(transferringCode === ticket.code ? null : ticket.code);
                                                                        setTransferFeedback(null);
                                                                    }}
                                                                    className="inline-flex items-center gap-1.5 rounded-lg border border-(--border) px-3 py-2 text-xs font-semibold text-(--fg) hover:border-(--border-strong)"
                                                                >
                                                                    <IconArrowsExchange size={14} />
                                                                    Transferir
                                                                </button>
                                                            ) : null}
                                                        </div>
                                                    ) : null}
                                                    {transferringCode === ticket.code ? (
                                                        <form
                                                            onSubmit={(e) => void handleTransferSubmit(e, ticket.code)}
                                                            className="mt-3 space-y-2 rounded-xl border border-(--border) bg-(--bg-subtle) p-3"
                                                        >
                                                            <p className="text-[11px] font-medium text-(--fg-secondary)">
                                                                Al transferir, el código QR anterior se invalidará al instante y enviaremos uno nuevo al destinatario.
                                                            </p>
                                                            <input
                                                                type="text"
                                                                required
                                                                value={transferName}
                                                                onChange={(e) => setTransferName(e.target.value)}
                                                                placeholder="Nombre del nuevo asistente"
                                                                className="form-input h-9 w-full rounded-[8px] border border-(--border) bg-(--surface) px-2.5 text-xs"
                                                            />
                                                            <input
                                                                type="email"
                                                                required
                                                                value={transferEmail}
                                                                onChange={(e) => setTransferEmail(e.target.value)}
                                                                placeholder="Correo del destinatario"
                                                                className="form-input h-9 w-full rounded-[8px] border border-(--border) bg-(--surface) px-2.5 text-xs"
                                                            />
                                                            <button
                                                                type="submit"
                                                                disabled={transferBusy}
                                                                className="h-9 rounded-[8px] bg-(--accent) px-3 text-xs font-semibold text-(--accent-contrast) disabled:opacity-50"
                                                            >
                                                                {transferBusy ? 'Transfiriendo…' : 'Confirmar transferencia'}
                                                            </button>
                                                        </form>
                                                    ) : null}
                                                </div>

                                                {ticket.qrDataUrl ? (
                                                    <div className="shrink-0 rounded-xl border border-(--border) bg-white p-2.5">
                                                        <img
                                                            src={ticket.qrDataUrl}
                                                            alt={`QR entrada ${ticket.code}`}
                                                            className="h-40 w-40"
                                                        />
                                                    </div>
                                                ) : null}
                                            </div>
                                        );
                                    })}
                                </div>
                            ) : null}

                            <div className="text-center">
                                <Link
                                    href={`/evento/${encodeURIComponent(order.event.slug)}`}
                                    className="text-xs font-medium text-(--fg-muted) underline hover:text-(--fg)"
                                >
                                    Volver a la página del evento
                                </Link>
                            </div>
                        </div>
                    )}
                </div>
            </main>
            <Footer />
        </>
    );
}
