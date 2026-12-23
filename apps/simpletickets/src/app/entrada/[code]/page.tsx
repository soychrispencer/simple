'use client';

import Link from 'next/link';
import { useParams, useSearchParams } from 'next/navigation';
import { Suspense, useCallback, useEffect, useState } from 'react';
import { IconVideo } from '@tabler/icons-react';
import type { TicketSinglePublicView } from '@simple/types';
import { Header } from '@/components/layout/header';
import { Footer } from '@/components/layout/footer';
import { EventStrip, TicketPass } from '@/components/public/ticket-pass';
import { fetchSingleTicket, transferSingleTicket, withToken } from '@/lib/tickets-public-api';

export default function SingleTicketPage() {
    return (
        <>
            <Header variant="site" />
            <main className="flex-1"><div className="mx-auto max-w-2xl space-y-5 px-4 py-10 sm:px-6"><Suspense><TicketContent /></Suspense></div></main>
            <Footer />
        </>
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

    if (sentTo) return <div className="tickets-card p-8 text-center text-sm text-(--fg-secondary)"><p className="text-base font-semibold text-(--fg)">Entrada transferida</p><p className="mt-1">{sentTo} recibirá su código nuevo. Este enlace dejó de servir.</p></div>;
    if (error) return <div className="tickets-card space-y-3 p-6 text-sm text-(--fg-secondary)"><h1 className="text-base font-semibold text-(--fg)">Este enlace ya no abre la entrada</h1><p>{error} Si la transferiste, solo sirve el enlace de la persona que la recibió.</p><Link href="/mis-entradas" className="tk-btn-ghost">Buscar mis entradas</Link></div>;
    if (!view) return <div className="tickets-card p-10 text-center text-sm text-(--fg-muted)">Abriendo tu entrada…</div>;
    const base = `/api/public/tickets/tickets/${encodeURIComponent(code)}`;
    return (
        <>
            <section className="tickets-card space-y-3 p-6"><h1 className="text-2xl font-semibold text-balance text-(--fg)">{view.event.title}</h1><EventStrip event={view.event} />
                {view.event.cancelled ? <p className="tk-error">Este evento fue cancelado.</p> : null}
                {view.event.onlineAccessUrl ? <a className="tk-btn" href={view.event.onlineAccessUrl} target="_blank" rel="noopener noreferrer"><IconVideo size={16} />Entrar en línea</a> : null}
            </section>
            <TicketPass ticket={view.ticket} event={view.event} qrReleaseAt={view.qrReleaseAt} pdfUrl={`${base}/pdf${withToken(token)}`}
                certificateUrl={view.actions.certificate ? `${base}/certificate${withToken(token)}` : null} canTransfer={view.actions.transfer}
                onTransfer={async (input) => { await transferSingleTicket(code, token, input); setSentTo(input.toEmail); }} />
            {view.event.attendeeInfo ? <section className="tickets-card p-5"><h2 className="mb-2 text-base font-semibold text-(--fg)">Antes de venir</h2><p className="whitespace-pre-line text-sm text-(--fg-secondary)">{view.event.attendeeInfo}</p></section> : null}
        </>
    );
}
