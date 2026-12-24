'use client';

import Link from 'next/link';
import { IconAlertCircle, IconLock } from '@tabler/icons-react';
import type { TicketAnswerMap, TicketEventQuestion } from '@simple/types';
import { formatClp } from '@/lib/format';
import type { Checkout } from './use-checkout';

function QuestionFields({ questions, answers, onChange, idPrefix }: { questions: TicketEventQuestion[]; answers: TicketAnswerMap; onChange: (next: TicketAnswerMap) => void; idPrefix: string }) {
    return (
        <>
            {questions.map((q) => {
                const id = `${idPrefix}-${q.id}`;
                const value = answers[q.id];
                const set = (v: string | boolean) => onChange({ ...answers, [q.id]: v });
                if (q.type === 'checkbox') {
                    return (
                        <label key={q.id} className="tk-check">
                            <input type="checkbox" required={q.required} checked={value === true} onChange={(e) => set(e.target.checked)} />
                            <span>{q.label}{q.required ? ' *' : ''}</span>
                        </label>
                    );
                }
                return (
                    <div key={q.id}>
                        <label className="tk-label" htmlFor={id}>{q.label}{q.required ? ' *' : ''}</label>
                        {q.type === 'select' ? (
                            <select id={id} required={q.required} className="tk-input" value={typeof value === 'string' ? value : ''} onChange={(e) => set(e.target.value)}>
                                <option value="">Elige una opción</option>
                                {q.options.map((o) => <option key={o} value={o}>{o}</option>)}
                            </select>
                        ) : (
                            <input id={id} required={q.required} maxLength={1000} className="tk-input" value={typeof value === 'string' ? value : ''} onChange={(e) => set(e.target.value)} />
                        )}
                    </div>
                );
            })}
        </>
    );
}

export function CheckoutBuyerForm({ checkout }: { checkout: Checkout }) {
    const { event, settings, buyer, setBuyer, answers, setAnswers, attendees, setAttendee, attendeeSlots, attendeeQuestions, total, quote, resale, paymentMethod, setPaymentMethod, submitting, error } = checkout;
    const orderQuestions = resale ? [] : settings.questions.filter((q) => q.scope === 'order');
    const canTransfer = Boolean(event.organizer?.acceptsBankTransfer);
    const canCard = event.organizer?.mpConnected !== false;
    const method = paymentMethod;

    return (
        <form
            onSubmit={(e) => { e.preventDefault(); void checkout.submit(); }}
            className="mt-4 space-y-4"
        >
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                    <label className="tk-label" htmlFor="buyer-first">Nombre *</label>
                    <input id="buyer-first" required autoComplete="given-name" className="tk-input" value={buyer.firstName} onChange={(e) => setBuyer({ ...buyer, firstName: e.target.value })} />
                </div>
                <div>
                    <label className="tk-label" htmlFor="buyer-last">Apellido *</label>
                    <input id="buyer-last" required autoComplete="family-name" className="tk-input" value={buyer.lastName} onChange={(e) => setBuyer({ ...buyer, lastName: e.target.value })} />
                </div>
            </div>
            <div>
                <label className="tk-label" htmlFor="buyer-email">Correo *</label>
                <input id="buyer-email" type="email" required autoComplete="email" className="tk-input" value={buyer.email} onChange={(e) => setBuyer({ ...buyer, email: e.target.value })} />
                <p className="tk-hint">Aquí llegan tus entradas. Revísalo bien.</p>
            </div>
            <div>
                <label className="tk-label" htmlFor="buyer-phone">Teléfono (opcional)</label>
                <input id="buyer-phone" type="tel" autoComplete="tel" className="tk-input" value={buyer.phone} onChange={(e) => setBuyer({ ...buyer, phone: e.target.value })} />
            </div>

            <QuestionFields questions={orderQuestions} answers={answers} onChange={setAnswers} idPrefix="order" />

            {attendeeSlots.length ? (
                <fieldset className="space-y-3">
                    <legend className="text-sm font-semibold text-(--fg)">Quiénes asisten</legend>
                    {attendeeSlots.map((slot, index) => {
                        const a = attendees[slot.key] ?? { firstName: '', lastName: '', email: '', answers: {} };
                        return (
                            <div key={slot.key} className="tk-panel space-y-2.5">
                                <div className="flex items-center justify-between gap-2">
                                    <p className="text-xs font-semibold text-(--fg-secondary)">{slot.label}</p>
                                    {index === 0 ? (
                                        <button type="button" className="text-xs font-semibold text-(--accent-ink) underline" onClick={() => setAttendee(slot.key, { firstName: buyer.firstName, lastName: buyer.lastName, email: buyer.email })}>Soy yo</button>
                                    ) : null}
                                </div>
                                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                                    <input required aria-label={`Nombre, ${slot.label}`} placeholder="Nombre" className="tk-input" value={a.firstName} onChange={(e) => setAttendee(slot.key, { firstName: e.target.value })} />
                                    <input required aria-label={`Apellido, ${slot.label}`} placeholder="Apellido" className="tk-input" value={a.lastName} onChange={(e) => setAttendee(slot.key, { lastName: e.target.value })} />
                                </div>
                                <input type="email" aria-label={`Correo, ${slot.label}`} placeholder="Correo (opcional, le enviamos su entrada)" className="tk-input" value={a.email} onChange={(e) => setAttendee(slot.key, { email: e.target.value })} />
                                <QuestionFields questions={attendeeQuestions} answers={a.answers} onChange={(next) => setAttendee(slot.key, { answers: next })} idPrefix={slot.key} />
                            </div>
                        );
                    })}
                </fieldset>
            ) : null}

            {settings.donationsEnabled && !resale ? (
                <fieldset className="tk-panel space-y-2">
                    <legend className="sr-only">Aporte voluntario</legend>
                    <p className="text-xs font-semibold text-(--fg)">{settings.donationLabel} (opcional)</p>
                    <div className="flex flex-wrap gap-2">
                        {[0, 1000, 2000, 5000].map((amount) => (
                            <button key={amount} type="button" className="tk-btn-ghost tickets-nums" aria-pressed={checkout.donation === amount} onClick={() => checkout.setDonation(amount)}>
                                {amount ? formatClp(amount) : 'Ahora no'}
                            </button>
                        ))}
                        <input type="number" min={0} step={500} inputMode="numeric" aria-label="Otro monto" placeholder="Otro monto" className="tk-input tickets-nums max-w-32"
                            value={checkout.donation || ''} onChange={(e) => checkout.setDonation(Math.max(0, Math.round(Number(e.target.value) || 0)))} />
                    </div>
                </fieldset>
            ) : null}

            {!resale && ((quote?.total ?? 0) > 0 || checkout.appliedGiftCard) ? (
                <div>
                    <label className="tk-label" htmlFor="gift-card">¿Tienes una tarjeta de regalo o saldo a favor?</label>
                    <div className="flex gap-2">
                        <input id="gift-card" className="tk-input uppercase" value={checkout.giftCardCode} onChange={(e) => checkout.setGiftCardCode(e.target.value)} />
                        <button type="button" className="tk-btn-ghost" onClick={checkout.applyGiftCard}>Usar</button>
                    </div>
                    {quote?.giftCardError ? <p className="tk-hint text-(--color-error-text)">{quote.giftCardError}</p> : null}
                    {quote?.giftCardAmount ? <p className="tk-hint text-(--accent-ink)">Se descuentan {formatClp(quote.giftCardAmount)} de tu tarjeta.</p> : null}
                </div>
            ) : null}

            {total > 0 && canTransfer ? (
                <fieldset className="space-y-2.5">
                    <legend className="tk-label">Medio de pago</legend>
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                        {([['mercadopago', 'Mercado Pago', 'Tarjetas y saldo. Entradas al instante.'], ['bank_transfer', 'Transferencia', 'El organizador la confirma.']] as const)
                            .filter(([value]) => value === 'bank_transfer' || canCard)
                            .map(([value, title, detail]) => (
                                <button key={value} type="button" aria-pressed={method === value} onClick={() => setPaymentMethod(value)}
                                    className={`rounded-xl border p-3 text-left text-sm transition ${method === value ? 'border-(--accent) bg-(--accent-soft) font-semibold text-(--fg)' : 'border-(--border) bg-(--surface) text-(--fg-secondary)'}`}>
                                    {title}<span className="mt-0.5 block text-2xs font-normal text-(--fg-muted)">{detail}</span>
                                </button>
                            ))}
                    </div>
                    {method === 'bank_transfer' ? (
                        <>
                            <p className="tk-hint">Verás los datos de la cuenta al reservar. Tu cupo queda guardado 24 horas.</p>
                            <input aria-label="Referencia de la transferencia" placeholder="Nombre de quien transfiere (opcional)" className="tk-input" value={checkout.transferReference} onChange={(e) => checkout.setTransferReference(e.target.value)} />
                        </>
                    ) : null}
                </fieldset>
            ) : null}

            <div className="space-y-2">
                <label className="tk-check">
                    <input type="checkbox" checked={checkout.acceptTerms} onChange={(e) => checkout.setAcceptTerms(e.target.checked)} />
                    <span>Acepto los <Link href="/terminos" target="_blank" className="underline">términos</Link> y la <Link href="/privacidad" target="_blank" className="underline">política de privacidad</Link>.</span>
                </label>
                <label className="tk-check">
                    <input type="checkbox" checked={checkout.marketingOptIn} onChange={(e) => checkout.setMarketingOptIn(e.target.checked)} />
                    <span>Quiero enterarme de próximos eventos de este organizador.</span>
                </label>
            </div>

            {error ? <p role="alert" className="tk-error"><IconAlertCircle size={16} className="shrink-0" />{error}</p> : null}
            <button type="submit" disabled={submitting || !checkout.ready} className="tk-btn w-full">
                <IconLock size={15} />
                {submitting ? 'Reservando…' : total === 0 ? 'Confirmar entradas' : method === 'bank_transfer' ? `Reservar por ${formatClp(total)}` : `Pagar ${formatClp(total)}`}
            </button>
        </form>
    );
}
