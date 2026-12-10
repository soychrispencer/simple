'use client';

import { useState } from 'react';
import { IconCheck } from '@tabler/icons-react';
import { joinPublicWaitlist } from '@/lib/tickets-api';

export function WaitlistCard({ eventSlug }: { eventSlug: string }) {
    const [name, setName] = useState('');
    const [email, setEmail] = useState('');
    const [busy, setBusy] = useState(false);
    const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);

    async function handleSubmit(e: React.FormEvent) {
        e.preventDefault();
        if (!name.trim() || !email.trim()) return;
        setBusy(true);
        setFeedback(null);
        try {
            await joinPublicWaitlist(eventSlug, {
                fullName: name.trim(),
                email: email.trim(),
                quantity: 1,
            });
            setFeedback({
                ok: true,
                text: 'Te anotamos en la lista de espera. Te avisaremos por correo si se liberan cupos.',
            });
            setName('');
            setEmail('');
        } catch (err) {
            setFeedback({
                ok: false,
                text: err instanceof Error ? err.message : 'No pudimos registrarte en la lista de espera.',
            });
        } finally {
            setBusy(false);
        }
    }

    return (
        <form onSubmit={handleSubmit} className="rounded-xl border border-(--border) bg-(--bg-subtle) p-4 space-y-2.5">
            <div>
                <p className="text-xs font-semibold text-(--fg)">¿Sin cupos? Únete a la lista de espera</p>
                <p className="text-[11px] text-(--fg-muted)">Te avisamos al instante si se liberan entradas.</p>
            </div>
            <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Tu nombre"
                className="form-input h-9 w-full rounded-[8px] text-xs"
            />
            <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="tu@correo.cl"
                className="form-input h-9 w-full rounded-[8px] text-xs"
            />
            <button
                type="submit"
                disabled={busy}
                className="h-9 w-full rounded-[8px] border border-(--border) bg-(--surface) text-xs font-semibold text-(--fg) transition hover:border-(--border-strong) disabled:opacity-50"
            >
                {busy ? 'Registrando…' : 'Avísame si se liberan entradas'}
            </button>
            {feedback ? (
                <p className={`flex items-start gap-1.5 text-[11px] ${feedback.ok ? 'text-(--accent-ink)' : 'text-(--color-error-text)'}`}>
                    {feedback.ok ? <IconCheck size={14} className="mt-0.5 shrink-0" /> : null}
                    <span>{feedback.text}</span>
                </p>
            ) : null}
        </form>
    );
}
