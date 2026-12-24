'use client';

import Link from 'next/link';
import { useParams, useSearchParams } from 'next/navigation';
import { Suspense, useCallback, useEffect, useState } from 'react';
import { IconVideo } from '@tabler/icons-react';
import type { TicketSinglePublicView } from '@simple/types';
import { TicketsPage } from '@/components/layout/tickets-page';
import { EventStrip, TicketPass } from '@/components/public/ticket-pass';
import { fetchSingleTicket, transferSingleTicket, withToken } from '@/lib/tickets-public-api';

export default function SingleTicketPage() {
    return (
        <TicketsPage>
            <div className="mx-auto grid w-full max-w-2xl gap-4 px-5 pt-3 pb-12 lg:pt-8"><Suspense><TicketContent /></Suspense></div>
        </TicketsPage>
    );
}

function TicketContent() {
    const code = useParams<{ code: string }>()?.code ?? '';
    const params = useSearchParams();
    const token = params.get('t') ?? params.get('token');
    const [view, setView] = useState<TicketSinglePublicView | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [sentTo, setSentTo] = useState<string | null>(null);
    const load = useCallback(() => fetchSingleTicket(code, token).then(setView).catch((err) => setError(err instanceof Error ? err.message : 'No pudimos abrir tu entrada.')), [code, token]);
    useEffect(() => { void load(); }, [load]);

    if (sentTo) return <div className="simple-card p-6 text-center text-(--fg-muted)"><p className="font-semibold">Entrada transferida</p><p className="mt-1">{sentTo} recibirá su código nuevo. Este enlace dejó de servir.</p></div>;
    if (error) return <div className="simple-card space-y-3 p-6 text-(--fg-muted)"><h1 className="font-semibold">Este enlace ya no abre la entrada</h1><p>{error} Si la transferiste, solo sirve el enlace de la persona que la recibió.</p><Link href="/mis-entradas" className="simple-chip simple-chip--soft">Buscar mis entradas</Link></div>;
    if (!view) return <div className="simple-card p-6 text-center text-(--fg-muted)">Abriendo tu entrada…</div>;
    const base = `/api/public/tickets/tickets/${encodeURIComponent(code)}`;
    return (
        <>
            <section className="simple-card space-y-3 p-6"><h1 className="type-page-title text-balance text-(--fg)">{view.event.title}</h1><EventStrip event={view.event} />
                {view.event.cancelled ? <p className="simple-notice simple-notice--error">Este evento fue cancelado.</p> : null}
                {view.event.onlineAccessUrl ? <a className="simple-chip simple-chip--ink" href={view.event.onlineAccessUrl} target="_blank" rel="noopener noreferrer"><IconVideo size={16} />Entrar en línea</a> : null}
            </section>
            <TicketPass ticket={view.ticket} event={view.event} qrReleaseAt={view.qrReleaseAt} pdfUrl={`${base}/pdf${withToken(token)}`}
                certificateUrl={view.actions.certificate ? `${base}/certificate${withToken(token)}` : null} canTransfer={view.actions.transfer}
                onTransfer={async (input) => { await transferSingleTicket(code, token, input); setSentTo(input.toEmail); }} />
            {view.event.attendeeInfo ? <section className="simple-card p-6"><h2 className="mb-2 text-xl font-semibold tracking-tight">Antes de venir</h2><p className="whitespace-pre-line text-(--fg-muted)">{view.event.attendeeInfo}</p></section> : null}
        </>
    );
}
