'use client';

import { useState } from 'react';
import { joinPublicWaitlist, type WaitlistPreferredTime } from '@/lib/agenda-api';

const FIELD = 'w-full rounded-xl border px-3 py-2.5 text-sm booking-surface booking-fg';

/** Se muestra en lugar de la reserva cuando el profesional cerró su agenda. */
export function PublicWaitlistForm({ slug, services, serviceId, onServiceChange }: {
    slug: string;
    services: Array<{ id: string; name: string }>;
    serviceId: string;
    onServiceChange: (id: string) => void;
}) {
    const [name, setName] = useState('');
    const [phone, setPhone] = useState('');
    const [time, setTime] = useState<WaitlistPreferredTime>('any');
    const [sending, setSending] = useState(false);
    const [done, setDone] = useState(false);
    const [error, setError] = useState('');

    const submit = async (event: React.FormEvent) => {
        event.preventDefault();
        if (name.trim().length < 2 || phone.replace(/\D/g, '').length < 8) {
            setError('Escribe tu nombre y un teléfono válido.');
            return;
        }
        setSending(true);
        setError('');
        const result = await joinPublicWaitlist(slug, { clientName: name.trim(), clientPhone: phone.trim(), serviceId: serviceId || undefined, preferredTime: time });
        setSending(false);
        if (result.ok) setDone(true);
        else setError(result.error ?? 'No pudimos anotarte. Inténtalo de nuevo.');
    };

    if (done) {
        return (
            <p id="lista-de-espera" role="status" className="rounded-2xl border p-4 text-sm text-center booking-surface booking-fg">
                Quedaste en la lista de espera. Te escribirán cuando se libere una hora.
            </p>
        );
    }

    return (
        <form id="lista-de-espera" onSubmit={(event) => void submit(event)} noValidate className="flex flex-col gap-3 rounded-2xl border p-4 booking-surface">
            <div>
                <p className="text-sm font-semibold booking-fg">La agenda está cerrada por ahora</p>
                <p className="mt-0.5 text-xs booking-muted">Déjanos tus datos y te avisarán cuando se libere una hora.</p>
            </div>
            <label className="flex flex-col gap-1 text-xs booking-muted">
                Nombre
                <input className={FIELD} autoComplete="name" value={name} onChange={(event) => setName(event.target.value)} maxLength={160} />
            </label>
            <label className="flex flex-col gap-1 text-xs booking-muted">
                Teléfono o WhatsApp
                <input className={FIELD} type="tel" autoComplete="tel" value={phone} onChange={(event) => setPhone(event.target.value)} maxLength={30} placeholder="+56 9 1234 5678" />
            </label>
            {services.length > 1 ? (
                <label className="flex flex-col gap-1 text-xs booking-muted">
                    Servicio
                    <select className={FIELD} value={serviceId} onChange={(event) => onServiceChange(event.target.value)}>
                        <option value="">Aún no lo sé</option>
                        {services.map((service) => <option key={service.id} value={service.id}>{service.name}</option>)}
                    </select>
                </label>
            ) : null}
            <label className="flex flex-col gap-1 text-xs booking-muted">
                Horario que te acomoda
                <select className={FIELD} value={time} onChange={(event) => setTime(event.target.value as WaitlistPreferredTime)}>
                    <option value="any">Cualquier hora</option>
                    <option value="morning">Mañana</option>
                    <option value="afternoon">Tarde</option>
                    <option value="evening">Noche</option>
                </select>
            </label>
            {error ? <p role="alert" className="text-xs" style={{ color: '#dc2626' }}>{error}</p> : null}
            <button type="submit" disabled={sending} className="rounded-xl px-4 py-2.5 text-sm font-semibold disabled:opacity-60" style={{ background: 'var(--fg)', color: 'var(--bg)' }}>
                {sending ? 'Enviando…' : 'Anotarme en la lista de espera'}
            </button>
            <p className="text-center text-xs booking-muted">Tus datos solo se usan para avisarte.</p>
        </form>
    );
}
