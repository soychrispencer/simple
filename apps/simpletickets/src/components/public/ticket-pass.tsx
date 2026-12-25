'use client';

import { useEffect, useState } from 'react';
import { IconArrowsExchange, IconAward, IconDownload, IconMaximize, IconRefresh, IconX } from '@tabler/icons-react';
import type { TicketOrderPublicView } from '@simple/types';
import { buildDynamicPayload, msToNextStep, qrDataUrl } from '@/lib/dynamic-qr';
import { formatClp, formatEventDate, formatShortDate } from '@/lib/format';

export type PassTicket = TicketOrderPublicView['tickets'][number];

/** QR fijo o que cambia solo cada 20 segundos, calculado en el teléfono sin conexión. */
function LiveQr({ ticket, className }: { ticket: PassTicket; className: string }) {
    const [src, setSrc] = useState<string | null>(ticket.qrDataUrl ?? null);
    const { code, dynamicKey } = ticket;
    useEffect(() => {
        if (!dynamicKey) return;
        let active = true;
        let timer: ReturnType<typeof setTimeout>;
        const refresh = async () => {
            const url = await qrDataUrl(await buildDynamicPayload(code, dynamicKey));
            if (!active) return;
            setSrc(url);
            timer = setTimeout(() => void refresh(), msToNextStep() + 50);
        };
        const onVisible = () => {
            // Al volver a la app el teléfono pudo haber congelado el temporizador.
            if (document.visibilityState !== 'visible') return;
            clearTimeout(timer);
            void refresh();
        };
        void refresh();
        document.addEventListener('visibilitychange', onVisible);
        return () => { active = false; clearTimeout(timer); document.removeEventListener('visibilitychange', onVisible); };
    }, [code, dynamicKey]);
    if (!src) return <div className={`${className} animate-pulse rounded-lg bg-black/5`} />;
    return (
        <div>
            <img src={src} alt={`Código QR de la entrada ${code}`} className={className} />
            {dynamicKey ? <div className="ticket-live-bar mt-2" /> : null}
        </div>
    );
}

function FullScreenPass({ ticket, event, onClose }: { ticket: PassTicket; event: TicketOrderPublicView['event']; onClose: () => void }) {
    useEffect(() => {
        let lock: { release: () => Promise<void> } | null = null;
        const nav = navigator as Navigator & { wakeLock?: { request: (type: 'screen') => Promise<{ release: () => Promise<void> }> } };
        void nav.wakeLock?.request('screen').then((l) => { lock = l; }).catch(() => {});
        const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
        window.addEventListener('keydown', onKey);
        return () => { void lock?.release().catch(() => {}); window.removeEventListener('keydown', onKey); };
    }, [onClose]);
    return (
        <div role="dialog" aria-modal="true" aria-label={`Entrada ${ticket.code}`} className="fixed inset-0 z-[100] flex flex-col items-center justify-center gap-5 bg-white p-6 text-center text-black">
            <button type="button" autoFocus onClick={onClose} aria-label="Cerrar" className="absolute right-4 top-4 flex h-11 w-11 items-center justify-center rounded-button border border-black/15"><IconX size={20} /></button>
            <p className="text-lg font-semibold">{event.title}</p>
            <LiveQr ticket={ticket} className="aspect-square w-[min(78vw,55dvh)]" />
            <div>
                <p className="text-base font-semibold">{ticket.attendeeName}</p>
                <p className="text-sm">{ticket.ticketTypeName}{ticket.seatLabel ? `, ${ticket.seatLabel}` : ''}</p>
                <p className="mt-1 font-mono text-sm">{ticket.code}</p>
            </div>
            <p className="text-sm text-black/60">Sube el brillo de la pantalla para que se lea más rápido.</p>
        </div>
    );
}

const STATUS: Record<string, string> = { valid: 'Válida', used: 'Utilizada', voided: 'Anulada', refunded: 'Devuelta', transferred: 'Transferida' };

export function TicketPass({ ticket, event, qrReleaseAt, pdfUrl, certificateUrl, canTransfer, onTransfer, children }: {
    ticket: PassTicket;
    event: TicketOrderPublicView['event'];
    qrReleaseAt?: string | null;
    pdfUrl: string;
    certificateUrl: string | null;
    canTransfer: boolean;
    onTransfer: (input: { toName: string; toEmail: string }) => Promise<void>;
    children?: React.ReactNode;
}) {
    const [full, setFull] = useState(false);
    const [open, setOpen] = useState(false);
    const [form, setForm] = useState({ toName: '', toEmail: '' });
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const status = ticket.transferredTo ? 'transferred' : ticket.status ?? 'valid';
    const hasQr = Boolean(ticket.qrDataUrl || ticket.dynamicKey) && (status === 'valid' || status === 'used');
    const owned = !ticket.transferredTo;

    async function transfer(e: React.FormEvent) {
        e.preventDefault();
        setBusy(true);
        setError(null);
        try {
            await onTransfer({ toName: form.toName.trim(), toEmail: form.toEmail.trim() });
            setOpen(false);
        } catch (err) {
            setError(err instanceof Error ? err.message : 'No pudimos transferir la entrada.');
        } finally {
            setBusy(false);
        }
    }

    return (
        <article className="simple-card overflow-hidden">
            <div className="flex flex-col gap-5 p-5 sm:flex-row sm:items-start sm:justify-between">
                <div className="min-w-0 flex-1 space-y-2">
                    <div className="flex flex-wrap items-center gap-2">
                        <h3 className="text-xl font-semibold tracking-tight">{ticket.ticketTypeName}</h3>
                        <span className={status === 'valid' ? 'simple-tag simple-tag--ink' : 'simple-tag'}>{ticket.resale ? 'En reventa' : STATUS[status]}</span>
                    </div>
                    <p className="text-(--fg-muted)">{ticket.transferredTo ? `Ahora es de ${ticket.transferredTo}` : ticket.attendeeName}</p>
                    {ticket.seatLabel ? <p className="text-sm font-semibold">Butaca {ticket.seatLabel}</p> : null}
                    <p className="font-mono text-sm text-(--fg-muted)">{ticket.code}</p>
                    {ticket.walletBalance != null && owned ? <p className="tabular-nums text-sm text-(--fg)">Saldo para consumir: <strong>{formatClp(ticket.walletBalance)}</strong></p> : null}
                    <div className="flex flex-wrap gap-2 pt-1">
                        {hasQr ? <button type="button" className="simple-chip simple-chip--soft" onClick={() => setFull(true)}><IconMaximize size={18} />Ver en grande</button> : null}
                        {hasQr && !ticket.dynamicKey ? <a className="simple-chip simple-chip--soft" href={pdfUrl}><IconDownload size={18} />PDF</a> : null}
                        {canTransfer && status === 'valid' && !ticket.resale ? <button type="button" className="simple-chip simple-chip--soft" aria-expanded={open} onClick={() => setOpen(!open)}><IconArrowsExchange size={18} />Transferir</button> : null}
                        {certificateUrl && status === 'used' ? <a className="simple-chip simple-chip--soft" href={certificateUrl}><IconAward size={18} />Certificado</a> : null}
                    </div>
                    {children}
                    {open ? (
                        <form onSubmit={transfer} className="rounded-(--radius-small) bg-(--bg-subtle) p-4 mt-2 space-y-2">
                            <p className="mt-1 text-sm text-(--fg-muted)">Tu código dejará de servir y la otra persona recibirá uno nuevo por correo.</p>
                            <input required minLength={2} aria-label="Nombre de quien recibe" placeholder="Nombre de quien recibe" className="form-input" value={form.toName} onChange={(e) => setForm({ ...form, toName: e.target.value })} />
                            <input required type="email" aria-label="Correo de quien recibe" placeholder="Correo de quien recibe" className="form-input" value={form.toEmail} onChange={(e) => setForm({ ...form, toEmail: e.target.value })} />
                            {error ? <p role="alert" className="simple-notice simple-notice--error">{error}</p> : null}
                            <button type="submit" disabled={busy} className="simple-chip simple-chip--ink w-full">{busy ? 'Transfiriendo…' : 'Transferir entrada'}</button>
                        </form>
                    ) : null}
                </div>
                {hasQr ? (
                    <div className="mx-auto shrink-0 rounded-(--radius-small) bg-white p-3 sm:mx-0">
                        <LiveQr ticket={ticket} className="h-44 w-44" />
                        {ticket.dynamicKey ? <p className="mt-1.5 flex max-w-44 items-center gap-1 text-sm text-black/60"><IconRefresh size={12} className="shrink-0" />Cambia solo: una captura no sirve</p> : null}
                    </div>
                ) : qrReleaseAt && owned && status === 'valid' && !ticket.resale ? (
                    <div className="rounded-(--radius-small) bg-(--bg-subtle) p-4 mx-auto max-w-52 shrink-0 text-center text-sm text-(--fg-muted) sm:mx-0">Tu código QR aparecerá aquí el {formatShortDate(qrReleaseAt, event.timezone)}. Te avisaremos por correo.</div>
                ) : null}
            </div>
            {full ? <FullScreenPass ticket={ticket} event={event} onClose={() => setFull(false)} /> : null}
        </article>
    );
}

export function EventStrip({ event }: { event: TicketOrderPublicView['event'] }) {
    return (
        <div className="grid grid-cols-1 gap-1 text-(--fg-muted) sm:grid-cols-2">
            <p>{formatEventDate(event.startsAt, event.timezone)}</p>
            <p>{event.venueName}{event.venueAddress ? `, ${event.venueAddress}` : ''}</p>
        </div>
    );
}
