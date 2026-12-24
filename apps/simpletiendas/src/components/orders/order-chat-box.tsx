'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { TiendaOrderMessageView } from '@simple/types';
import { tiendasFetch } from '@/lib/tiendas-api';

export function OrderChatBox({
    orderId,
    viewerRole,
    counterpartName,
}: {
    orderId: string;
    viewerRole: 'buyer' | 'seller';
    counterpartName: string;
}) {
    const [messages, setMessages] = useState<TiendaOrderMessageView[]>([]);
    const [loading, setLoading] = useState(true);
    const [draft, setDraft] = useState('');
    const [sending, setSending] = useState(false);
    const [error, setError] = useState('');
    const listRef = useRef<HTMLDivElement>(null);

    // Siempre a la vista el último mensaje, sin mover la página.
    useEffect(() => {
        listRef.current?.scrollTo({ top: listRef.current.scrollHeight });
    }, [messages.length]);

    const loadMessages = useCallback(async () => {
        const res = await tiendasFetch<{ messages: TiendaOrderMessageView[] }>(
            `/api/tiendas/orders/${encodeURIComponent(orderId)}/messages`,
        );
        if (res.ok && res.data?.messages) {
            setMessages(res.data.messages);
        }
        setLoading(false);
    }, [orderId]);

    useEffect(() => {
        void loadMessages();
        const timer = window.setInterval(() => {
            void loadMessages();
        }, 12_000);
        return () => window.clearInterval(timer);
    }, [loadMessages]);

    const handleSend = async (e: React.FormEvent) => {
        e.preventDefault();
        const clean = draft.trim();
        if (!clean) return;
        setSending(true);
        setError('');
        const res = await tiendasFetch<{ message: TiendaOrderMessageView }>(
            `/api/tiendas/orders/${encodeURIComponent(orderId)}/messages`,
            {
                method: 'POST',
                body: JSON.stringify({ body: clean }),
            },
        );
        setSending(false);
        if (!res.ok || !res.data?.message) {
            setError(res.error || 'No pudimos enviar el mensaje.');
            return;
        }
        setDraft('');
        setMessages((prev) => [...prev, res.data!.message]);
    };

    return (
        <section className="grid gap-3 rounded-[1.25rem] bg-(--bg-subtle) p-4" aria-label={`Mensajes con ${counterpartName}`}>
            <div ref={listRef} className="grid max-h-72 gap-2 overflow-y-auto">
                {loading ? <p className="text-(--fg-muted)">Cargando…</p> : messages.length === 0 ? (
                    <p className="text-(--fg-muted)">Escríbele a {counterpartName} por este pedido.</p>
                ) : messages.map((message) => {
                    const mine = message.senderRole === viewerRole;
                    return (
                        <div key={message.id} className={`grid max-w-[85%] gap-1 ${mine ? 'justify-self-end' : 'justify-self-start'}`}>
                            <p className={`rounded-[1.25rem] px-4 py-2.5 whitespace-pre-line ${mine ? 'bg-(--fg) text-(--bg)' : 'bg-(--surface)'}`}>{message.body}</p>
                            <p className={`px-2 text-xs text-(--fg-muted) ${mine ? 'text-right' : ''}`}>{new Date(message.createdAt).toLocaleTimeString('es-CL', { hour: '2-digit', minute: '2-digit' })}</p>
                        </div>
                    );
                })}
            </div>
            {error ? <p className="text-(--color-error)" role="alert">{error}</p> : null}
            <form onSubmit={handleSend} className="flex gap-2">
                <input type="text" value={draft} onChange={(event) => setDraft(event.target.value)} placeholder="Mensaje" aria-label={`Mensaje para ${counterpartName}`} className="form-input h-11 min-w-0 flex-1 bg-(--surface)!" />
                <button type="submit" className="simple-chip simple-chip--ink" disabled={sending || !draft.trim()}>{sending ? 'Enviando…' : 'Enviar'}</button>
            </form>
        </section>
    );
}
