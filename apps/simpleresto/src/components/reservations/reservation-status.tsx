'use client';

import { useEffect, useState } from 'react';
import { IconBellRinging, IconCheck, IconClock, IconX } from '@tabler/icons-react';
import { guestApi, type PublicReservation } from '@/lib/customers-api';

const people = (count: number) => `${count} ${count === 1 ? 'persona' : 'personas'}`;

function copyOf(item: PublicReservation): { title: string; description: string } {
    const waiting = item.kind === 'waitlist';
    if (item.status === 'cancelled') return { title: waiting ? 'Saliste de la lista' : 'Reserva cancelada', description: 'Avisamos al local. Cuando quieras, vuelve a reservar.' };
    if (item.status === 'no_show') return { title: 'La reserva venció', description: 'Si ya estás aquí, habla con el personal.' };
    if (item.status === 'completed') return { title: '¡Gracias por tu visita!', description: 'Esperamos verte pronto.' };
    if (item.status === 'seated') return { title: '¡Que lo disfrutes!', description: 'Ya estás en tu mesa.' };
    if (item.notified) return { title: 'Tu mesa está lista', description: 'Acércate y pregunta por tu nombre.' };
    if (waiting) return { title: item.ahead === 0 ? 'Eres el siguiente' : `${item.ahead} ${item.ahead === 1 ? 'grupo' : 'grupos'} antes que tú`, description: 'Deja esta página abierta: aquí te avisamos.' };
    return item.status === 'pending' ? { title: 'Solicitud enviada', description: 'El local la confirmará pronto. Lo verás aquí.' } : { title: 'Reserva confirmada', description: 'Te esperamos.' };
}

export function ReservationStatusView({ initial }: { initial: PublicReservation }) {
    const [item, setItem] = useState(initial);
    const [asking, setAsking] = useState(false);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const live = item.status === 'pending' || item.status === 'confirmed';
    useEffect(() => {
        if (!live) return;
        const check = async () => {
            if (document.hidden) return;
            const result = await guestApi.reservation(initial.token);
            if (result.ok) setItem(result.data);
        };
        const timer = window.setInterval(() => void check(), initial.kind === 'waitlist' ? 8_000 : 30_000);
        document.addEventListener('visibilitychange', check);
        return () => { window.clearInterval(timer); document.removeEventListener('visibilitychange', check); };
    }, [initial.kind, initial.token, live]);
    const ready = item.notified && live;
    useEffect(() => { if (ready) navigator.vibrate?.([200, 100, 200]); }, [ready]);

    async function cancel() {
        setBusy(true);
        setError(null);
        const result = await guestApi.cancelReservation(item.token);
        setBusy(false);
        if (result.ok) { setItem(result.data); setAsking(false); } else setError(result.error.message);
    }

    const copy = copyOf(item);
    const off = item.status === 'cancelled' || item.status === 'no_show';
    const Icon = off ? IconX : ready ? IconBellRinging : live && (item.kind === 'waitlist' || item.status === 'pending') ? IconClock : IconCheck;
    const when = new Intl.DateTimeFormat('es-CL', { weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: item.location.timezone }).format(new Date(item.startsAt));
    return (
        <div className="mx-auto w-full max-w-lg px-5 pb-16 pt-10 sm:px-8">
            <section className="text-center" aria-live="polite">
                <span className="rm-track-icon" data-status={off ? 'cancelled' : 'received'}><Icon size={30} stroke={2} aria-hidden /></span>
                <h1 className="mt-5 font-display text-3xl font-semibold tracking-tight">{copy.title}</h1>
                <p className="mx-auto mt-2 max-w-xs text-[15px] text-fg-secondary">{copy.description}</p>
            </section>
            <section className="rm-ticket mt-8">
                <h2 className="font-display text-xl font-semibold tracking-tight">{item.kind === 'waitlist' ? 'Lista de espera' : <span className="first-letter:uppercase inline-block">{when}</span>}</h2>
                <p className="mt-1 text-[15px] text-fg-secondary">{item.name} · {people(item.partySize)}</p>
                {item.note ? <p className="ro-order-note mt-4 text-sm">{item.note}</p> : null}
                {item.location.addressLine || item.location.phone ? (
                    <div className="mt-4 grid gap-1 border-t border-border pt-4 text-sm text-fg-secondary">
                        {item.location.addressLine ? <p>{item.location.addressLine}</p> : null}
                        {item.location.phone ? <p><a className="underline underline-offset-4" href={`tel:${item.location.phone.replace(/[^\d+]/g, '')}`}>{item.location.phone}</a></p> : null}
                    </div>
                ) : null}
            </section>
            {error ? <p role="alert" className="mt-4 text-center text-sm font-medium text-(--color-error)">{error}</p> : null}
            {!item.canCancel ? null : asking ? (
                <div className="mt-6 grid gap-2 text-center">
                    <p className="text-sm font-semibold">{item.kind === 'waitlist' ? '¿Salir de la lista? Perderás tu lugar.' : '¿Cancelar la reserva?'}</p>
                    <div className="grid grid-cols-2 gap-2">
                        <button type="button" className="rt-chip h-12!" disabled={busy} onClick={() => setAsking(false)}>No, volver</button>
                        <button type="button" className="rt-chip h-12! text-(--color-error)" disabled={busy} onClick={() => void cancel()}>{busy ? 'Cancelando…' : 'Sí, cancelar'}</button>
                    </div>
                </div>
            ) : <p className="mt-6 text-center"><button type="button" className="h-11 text-sm font-semibold underline underline-offset-4" onClick={() => setAsking(true)}>{item.kind === 'waitlist' ? 'Salir de la lista' : 'Cancelar reserva'}</button></p>}
        </div>
    );
}
