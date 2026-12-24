'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import {
    IconArrowRight,
    IconCalendar,
    IconCheck,
    IconMail,
    IconMapPin,
    IconQrcode,
    IconTicket,
} from '@tabler/icons-react';
import { useAuth } from '@simple/auth';
import { Header } from '@/components/layout/header';
import { Footer } from '@/components/layout/footer';
import {
    fetchMyTicketOrders,
    recoverTicketOrdersByEmail,
    type BuyerOrderSummary,
} from '@/lib/tickets-api';
import { formatClp, formatShortDate, orderStatusLabel, plural } from '@/lib/format';

export default function MyTicketsPage() {
    const { isLoggedIn, openAuth } = useAuth();
    const [orders, setOrders] = useState<BuyerOrderSummary[]>([]);
    const [loadingOrders, setLoadingOrders] = useState(true);

    const [email, setEmail] = useState('');
    const [recovering, setRecovering] = useState(false);
    const [recoverMessage, setRecoverMessage] = useState<string | null>(null);
    const [recoverError, setRecoverError] = useState<string | null>(null);

    useEffect(() => {
        let active = true;
        setLoadingOrders(true);
        void fetchMyTicketOrders()
            .then((res) => {
                if (!active) return;
                setOrders(res.orders);
            })
            .catch(() => {
                if (!active) return;
                setOrders([]);
            })
            .finally(() => {
                if (active) setLoadingOrders(false);
            });
        return () => { active = false; };
    }, [isLoggedIn]);

    async function handleRecover(e: React.FormEvent) {
        e.preventDefault();
        if (!email.trim()) return;
        setRecovering(true);
        setRecoverError(null);
        setRecoverMessage(null);
        try {
            const res = await recoverTicketOrdersByEmail(email.trim());
            setRecoverMessage(res.message);
            setEmail('');
        } catch (err) {
            setRecoverError(err instanceof Error ? err.message : 'No pudimos enviar el correo de recuperación.');
        } finally {
            setRecovering(false);
        }
    }

    return (
        <>
            <Header variant="site" />
            <main className="flex-1 bg-(--bg) text-(--fg)">
                <section className="border-b border-(--border) bg-(--bg-subtle)">
                    <div className="container-app py-10 lg:py-12">
                        <p className="tickets-eyebrow">Portal comprador</p>
                        <h1 className="type-public-title mt-1.5 text-(--fg)">
                            Mis entradas
                        </h1>
                        <p className="mt-2 max-w-2xl text-sm text-(--fg-secondary) sm:text-base">
                            Ábrelas, descárgalas o pásalas a otra persona, aunque hayas comprado sin crear cuenta.
                        </p>
                        <Link href="/guardados" className="tk-btn-ghost mt-4">Eventos guardados</Link>
                    </div>
                </section>

                <section className="container-app py-10">
                    <div className="grid grid-cols-1 gap-8 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,0.8fr)] lg:items-start">
                        {/* Orders list for logged-in users */}
                        <div className="space-y-4">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                                <h2 className="text-lg font-semibold text-(--fg)">Tus compras recientes</h2>
                                {!isLoggedIn ? (
                                    <button
                                        type="button"
                                        onClick={() => openAuth('login')}
                                        className="text-xs font-semibold text-(--accent-ink) hover:underline"
                                    >
                                        Iniciar sesión con mi cuenta Simple
                                    </button>
                                ) : null}
                            </div>

                            {loadingOrders ? (
                                <div className="tickets-card p-8 text-center text-sm text-(--fg-muted)">
                                    Buscando tus entradas…
                                </div>
                            ) : !isLoggedIn ? (
                                <div className="tickets-card p-6 sm:p-8 space-y-4">
                                    <div className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-(--accent-soft) text-(--accent-ink)">
                                        <IconTicket size={20} />
                                    </div>
                                    <div className="space-y-1.5">
                                        <h3 className="text-base font-semibold text-(--fg)">
                                            ¿Compraste con tu cuenta Simple?
                                        </h3>
                                        <p className="text-sm text-(--fg-secondary)">
                                            Inicia sesión para ver todas tus órdenes al instante, o usa el formulario de recuperación por correo si compraste como invitado.
                                        </p>
                                    </div>
                                    <button
                                        type="button"
                                        onClick={() => openAuth('login')}
                                        className="inline-flex h-10 items-center gap-2 rounded-[10px] bg-(--button-primary-bg) px-4 text-sm font-semibold text-(--accent-contrast) transition hover:opacity-90"
                                    >
                                        Iniciar sesión
                                        <IconArrowRight size={15} />
                                    </button>
                                </div>
                            ) : orders.length === 0 ? (
                                <div className="tickets-card p-8 text-center space-y-3">
                                    <IconTicket size={30} className="mx-auto text-(--fg-muted)" />
                                    <h3 className="text-base font-semibold text-(--fg)">Aún no tienes compras asociadas a esta cuenta</h3>
                                    <p className="text-sm text-(--fg-muted)">
                                        Si compraste con otro correo electrónico, puedes recuperar el enlace directo usando el formulario de al lado.
                                    </p>
                                    <Link
                                        href="/#eventos"
                                        className="inline-flex h-10 items-center gap-2 rounded-[10px] border border-(--border) bg-(--bg-subtle) px-4 text-sm font-semibold text-(--fg)"
                                    >
                                        Explorar cartelera
                                    </Link>
                                </div>
                            ) : (
                                <div className="space-y-4">
                                    {orders.map((order) => (
                                        <div key={order.publicId} className="tickets-card overflow-hidden p-5">
                                            <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                                                <div className="min-w-0 space-y-1.5">
                                                    <div className="flex flex-wrap items-center gap-2">
                                                        <span className="font-mono text-xs font-semibold text-(--fg-muted)">
                                                            {order.publicId}
                                                        </span>
                                                        <span
                                                            className={`rounded-full px-2.5 py-0.5 text-2xs font-semibold ${
                                                                order.status === 'paid'
                                                                    ? 'bg-(--color-success-bg) text-(--color-success-text)'
                                                                    : 'bg-(--bg-subtle) text-(--fg-secondary)'
                                                            }`}
                                                        >
                                                            {orderStatusLabel(order.status)}
                                                        </span>
                                                    </div>
                                                    <h3 className="truncate text-base font-semibold text-(--fg)">
                                                        {order.event.title}
                                                    </h3>
                                                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-(--fg-muted)">
                                                        <span className="inline-flex items-center gap-1">
                                                            <IconCalendar size={13} />
                                                            {formatShortDate(order.event.startsAt, order.event.timezone)}
                                                        </span>
                                                        <span className="inline-flex items-center gap-1">
                                                            <IconMapPin size={13} />
                                                            {order.event.venueName}
                                                        </span>
                                                        <span className="tickets-nums font-medium text-(--fg-secondary)">
                                                            {plural(order.ticketCount, 'entrada')} · {order.totalAmount === 0 ? 'Gratis' : formatClp(order.totalAmount)}
                                                        </span>
                                                    </div>
                                                </div>
                                                <Link
                                                    href={order.orderUrl}
                                                    className="inline-flex h-10 shrink-0 items-center justify-center gap-2 rounded-[10px] bg-(--button-primary-bg) px-4 text-xs font-semibold text-(--accent-contrast) transition hover:opacity-90"
                                                >
                                                    <IconQrcode size={15} />
                                                    Ver QR y PDF
                                                </Link>
                                            </div>
                                        </div>
                                    ))}
                                </div>
                            )}
                        </div>

                        {/* Guest email recovery */}
                        <div className="tickets-card p-6 space-y-4">
                            <div className="flex items-center gap-2.5">
                                <div className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-(--accent-soft) text-(--accent-ink)">
                                    <IconMail size={18} />
                                </div>
                                <div>
                                    <h2 className="text-base font-semibold text-(--fg)">Recuperar por correo</h2>
                                    <p className="text-xs text-(--fg-muted)">¿Compraste sin cuenta o perdiste el email?</p>
                                </div>
                            </div>

                            <p className="text-xs leading-relaxed text-(--fg-secondary)">
                                Ingresa el correo electrónico que usaste al comprar y te enviaremos enlaces seguros para abrir tus códigos QR y descargar tus entradas en PDF.
                            </p>

                            <form onSubmit={handleRecover} className="space-y-3">
                                <div>
                                    <label htmlFor="tickets-mis-entradas-correo-de-compra" className="mb-1 block text-xs font-medium text-(--fg-secondary)">
                                        Correo de compra
                                    </label>
                                    <input id="tickets-mis-entradas-correo-de-compra"
                                        type="email"
                                        required
                                        value={email}
                                        onChange={(e) => setEmail(e.target.value)}
                                        placeholder="tu@correo.cl"
                                        className="form-input h-10 w-full rounded-[10px]"
                                    />
                                </div>

                                {recoverError ? (
                                    <p className="rounded-lg border border-(--color-error-border) bg-(--color-error-bg) px-3 py-2 text-xs text-(--color-error-text)">
                                        {recoverError}
                                    </p>
                                ) : null}

                                {recoverMessage ? (
                                    <div className="flex items-start gap-2 rounded-lg border border-(--color-success-border) bg-(--color-success-bg) px-3 py-2.5 text-xs text-(--color-success-text)">
                                        <IconCheck size={15} className="mt-0.5 shrink-0" />
                                        <span>{recoverMessage}</span>
                                    </div>
                                ) : null}

                                <button
                                    type="submit"
                                    disabled={recovering}
                                    className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-[10px] bg-(--fg) px-4 text-sm font-semibold text-(--bg) transition hover:opacity-90 disabled:opacity-50"
                                >
                                    {recovering ? 'Enviando enlace…' : 'Enviar enlace a mi correo'}
                                </button>
                            </form>
                        </div>
                    </div>
                </section>
            </main>
            <Footer />
        </>
    );
}
