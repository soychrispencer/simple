'use client';

import { useState } from 'react';
import { IconCheck } from '@tabler/icons-react';
import type { TicketTicketTypeView } from '@simple/types';
import { joinPublicWaitlist } from '@/lib/tickets-api';

export function WaitlistCard({ eventSlug, types }: { eventSlug: string; types: TicketTicketTypeView[] }) {
    const [form, setForm] = useState({ fullName: '', email: '', ticketTypeId: '', quantity: 1 });
    const [busy, setBusy] = useState(false);
    const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);

    async function submit(e: React.FormEvent) {
        e.preventDefault();
        setBusy(true);
        setFeedback(null);
        try {
            await joinPublicWaitlist(eventSlug, { ...form, ticketTypeId: form.ticketTypeId || null });
            setFeedback({ ok: true, text: 'Listo. Te escribiremos por orden de llegada en cuanto se liberen cupos.' });
        } catch (err) {
            setFeedback({ ok: false, text: err instanceof Error ? err.message : 'No pudimos anotarte en la lista de espera.' });
        } finally {
            setBusy(false);
        }
    }

    if (feedback?.ok) return <p role="status" className="tk-ok"><IconCheck size={15} className="shrink-0" />{feedback.text}</p>;
    return (
        <form onSubmit={submit} className="tk-panel space-y-2.5">
            <div>
                <p className="text-sm font-semibold text-(--fg)">Lista de espera</p>
                <p className="text-xs text-(--fg-muted)">Si se liberan entradas, te avisamos por correo.</p>
            </div>
            <input required minLength={2} aria-label="Tu nombre" placeholder="Tu nombre" className="tk-input" value={form.fullName} onChange={(e) => setForm({ ...form, fullName: e.target.value })} />
            <input required type="email" aria-label="Tu correo" placeholder="tu@correo.cl" className="tk-input" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
            <div className="flex gap-2">
                <select aria-label="Tipo de entrada" className="tk-input min-w-0 flex-1" value={form.ticketTypeId} onChange={(e) => setForm({ ...form, ticketTypeId: e.target.value })}>
                    <option value="">Cualquier entrada</option>
                    {types.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
                </select>
                <select aria-label="Cantidad" className="form-input tickets-nums h-10 shrink-0 rounded-[10px] text-sm" value={form.quantity} onChange={(e) => setForm({ ...form, quantity: Number(e.target.value) })}>
                    {[1, 2, 3, 4, 5, 6].map((n) => <option key={n} value={n}>{n}</option>)}
                </select>
            </div>
            {feedback ? <p className="tk-error">{feedback.text}</p> : null}
            <button type="submit" disabled={busy} className="tk-btn-ghost w-full">{busy ? 'Anotando…' : 'Avísame'}</button>
        </form>
    );
}
