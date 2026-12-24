'use client';

import { useSearchParams } from 'next/navigation';
import { Suspense, useState } from 'react';
import { TicketsPage } from '@/components/layout/tickets-page';
import { saveEmailPreference } from '@/lib/tickets-public-api';

export default function PreferencesPage() {
    return <TicketsPage><div className="mx-auto w-full max-w-lg px-5 py-10"><Suspense><Preferences /></Suspense></div></TicketsPage>;
}

// La baja se confirma con un botón: los lectores de correo abren enlaces solos y darían de baja sin querer.
function Preferences() {
    const params = useSearchParams();
    const email = params.get('e') ?? '';
    const [subscribed, setSubscribed] = useState<boolean | null>(null);
    const [error, setError] = useState<string | null>(null);
    const save = (next: boolean) => {
        setError(null);
        saveEmailPreference({ accountId: params.get('a') ?? '', email, signature: params.get('s') ?? '', subscribed: next })
            .then((res) => setSubscribed(res.subscribed)).catch(() => setError('Este enlace no es válido. Ábrelo de nuevo desde el correo que recibiste.'));
    };
    if (!email || !params.get('s')) {
        return (
            <div className="simple-card space-y-4 p-6">
                <h1 className="type-page-title text-(--fg)">No pudimos abrir este enlace</h1>
                <p>El enlace está incompleto. Ábrelo de nuevo desde el correo que recibiste.</p>
            </div>
        );
    }
    return (
        <div className="simple-card space-y-4 p-6">
            <h1 className="type-page-title text-(--fg)">Novedades por correo</h1>
            {subscribed === false ? <><p role="status">Listo. {email} no recibirá más novedades de este organizador. Las entradas que compres seguirán llegando.</p><button type="button" className="simple-chip simple-chip--soft" onClick={() => save(true)}>Volver a recibirlas</button></>
                : subscribed ? <p role="status">Volverás a recibir novedades en {email}.</p>
                    : <><p>¿Quieres dejar de recibir novedades de este organizador en <strong className="text-(--fg)">{email}</strong>?</p><button type="button" className="simple-chip simple-chip--ink" onClick={() => save(false)}>Darme de baja</button></>}
            {error ? <p role="alert" className="simple-notice simple-notice--error">{error}</p> : null}
        </div>
    );
}
