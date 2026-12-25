'use client';

import { useRef, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { IconCheck } from '@tabler/icons-react';
import { SimpleAction } from '@simple/ui/layout';

type Operation = 'venta' | 'arriendo' | 'ambas';

export function PartnershipForm() {
    const [operation, setOperation] = useState<Operation>('ambas');
    const [status, setStatus] = useState<'idle' | 'sending' | 'success' | 'error'>('idle');
    const [error, setError] = useState('');
    const requestId = useRef<string | null>(null);

    function handleChange() {
        if (status === 'error') { setStatus('idle'); setError(''); }
        requestId.current = null;
    }

    async function handleSubmit(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        if (status === 'sending' || status === 'success') return;
        const data = new FormData(event.currentTarget);
        requestId.current ??= crypto.randomUUID();
        setStatus('sending');
        setError('');
        try {
            const response = await fetch('/api/public/partnership-inquiries', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                credentials: 'omit',
                signal: AbortSignal.timeout(20_000),
                body: JSON.stringify({
                    requestId: requestId.current,
                    name: String(data.get('name') ?? '').trim(),
                    company: String(data.get('company') ?? '').trim(),
                    email: String(data.get('email') ?? '').trim(),
                    operation,
                    consent: data.get('consent') === 'on',
                    website: String(data.get('website') ?? ''),
                }),
            });
            const result = await response.json().catch(() => null);
            if (!response.ok || result?.ok !== true) throw new Error(result?.error || 'No pudimos registrar la solicitud. Intente nuevamente o escríbanos por WhatsApp.');
            setStatus('success');
        } catch (cause) {
            setError(cause instanceof TypeError || cause instanceof DOMException
                ? 'No pudimos confirmar la recepción. Intente nuevamente; su solicitud no se duplicará.'
                : cause instanceof Error ? cause.message : 'No pudimos conectar. Intente nuevamente.');
            setStatus('error');
        }
    }

    return (
        <div className="simple-card scroll-mt-24 p-6 lg:p-8" id="evaluar-alianza" tabIndex={-1}>
            {status === 'success' ? (
                <div className="grid justify-items-start gap-4 py-6" role="status" aria-live="polite">
                    <span className="flex size-14 items-center justify-center rounded-full bg-(--app-color) text-(--app-color-contrast)"><IconCheck size={28} aria-hidden /></span>
                    <h2 className="type-page-title">Solicitud recibida</h2>
                    <p className="text-(--fg-muted)">El equipo de Simple revisará su solicitud y lo contactará al correo indicado para conversar sobre su cartera.</p>
                    <a href="https://wa.me/56978623828" target="_blank" rel="noopener noreferrer" className="simple-link">También puede hablar por WhatsApp</a>
                </div>
            ) : (
                <>
                    <h2 className="type-section-title">Evaluemos una alianza</h2>
                    <p className="mt-1 text-(--fg-muted)">Cuéntenos sobre su empresa y el tipo de cartera.</p>
                    <form onSubmit={handleSubmit} onChange={handleChange} aria-label="Solicitud de alianza inmobiliaria" className="mt-5 grid gap-5">
                        <fieldset disabled={status === 'sending'} className="grid min-w-0 gap-4 sm:grid-cols-2">
                            <label htmlFor="partner-name" className="grid gap-1.5 text-sm">Nombre<input id="partner-name" name="name" className="form-input" autoComplete="name" placeholder="Su nombre" required minLength={2} maxLength={120} /></label>
                            <label htmlFor="partner-company" className="grid gap-1.5 text-sm">Empresa<input id="partner-company" name="company" className="form-input" autoComplete="organization" placeholder="Nombre de su empresa" required minLength={2} maxLength={160} /></label>
                            <label htmlFor="partner-email" className="grid gap-1.5 text-sm sm:col-span-2">Correo de trabajo<input id="partner-email" name="email" type="email" className="form-input" autoComplete="email" inputMode="email" placeholder="nombre@empresa.cl" required maxLength={254} /></label>
                            <fieldset className="min-w-0 sm:col-span-2">
                                <legend className="mb-1.5 text-sm">Tipo de operación de interés</legend>
                                <div className="grid grid-cols-3 gap-2">{([
                                    { value: 'venta', label: 'Venta' }, { value: 'arriendo', label: 'Arriendo' }, { value: 'ambas', label: 'Ambas' },
                                ] as const).map((item) => (
                                    <label className="simple-chip cursor-pointer px-2! has-checked:bg-(--accent)! has-checked:text-(--accent-contrast) has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-(--focus-ring)" key={item.value}>
                                        <input className="sr-only" name="operation" type="radio" value={item.value} checked={operation === item.value} onChange={() => setOperation(item.value)} />
                                        <span>{item.label}</span>
                                    </label>
                                ))}</div>
                            </fieldset>
                            {/* Trampa para robots: nadie la ve ni la llena. */}
                            <div className="sr-only" aria-hidden="true"><label htmlFor="partner-website">Sitio web<input id="partner-website" name="website" type="text" tabIndex={-1} autoComplete="off" /></label></div>
                            <label className="simple-check text-sm sm:col-span-2"><input type="checkbox" name="consent" required /><span>Autorizo que Simple me contacte sobre esta solicitud. <Link href="/privacidad" target="_blank" rel="noopener noreferrer" className="underline underline-offset-2">Privacidad</Link>.</span></label>
                        </fieldset>
                        {error ? <p className="simple-notice simple-notice--error" role="alert">{error}</p> : null}
                        <SimpleAction type="submit" className="w-full" loading={status === 'sending'}>
                            {status === 'sending' ? 'Enviando solicitud…' : 'Quiero evaluar una alianza'}
                        </SimpleAction>
                    </form>
                </>
            )}
        </div>
    );
}
