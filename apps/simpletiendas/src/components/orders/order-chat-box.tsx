'use client';

import { useCallback, useEffect, useState } from 'react';
import { IconMessage, IconSend, IconShieldCheck } from '@tabler/icons-react';
import type { TiendaOrderMessageView } from '@simple/types';
import { PanelButton } from '@simple/ui/panel';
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
            setError(res.error || 'No se pudo enviar el mensaje.');
            return;
        }
        setDraft('');
        setMessages((prev) => [...prev, res.data!.message]);
    };

    return (
        <section className="rounded-2xl border border-(--border) bg-(--surface) p-5">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-(--border) pb-3">
                <div className="flex items-center gap-2">
                    <IconMessage size={18} className="text-(--accent-ink)" />
                    <h3 className="text-sm font-bold text-(--fg)">
                        Canal directo con {counterpartName}
                    </h3>
                </div>
                <span className="inline-flex items-center gap-1 text-2xs text-(--fg-muted)">
                    <IconShieldCheck size={13} className="text-(--accent-ink)" />
                    Respaldo verificable del pedido
                </span>
            </div>

            <div className="max-h-64 space-y-2.5 overflow-y-auto rounded-xl bg-(--bg-subtle)/60 p-3 text-xs">
                {loading ? (
                    <p className="py-4 text-center text-(--fg-muted)">Cargando conversación…</p>
                ) : messages.length === 0 ? (
                    <p className="py-4 text-center text-(--fg-muted)">
                        Aún no hay mensajes en este pedido. Escribe aquí para coordinar horario de retiro, despacho o dudas.
                    </p>
                ) : (
                    messages.map((msg) => {
                        const mine = msg.senderRole === viewerRole;
                        return (
                            <div
                                key={msg.id}
                                className={`flex flex-col ${mine ? 'items-end' : 'items-start'}`}
                            >
                                <div
                                    className={`max-w-[85%] rounded-2xl px-3.5 py-2 ${
                                        mine
                                            ? 'bg-(--button-primary-bg) text-(--accent-contrast)'
                                            : 'border border-(--border) bg-(--surface) text-(--fg)'
                                    }`}
                                >
                                    <p className="whitespace-pre-line leading-4.5">{msg.body}</p>
                                </div>
                                <span className="mt-0.5 px-1 text-2xs text-(--fg-muted)">
                                    {msg.senderName} ·{' '}
                                    {new Date(msg.createdAt).toLocaleTimeString('es-CL', {
                                        hour: '2-digit',
                                        minute: '2-digit',
                                    })}
                                </span>
                            </div>
                        );
                    })
                )}
            </div>

            {error ? <p className="mt-2 text-xs text-error">{error}</p> : null}

            <form onSubmit={handleSend} className="mt-3 flex gap-2">
                <input
                    type="text"
                    value={draft}
                    onChange={(e) => setDraft(e.target.value)}
                    placeholder={`Escribe un mensaje a ${counterpartName}…`}
                    className="h-9 flex-1 rounded-xl border border-(--border) bg-(--bg) px-3 text-xs outline-none focus:border-(--accent)"
                />
                <PanelButton type="submit" variant="primary" disabled={sending || !draft.trim()} className="h-9 px-3.5 text-xs">
                    <IconSend size={14} className="mr-1" />
                    {sending ? 'Enviando…' : 'Enviar'}
                </PanelButton>
            </form>
        </section>
    );
}
