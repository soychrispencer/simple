'use client';

import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { SheetAlert } from '@/components/guest/sheet-form';
import { guestApi, type PublicBookingInfo } from '@/lib/customers-api';
import { useIdempotentKey } from '@/lib/use-idempotent-key';

type Mode = 'booking' | 'waitlist';

/** Reservar mesa o anotarse en la lista de espera. */
export function BookingForm({ info, today }: { info: PublicBookingInfo; today: string }) {
    const router = useRouter();
    const { keyFor } = useIdempotentKey('booking');
    const { location, booking } = info;
    const [mode, setMode] = useState<Mode>(booking ? 'booking' : 'waitlist');
    const [party, setParty] = useState(2);
    const [date, setDate] = useState(today);
    const [slots, setSlots] = useState<string[] | null>(null);
    const [slot, setSlot] = useState<string | null>(null);
    const [name, setName] = useState('');
    const [phone, setPhone] = useState('');
    const [email, setEmail] = useState('');
    const [note, setNote] = useState('');
    const [consent, setConsent] = useState(false);
    const [marketing, setMarketing] = useState(false);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [version, setVersion] = useState(0);

    const maxParty = mode === 'booking' ? booking?.maxParty ?? 8 : 20;
    const last = useMemo(() => new Date(Date.parse(today) + (booking?.daysAhead ?? 0) * 86_400_000).toISOString().slice(0, 10), [booking, today]);
    const time = useMemo(() => new Intl.DateTimeFormat('es-CL', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: location.timezone }), [location.timezone]);

    useEffect(() => {
        if (mode !== 'booking' || !date) return;
        let cancelled = false;
        setSlots(null);
        setSlot(null);
        void guestApi.slots(location.slug, date, party).then((result) => {
            if (cancelled) return;
            setSlots(result.ok ? result.data : []);
            setError(result.ok ? null : result.error.message);
        });
        return () => { cancelled = true; };
    }, [date, location.slug, mode, party, version]);

    async function submit(event: FormEvent) {
        event.preventDefault();
        if (busy || (mode === 'booking' && !slot)) return;
        setBusy(true);
        setError(null);
        const person = { name: name.trim(), phone: phone.trim(), partySize: party, note: note.trim() || null };
        const body = { ...person, email: email.trim() || null, startsAt: slot ?? '', consent, marketing: consent && marketing && email.trim() !== '' };
        const result = mode === 'booking' ? await guestApi.book(location.slug, body, keyFor(body)) : await guestApi.joinWaitlist(location.slug, person, keyFor(person));
        if (result.ok) {
            router.push(`/${location.slug}/reserva/${result.data.token}`);
            return;
        }
        setBusy(false);
        if (result.error.details?.reason === 'slot_unavailable') setVersion((current) => current + 1);
        setError(result.error.message);
    }

    return (
        <form onSubmit={submit} className="mt-8 grid grid-cols-1 gap-7">
            {booking && info.waitlist ? (
                <div className="ro-segment" role="tablist" aria-label="Qué necesitas">
                    <button type="button" role="tab" aria-selected={mode === 'booking'} onClick={() => { setMode('booking'); setParty((current) => Math.min(current, booking.maxParty)); setError(null); }}>Reservar</button>
                    <button type="button" role="tab" aria-selected={mode === 'waitlist'} onClick={() => { setMode('waitlist'); setError(null); }}>Ya estoy en el local</button>
                </div>
            ) : null}
            <div className={mode === 'booking' ? 'grid grid-cols-2 gap-3' : 'grid grid-cols-1'}>
                <label className="min-w-0 text-sm font-semibold">Personas
                    <select className="form-input mt-2 font-normal" value={party} onChange={(event) => setParty(Number(event.target.value))}>
                        {Array.from({ length: maxParty }, (_, index) => <option key={index} value={index + 1}>{index + 1}</option>)}
                    </select>
                </label>
                {mode === 'booking' ? <label className="min-w-0 text-sm font-semibold">Día<input type="date" className="form-input mt-2 font-normal" value={date} min={today} max={last} required onChange={(event) => setDate(event.target.value)} /></label> : null}
            </div>
            {mode === 'booking' ? (
                <fieldset>
                    <legend className="text-sm font-semibold">Hora</legend>
                    {!slots ? <p role="status" className="mt-3 text-sm text-fg-muted">Buscando horas…</p> : slots.length === 0 ? <p className="mt-3 text-sm text-fg-secondary">No quedan horas para {party === 1 ? 'una persona' : `${party} personas`} ese día. Prueba otro{location.phone ? ' o llama al local' : ''}.</p> : (
                        <div className="mt-3 grid grid-cols-4 gap-2 sm:grid-cols-5">
                            {slots.map((item) => <button key={item} type="button" className="rt-chip h-11! px-0!" aria-pressed={slot === item} onClick={() => setSlot(item)}>{time.format(new Date(item))}</button>)}
                        </div>
                    )}
                </fieldset>
            ) : null}
            <div className="grid grid-cols-1 gap-4">
                <label className="text-sm font-semibold">Tu nombre<input className="form-input mt-2 font-normal" value={name} minLength={2} maxLength={80} required autoComplete="name" onChange={(event) => setName(event.target.value)} /></label>
                <label className="text-sm font-semibold">Teléfono<input type="tel" inputMode="tel" className="form-input mt-2 font-normal" value={phone} minLength={6} maxLength={30} required autoComplete="tel" onChange={(event) => setPhone(event.target.value)} /></label>
                {mode === 'booking' ? <label className="text-sm font-semibold"><span>Correo <span className="font-normal text-fg-muted">(opcional, para la confirmación)</span></span><input type="email" className="form-input mt-2 font-normal" value={email} maxLength={160} autoComplete="email" onChange={(event) => setEmail(event.target.value)} /></label> : null}
                <label className="text-sm font-semibold"><span>Nota <span className="font-normal text-fg-muted">(opcional)</span></span><input className="form-input mt-2 font-normal" value={note} maxLength={280} placeholder="Ej.: silla de bebé" onChange={(event) => setNote(event.target.value)} /></label>
                {mode === 'booking' ? <label className="flex items-start gap-3 text-sm"><input type="checkbox" className="rt-check mt-0.5" checked={consent} onChange={(event) => setConsent(event.target.checked)} /><span>Quiero que {location.name} recuerde mis datos para la próxima vez. <span className="text-fg-muted">(opcional)</span></span></label> : null}
                {mode === 'booking' && consent && email.trim() ? <label className="flex items-start gap-3 text-sm"><input type="checkbox" className="rt-check mt-0.5" checked={marketing} onChange={(event) => setMarketing(event.target.checked)} /><span>También quiero recibir sus promociones por correo. <span className="text-fg-muted">(opcional)</span></span></label> : null}
            </div>
            <div className="grid gap-3">
                <SheetAlert>{error}</SheetAlert>
                <button type="submit" className="rm-cta w-full" disabled={busy || (mode === 'booking' && !slot)} aria-busy={busy}>{busy ? 'Enviando…' : mode === 'waitlist' ? 'Anotarme en la lista' : booking?.autoConfirm ? 'Reservar' : 'Pedir reserva'}</button>
                <p className="text-center text-sm text-fg-muted">{mode === 'waitlist' ? 'Te avisamos en la página siguiente cuando tu mesa esté lista.' : booking?.autoConfirm ? 'Queda confirmada al instante.' : 'El local la confirma y lo verás en la página siguiente.'} Tu nombre y teléfono se usan solo para esta visita.</p>
            </div>
        </form>
    );
}
