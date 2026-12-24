'use client';

import { useState } from 'react';

/** Respuesta corta de la tienda a una pregunta u opinión. */
export function ReplyForm({ label, onSend }: { label: string; onSend: (text: string) => Promise<void> }) {
    const [text, setText] = useState('');
    const [sending, setSending] = useState(false);
    const clean = text.trim();

    return (
        <form
            className="flex gap-2"
            onSubmit={async (event) => {
                event.preventDefault();
                if (!clean || sending) return;
                setSending(true);
                await onSend(clean);
                setSending(false);
            }}
        >
            <input value={text} onChange={(event) => setText(event.target.value)} placeholder={label} aria-label={label} className="form-input h-11 min-w-0 flex-1" />
            <button type="submit" className="simple-chip simple-chip--ink" disabled={!clean || sending}>{sending ? 'Enviando…' : 'Enviar'}</button>
        </form>
    );
}
