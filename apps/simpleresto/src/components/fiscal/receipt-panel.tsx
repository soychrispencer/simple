'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { IconExternalLink, IconMail } from '@tabler/icons-react';
import { PanelButton, PanelNotice, PanelScrollModal, useToast } from '@simple/ui/panel';
import { TableQr } from '@/components/tables/table-qr';
import { restoFiscalApi, type RestoFiscalDocument, type RestoLocation, type RestoPayment } from '@/lib/resto-api';

export type PaymentWithReceipt = Pick<RestoPayment, 'id' | 'fiscal'>;

const KIND = { receipt: 'Boleta', credit_note: 'Nota de crédito' } as const;

/** Cómo va la boleta, en una etiqueta. null = no hay nada que mostrar. */
export function receiptTag(documents: RestoFiscalDocument[]): { label: string; tone: string } | null {
    const document = [...documents].reverse().find((item) => item.status !== 'cancelled');
    if (!document) return null;
    const name = KIND[document.kind];
    if (document.status === 'failed' || document.status === 'rejected') return { label: `${name} con problema`, tone: 'danger' };
    if (document.status === 'pending') return { label: `${name} en camino`, tone: 'info' };
    return { label: `${name} ${document.folio}`, tone: 'muted' };
}

/** Boleta de un cobro: emitirla, mostrarla en QR, abrir el PDF, enviarla o resolver un problema. */
export function ReceiptPanel({ location, payment, onChange }: { location: RestoLocation; payment: PaymentWithReceipt; onChange: (payment: RestoPayment) => void }) {
    const { toast } = useToast();
    const [origin, setOrigin] = useState('');
    const [email, setEmail] = useState('');
    const [busy, setBusy] = useState<'issue' | 'email' | null>(null);
    const [error, setError] = useState<string | null>(null);
    useEffect(() => setOrigin(window.location.origin), []);

    const documents = payment.fiscal.filter((item) => item.status !== 'cancelled');
    const receipt = documents.find((item) => item.kind === 'receipt');
    const problem = documents.find((item) => item.status === 'failed' || item.status === 'rejected');
    const note = documents.find((item) => item.kind === 'credit_note');

    async function run(action: () => ReturnType<typeof restoFiscalApi.issue>) {
        setBusy('issue');
        setError(null);
        const result = await action();
        setBusy(null);
        if (result.ok) onChange(result.data);
        else setError(result.error.message);
    }

    async function send(event: FormEvent) {
        event.preventDefault();
        if (busy || !email.trim()) return;
        setBusy('email');
        setError(null);
        const result = await restoFiscalApi.email(location.id, payment.id, email.trim());
        setBusy(null);
        if (!result.ok) {
            setError(result.error.message);
            return;
        }
        setEmail('');
        toast('Boleta enviada.', 'success');
    }

    if (documents.length === 0) {
        return (
            <div className="grid gap-3">
                {error ? <PanelNotice tone="error">{error}</PanelNotice> : null}
                <PanelButton variant="secondary" className="h-11 w-full" loading={busy === 'issue'} onClick={() => void run(() => restoFiscalApi.issue(location.id, payment.id))}>Emitir boleta</PanelButton>
            </div>
        );
    }

    return (
        <div className="grid gap-4">
            {problem ? (
                <PanelNotice tone="error">
                    <p className="font-semibold">{problem.status === 'rejected' ? `El SII rechazó la ${KIND[problem.kind].toLowerCase()}` : `La ${KIND[problem.kind].toLowerCase()} no se emitió`}</p>
                    <p className="mt-1 text-sm">{problem.lastError}</p>
                    {problem.status === 'failed' ? (
                        <PanelButton variant="secondary" className="mt-3 h-10 px-4" loading={busy === 'issue'} onClick={() => void run(() => restoFiscalApi.retry(location.id, problem.id, problem.needsCheck))}>
                            {problem.needsCheck ? 'Ya revisé: no se emitió, reintentar' : 'Reintentar'}
                        </PanelButton>
                    ) : null}
                </PanelNotice>
            ) : null}
            {receipt?.publicToken ? (
                <>
                    <div className="grid justify-items-center gap-1 text-center">
                        <div className="simple-light ro-qr-card w-full max-w-48">
                            {origin ? <TableQr value={`${origin}/${location.slug}/boleta/${receipt.publicToken}`} label={`Código QR de la boleta ${receipt.folio}`} /> : null}
                        </div>
                        <p className="mt-3 text-sm font-semibold">Boleta N.º {receipt.folio}</p>
                        <p className="text-sm text-fg-muted">{receipt.testMode ? 'De prueba, sin validez' : receipt.status === 'accepted' ? 'Aceptada por el SII' : 'Enviada al SII'}{note?.folio ? `, anulada con la nota de crédito ${note.folio}` : ''}</p>
                    </div>
                    <form onSubmit={send} noValidate className="flex gap-2">
                        <input className="form-input min-w-0 flex-1" type="email" inputMode="email" autoComplete="off" placeholder="Correo del cliente" aria-label="Correo del cliente" value={email} disabled={busy !== null} onChange={(event) => setEmail(event.target.value)} />
                        <PanelButton type="submit" variant="secondary" className="h-11 px-4" loading={busy === 'email'} disabled={!email.trim()}><IconMail size={16} stroke={1.8} /> Enviar</PanelButton>
                    </form>
                    <a href={restoFiscalApi.pdfUrl(receipt.publicToken)} target="_blank" rel="noopener noreferrer" className="rp-ghost-link h-11! justify-center"><IconExternalLink size={16} stroke={1.8} /> Abrir para imprimir</a>
                </>
            ) : receipt?.status === 'pending' ? (
                <p className="rt-waiting justify-self-center" role="status"><span className="ro-pulse" aria-hidden /> Emitiendo la boleta</p>
            ) : null}
            {error ? <PanelNotice tone="error">{error}</PanelNotice> : null}
        </div>
    );
}

export function ReceiptModal({ location, payment, title, onChange, onClose }: { location: RestoLocation; payment: PaymentWithReceipt; title: string; onChange: (payment: RestoPayment) => void; onClose: () => void }) {
    return (
        <PanelScrollModal open onClose={onClose} title={title} size="sm">
            <ReceiptPanel location={location} payment={payment} onChange={onChange} />
        </PanelScrollModal>
    );
}
