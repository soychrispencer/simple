'use client';

import { useState } from 'react';
import Link from 'next/link';
import { IconCheck, IconMail } from '@tabler/icons-react';
import { guestApi, type PublicSubscription } from '@/lib/customers-api';

/** Pide un toque: los antivirus de correo abren los enlaces y darían de baja sin querer. */
export function UnsubscribeView({ initial }: { initial: PublicSubscription }) {
    const [subscribed, setSubscribed] = useState(initial.subscribed);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);
    async function leave() {
        setBusy(true);
        setError(null);
        const result = await guestApi.unsubscribe(initial.token);
        setBusy(false);
        if (result.ok) setSubscribed(false);
        else setError(result.error.message);
    }
    const Icon = subscribed ? IconMail : IconCheck;
    return (
        <section className="mx-auto w-full max-w-lg px-5 pb-16 pt-16 text-center sm:px-8" aria-live="polite">
            <span className="rm-track-icon" data-status="received"><Icon size={30} stroke={2} aria-hidden /></span>
            <h1 className="mt-5 font-display text-3xl font-semibold tracking-tight">{subscribed ? '¿Dejar de recibir promociones?' : 'Listo, no te escribiremos más'}</h1>
            <p className="mx-auto mt-2 max-w-sm text-[15px] text-fg-secondary">{subscribed ? `No recibirás más correos con promociones de ${initial.location.name}. Tus puntos y reservas siguen igual.` : `${initial.location.name} ya no te enviará promociones por correo.`}</p>
            {error ? <p role="alert" className="mt-5 text-sm font-medium text-(--color-error)">{error}</p> : null}
            {subscribed ? <button type="button" className="rm-cta mt-8 w-full" disabled={busy} aria-busy={busy} onClick={() => void leave()}>{busy ? 'Un momento…' : 'Dejar de recibir'}</button>
                : <Link href={`/${initial.location.slug}`} className="mt-8 inline-flex h-11 items-center text-sm font-semibold underline underline-offset-4">Ver la carta</Link>}
        </section>
    );
}
