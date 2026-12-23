'use client';

import { useState, type FormEvent } from 'react';
import { IconGift, IconStar, IconStarFilled } from '@tabler/icons-react';
import { money } from '@/components/public-menu/menu-browser';
import { useT } from '@/lib/i18n';
import { restoPublicApi, type PublicOrder } from '@/lib/resto-api';

/** Sumarse al programa desde el propio pedido, sin cuenta ni contraseña. */
export function LoyaltyCard({ order, onChange }: { order: PublicOrder; onChange: (order: PublicOrder) => void }) {
    const t = useT();
    const [open, setOpen] = useState(false);
    const [name, setName] = useState(order.customerName ?? '');
    const [phone, setPhone] = useState('');
    const [consent, setConsent] = useState(false);
    const [marketing, setMarketing] = useState(false);
    const [email, setEmail] = useState('');
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const program = order.loyalty;
    if (!program) return null;
    const reward = money(program.rewardMinor, order.currency);
    const earns = t(program.kind === 'visits' ? 'Este pedido suma una visita.' : 'Este pedido suma {n} puntos.', { n: program.earns });

    async function join(event: FormEvent) {
        event.preventDefault();
        if (busy) return;
        setBusy(true);
        setError(null);
        const result = await restoPublicApi.joinLoyalty(order.trackingToken, { name: name.trim(), phone: phone.trim(), email: marketing ? email.trim() || null : null, marketing, consent });
        setBusy(false);
        if (result.ok) onChange(result.data);
        else setError(result.error.message);
    }

    return (
        <section className="rm-ticket mt-4">
            <div className="flex items-start gap-3">
                <IconGift size={22} stroke={1.7} aria-hidden className="mt-0.5 shrink-0" />
                <div className="min-w-0 flex-1">
                    <h2 className="text-[15px] font-semibold">{program.joined ? t('Tu pedido suma para tu premio') : t(program.kind === 'visits' ? 'Con {n} visitas, {reward} de regalo' : 'Con {n} puntos, {reward} de regalo', { n: program.goal, reward })}</h2>
                    <p className="mt-0.5 text-sm text-fg-secondary">{program.joined ? t('Se acredita al pagar. Pide tu premio en el local con tu teléfono.') : earns}</p>
                </div>
            </div>
            {program.joined ? null : !open ? <button type="button" className="rt-chip mt-4 h-11! w-full" onClick={() => setOpen(true)}>{t('Quiero sumar')}</button> : (
                <form onSubmit={join} className="mt-5 grid gap-4">
                    <label className="text-sm font-semibold">{t('Tu nombre')}<input className="form-input mt-2 font-normal" value={name} maxLength={80} autoComplete="name" required onChange={(event) => setName(event.target.value)} /></label>
                    <label className="text-sm font-semibold">{t('Teléfono')}<input className="form-input mt-2 font-normal" type="tel" inputMode="tel" value={phone} maxLength={30} autoComplete="tel" required onChange={(event) => setPhone(event.target.value)} /></label>
                    <label className="flex items-start gap-3 text-sm"><input type="checkbox" className="rt-check mt-0.5" checked={consent} required onChange={(event) => setConsent(event.target.checked)} /><span>{t('Acepto que {name} guarde mi nombre y teléfono para sumar mis compras. Puedo pedir que los borren cuando quiera.', { name: order.location.name })}</span></label>
                    <label className="flex items-start gap-3 text-sm"><input type="checkbox" className="rt-check mt-0.5" checked={marketing} onChange={(event) => setMarketing(event.target.checked)} /><span>{t('También quiero recibir sus promociones.')} <span className="text-fg-muted">({t('opcional')})</span></span></label>
                    {marketing ? <label className="text-sm font-semibold">{t('Correo para las promociones')}<input className="form-input mt-2 font-normal" type="email" value={email} maxLength={160} autoComplete="email" required onChange={(event) => setEmail(event.target.value)} /></label> : null}
                    {error ? <p role="alert" className="text-sm font-medium text-(--color-error)">{error}</p> : null}
                    <button type="submit" className="rm-cta w-full" disabled={busy || !consent}>{t(busy ? 'Enviando…' : 'Sumarme')}</button>
                </form>
            )}
        </section>
    );
}

const RATING_LABEL = ['Muy malo', 'Malo', 'Regular', 'Bueno', 'Excelente'];

/** La opinión es privada para el local. El enlace a Google aparece igual con cualquier nota. */
export function FeedbackCard({ order, onChange }: { order: PublicOrder; onChange: (order: PublicOrder) => void }) {
    const t = useT();
    const [rating, setRating] = useState(0);
    const [comment, setComment] = useState('');
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);
    if (!order.feedback) return null;
    const { googleUrl } = order.feedback;
    const google = googleUrl ? <a href={googleUrl} target="_blank" rel="noopener noreferrer" className="mt-3 inline-flex h-11 items-center text-sm font-semibold underline underline-offset-4">{t('Dejar una reseña en Google')}</a> : null;

    async function send(event: FormEvent) {
        event.preventDefault();
        if (busy || rating === 0) return;
        setBusy(true);
        setError(null);
        const result = await restoPublicApi.sendFeedback(order.trackingToken, { rating, comment: comment.trim() || null });
        setBusy(false);
        if (result.ok) onChange(result.data);
        else setError(result.error.message);
    }

    if (order.feedback.rating !== null) {
        return <section className="rm-ticket mt-4 text-center" role="status"><h2 className="text-[15px] font-semibold">{t('Gracias por tu opinión')}</h2><p className="mt-0.5 text-sm text-fg-secondary">{t('{name} la leerá.', { name: order.location.name })}</p>{google}</section>;
    }
    return (
        <section className="rm-ticket mt-4 text-center">
            <h2 className="font-display text-xl font-semibold tracking-tight">{t('¿Cómo estuvo todo?')}</h2>
            <p className="mt-0.5 text-sm text-fg-secondary">{t('Solo lo ve el local.')}</p>
            <form onSubmit={send} className="mt-3">
                <div role="radiogroup" aria-label={t('¿Cómo estuvo todo?')} className="flex justify-center gap-1">
                    {RATING_LABEL.map((label, index) => (
                        <button key={label} type="button" role="radio" aria-checked={rating === index + 1} aria-label={t(label)} className="flex h-12 w-12 items-center justify-center rounded-full text-accent-ink" onClick={() => setRating(index + 1)}>
                            {index < rating ? <IconStarFilled size={30} aria-hidden /> : <IconStar size={30} stroke={1.4} aria-hidden />}
                        </button>
                    ))}
                </div>
                {rating > 0 ? (
                    <div className="mt-3 grid gap-3">
                        <p className="text-sm font-semibold">{t(RATING_LABEL[rating - 1])}</p>
                        <textarea className="form-input min-h-24 resize-none py-3" value={comment} maxLength={1000} aria-label={t('Cuéntanos más')} placeholder={`${t('Cuéntanos más')} (${t('opcional')})`} onChange={(event) => setComment(event.target.value)} />
                        {error ? <p role="alert" className="text-sm font-medium text-(--color-error)">{error}</p> : null}
                        <button type="submit" className="rm-cta w-full" disabled={busy}>{t(busy ? 'Enviando…' : 'Enviar opinión')}</button>
                    </div>
                ) : null}
            </form>
            {google}
        </section>
    );
}
