'use client';

import Link from 'next/link';
import { useEffect, useState, type FormEvent } from 'react';
import { IconChevronRight, IconQrcode } from '@tabler/icons-react';
import { useAuth } from '@simple/auth';
import { SimpleLoading } from '@simple/ui/layout';
import { PanelTextField } from '@simple/ui/panel';
import { TicketsPage } from '@/components/layout/tickets-page';
import { fetchMyTicketOrders, recoverTicketOrdersByEmail, type BuyerOrderSummary } from '@/lib/tickets-api';
import { formatShortDate, orderStatusLabel, plural } from '@/lib/format';

export default function MyTicketsPage() {
    const { isLoggedIn, authLoading, openAuth } = useAuth();
    const [orders, setOrders] = useState<BuyerOrderSummary[] | null>(null);
    const [failed, setFailed] = useState(false);

    useEffect(() => {
        if (!isLoggedIn) return;
        let active = true;
        void fetchMyTicketOrders()
            .then((res) => { if (active) setOrders(res.orders); })
            .catch(() => { if (active) setFailed(true); });
        return () => { active = false; };
    }, [isLoggedIn]);

    const now = Date.now();
    const next = orders?.filter((order) => Date.parse(order.event.startsAt) + 86_400_000 >= now) ?? [];
    const past = orders?.filter((order) => !next.includes(order)) ?? [];

    return (
        <TicketsPage>
            <div className="container-app simple-enter grid grid-cols-[minmax(0,1fr)] gap-6 pt-3 pb-12 lg:grid-cols-[minmax(0,1fr)_24rem] lg:items-start lg:pt-8 lg:pb-16">
                <h1 className="type-page-title lg:col-span-2">Mis entradas</h1>
                <div className="grid grid-cols-[minmax(0,1fr)] gap-6">
                    {authLoading || (isLoggedIn && !orders && !failed) ? <SimpleLoading /> : !isLoggedIn ? (
                        <div className="simple-card grid justify-items-start gap-2 p-6">
                            <p className="text-xl font-semibold tracking-tight">¿Compraste con tu cuenta?</p>
                            <p className="text-(--fg-muted)">Ingresa y verás todas tus entradas. Si compraste sin cuenta, te las enviamos por correo.</p>
                            <button type="button" onClick={() => openAuth('login')} className="simple-chip simple-chip--ink mt-2">Ingresar</button>
                        </div>
                    ) : failed ? (
                        <p className="simple-notice simple-notice--error">No pudimos cargar tus entradas. Recarga la página en un momento.</p>
                    ) : orders?.length === 0 ? (
                        <div className="simple-card grid justify-items-start gap-2 p-6">
                            <p className="text-xl font-semibold tracking-tight">Aún no tienes entradas</p>
                            <p className="text-(--fg-muted)">Si compraste con otro correo, pídelas con el formulario.</p>
                            <Link href="/" className="simple-chip simple-chip--ink mt-2">Ver eventos</Link>
                        </div>
                    ) : (
                        <>
                            <OrderList title="Próximas" orders={next} />
                            <OrderList title="Anteriores" orders={past} />
                        </>
                    )}
                </div>
                <RecoverForm />
            </div>
        </TicketsPage>
    );
}

function OrderList({ title, orders }: { title: string; orders: BuyerOrderSummary[] }) {
    if (orders.length === 0) return null;
    return (
        <section className="simple-card px-5 pt-5 pb-2">
            <h2 className="mb-1 text-xl font-semibold tracking-tight">{title}</h2>
            <ul>
                {orders.map((order) => (
                    <li key={order.publicId} className="simple-row">
                        <Link href={order.orderUrl} className="simple-row__main">
                            <span className="simple-row__icon"><IconQrcode size={20} aria-hidden /></span>
                            <span className="min-w-0 flex-1">
                                <span className="simple-row__title">{order.event.title}</span>
                                <span className="simple-row__detail">{formatShortDate(order.event.startsAt, order.event.timezone)}, {order.event.venueName}</span>
                                <span className="simple-row__detail">{plural(order.ticketCount, 'entrada')}{order.status === 'paid' ? '' : `, ${orderStatusLabel(order.status).toLowerCase()}`}</span>
                            </span>
                            <IconChevronRight size={20} className="shrink-0" aria-hidden />
                        </Link>
                    </li>
                ))}
            </ul>
        </section>
    );
}

/** Quien compró sin cuenta recibe de nuevo sus enlaces en el correo que usó. */
function RecoverForm() {
    const [email, setEmail] = useState('');
    const [busy, setBusy] = useState(false);
    const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);

    async function submit(event: FormEvent) {
        event.preventDefault();
        setBusy(true);
        setResult(null);
        try {
            const res = await recoverTicketOrdersByEmail(email.trim());
            setResult({ ok: true, text: res.message });
            setEmail('');
        } catch (err) {
            setResult({ ok: false, text: err instanceof Error ? err.message : 'No pudimos enviar el correo.' });
        } finally {
            setBusy(false);
        }
    }

    return (
        <form onSubmit={submit} className="simple-card grid gap-4 p-6">
            <div>
                <h2 className="text-xl font-semibold tracking-tight">Compré sin cuenta</h2>
                <p className="mt-1 text-(--fg-muted)">Escribe el correo de la compra y te enviamos tus entradas.</p>
            </div>
            <PanelTextField label="Correo" type="email" required autoComplete="email" placeholder="tu@correo.cl" value={email} onChange={setEmail} />
            {result ? <p role={result.ok ? 'status' : 'alert'} className={`simple-notice ${result.ok ? 'bg-(--bg-subtle)' : 'simple-notice--error'}`}>{result.text}</p> : null}
            <button type="submit" disabled={busy} className="simple-chip simple-chip--ink w-full">{busy ? 'Enviando' : 'Enviar mis entradas'}</button>
        </form>
    );
}
