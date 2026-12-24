'use client';

import { Suspense, useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { IconAlertCircle, IconCircleCheck, IconLoader2, IconMailOff } from '@tabler/icons-react';
import { API_BASE } from '@simple/config';
import { ErrorHomeLink } from '@simple/ui/feedback';

type State =
    | { kind: 'loading' }
    | { kind: 'invalid'; message: string }
    | { kind: 'ready'; professionalName: string; unsubscribed: boolean };

const ENDPOINT = `${API_BASE}/api/public/agenda/auto-messages/unsubscribe`;

/** Darse de baja de los mensajes automáticos de un profesional (cumpleaños, sin volver, fin de pack). */
function UnsubscribeContent() {
    const token = useSearchParams().get('t') ?? '';
    const [state, setState] = useState<State>({ kind: 'loading' });
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');

    useEffect(() => {
        if (!token) {
            setState({ kind: 'invalid', message: 'Este enlace no es válido.' });
            return;
        }
        let active = true;
        fetch(`${ENDPOINT}?t=${encodeURIComponent(token)}`)
            .then((res) => res.json())
            .then((data: { ok: boolean; professionalName?: string; unsubscribed?: boolean; error?: string }) => {
                if (!active) return;
                if (!data.ok) {
                    setState({ kind: 'invalid', message: data.error ?? 'Este enlace no es válido.' });
                    return;
                }
                setState({ kind: 'ready', professionalName: data.professionalName ?? 'tu profesional', unsubscribed: Boolean(data.unsubscribed) });
            })
            .catch(() => {
                if (active) setState({ kind: 'invalid', message: 'Puede ser un problema de conexión.' });
            });
        return () => { active = false; };
    }, [token]);

    const submit = async (resubscribe: boolean) => {
        if (state.kind !== 'ready') return;
        setBusy(true);
        setError('');
        try {
            const res = await fetch(ENDPOINT, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ token, resubscribe }),
            });
            const data = await res.json() as { ok: boolean; unsubscribed?: boolean; error?: string };
            if (!data.ok) {
                setError(data.error ?? 'No pudimos guardar tu elección.');
                return;
            }
            setState({ ...state, unsubscribed: Boolean(data.unsubscribed) });
        } catch {
            setError('No pudimos guardar tu elección. Inténtalo de nuevo.');
        } finally {
            setBusy(false);
        }
    };

    if (state.kind === 'loading') {
        return (
            <div className="flex items-center justify-center gap-2 text-sm text-(--fg-muted)">
                <IconLoader2 size={16} className="animate-spin" /> Cargando…
            </div>
        );
    }
    if (state.kind === 'invalid') {
        return (
            <div className="text-center">
                <IconAlertCircle size={36} className="mx-auto mb-3 text-(--fg-muted)" aria-hidden />
                <h1 className="type-page-title text-(--fg)">No pudimos abrir este enlace</h1>
                <p className="mb-5 mt-2 text-sm text-(--fg-muted)">{state.message} Ábrelo de nuevo desde el mensaje que recibiste.</p>
                <ErrorHomeLink />
            </div>
        );
    }

    return (
        <div className="text-center">
            {state.unsubscribed
                ? <IconCircleCheck size={36} className="mx-auto mb-3" style={{ color: 'var(--color-success, #16a34a)' }} />
                : <IconMailOff size={36} className="mx-auto mb-3 text-(--fg-muted)" />}
            <h1 className="type-page-title text-(--fg)">
                {state.unsubscribed ? 'Listo, no te llegarán más mensajes automáticos' : `¿Dejar de recibir mensajes de ${state.professionalName}?`}
            </h1>
            <p className="mt-2 text-sm text-(--fg-muted)">
                {state.unsubscribed
                    ? `Ya no recibirás saludos ni invitaciones automáticas de ${state.professionalName}. Los avisos de tus citas (confirmación y recordatorios) siguen llegando.`
                    : 'Son los saludos de cumpleaños y las invitaciones a volver a reservar. Los avisos de tus citas seguirán llegando.'}
            </p>
            {error ? <p role="alert" className="mt-3 text-sm text-(--color-error)">{error}</p> : null}
            <button
                type="button"
                onClick={() => void submit(state.unsubscribed)}
                disabled={busy}
                className="mt-5 inline-flex items-center gap-2 rounded-button px-4 h-10 text-sm font-medium disabled:opacity-60"
                style={state.unsubscribed
                    ? { border: '1px solid var(--border)', color: 'var(--fg)' }
                    : { background: 'var(--accent)', color: 'var(--accent-contrast)' }}
            >
                {busy ? <IconLoader2 size={14} className="animate-spin" /> : null}
                {state.unsubscribed ? 'Volver a recibirlos' : 'Darme de baja'}
            </button>
        </div>
    );
}

export default function AutoMessagesUnsubscribePage() {
    return (
        <div className="flex min-h-[70vh] items-center justify-center px-6 py-12">
            <div className="w-full max-w-md rounded-2xl border p-8 bg-(--surface) border-(--border)">
                <Suspense fallback={null}>
                    <UnsubscribeContent />
                </Suspense>
            </div>
        </div>
    );
}
