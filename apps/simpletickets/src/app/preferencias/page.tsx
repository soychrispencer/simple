'use client';

import { useSearchParams } from 'next/navigation';
import { Suspense, useState } from 'react';
import { Header } from '@/components/layout/header';
import { Footer } from '@/components/layout/footer';
import { saveEmailPreference } from '@/lib/tickets-public-api';

export default function PreferencesPage() {
    return <><Header variant="site" /><main className="mx-auto w-full max-w-lg flex-1 px-4 py-14"><Suspense><Preferences /></Suspense></main><Footer /></>;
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
            <div className="tickets-card space-y-4 p-6 text-sm text-(--fg-secondary)">
                <h1 className="type-page-title text-(--fg)">No pudimos abrir este enlace</h1>
                <p>El enlace está incompleto. Ábrelo de nuevo desde el correo que recibiste.</p>
            </div>
        );
    }
    return (
        <div className="tickets-card space-y-4 p-6 text-sm text-(--fg-secondary)">
            <h1 className="type-page-title text-(--fg)">Novedades por correo</h1>
            {subscribed === false ? <><p role="status">Listo. {email} no recibirá más novedades de este organizador. Las entradas que compres seguirán llegando.</p><button type="button" className="tk-btn-ghost" onClick={() => save(true)}>Volver a recibirlas</button></>
                : subscribed ? <p role="status">Volverás a recibir novedades en {email}.</p>
                    : <><p>¿Quieres dejar de recibir novedades de este organizador en <strong className="text-(--fg)">{email}</strong>?</p><button type="button" className="tk-btn" onClick={() => save(false)}>Darme de baja</button></>}
            {error ? <p role="alert" className="tk-error">{error}</p> : null}
        </div>
    );
}
