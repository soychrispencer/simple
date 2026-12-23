'use client';

import { useCallback, useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import Link from 'next/link';
import { IconAlertCircle, IconArrowLeft, IconBrandWhatsapp, IconCheck, IconChecks, IconClock, IconMicrophone, IconSend } from '@tabler/icons-react';
import { PanelButton, PanelNotice, PanelPageFrame, SkeletonList, useToast } from '@simple/ui/panel';
import { useLiveOrders } from '@/components/live-orders-context';
import { clockLabel, shortElapsedLabel, useNow } from '@/components/orders/use-now';
import { useResto } from '@/components/resto-context';
import { RestoPageHeader } from '@/components/ui/resto-page-header';
import { localToday } from '@/lib/local-time';
import { messagingApi, type RestoChat, type RestoChatDetail, type RestoChatMessage } from '@/lib/messaging-api';
import { useIdempotentKey } from '@/lib/use-idempotent-key';
import { settingsHref } from '@/lib/navigation';

type Filter = 'all' | 'waiting';
const who = (chat: Pick<RestoChat, 'name' | 'phone'>) => chat.name || chat.phone;

export default function MessagesPage() {
    const { activeLocation, can } = useResto();
    const live = useLiveOrders();
    const now = useNow();
    const [data, setData] = useState<{ connected: boolean; waiting: number; items: RestoChat[] } | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [filter, setFilter] = useState<Filter>('all');
    const [openId, setOpenId] = useState<string | null>(null);
    const locationId = activeLocation?.id ?? null;

    const load = useCallback(async () => {
        if (!locationId) return;
        const result = await messagingApi.chats(locationId);
        if (result.ok) setData(result.data);
        setError(result.ok ? null : result.error.message);
    }, [locationId]);
    useEffect(() => { setData(null); setOpenId(null); }, [locationId]);
    useEffect(() => void load(), [live.revision, load]);

    if (!activeLocation) return null;
    const items = data?.items.filter((chat) => filter === 'all' || chat.mode === 'person') ?? [];
    const { assistant } = activeLocation.settings.whatsapp;

    return (
        <PanelPageFrame>
            <div className={openId ? 'max-lg:hidden' : undefined}>
                <RestoPageHeader title="Mensajes" description={assistant ? 'El asistente responde, toma pedidos y reservas. Tú entras cuando haga falta.' : 'Lo que te escriben tus clientes, en un solo lugar.'} />
            </div>
            {error ? <PanelNotice tone="error" className="mt-6">{error}</PanelNotice> : null}
            {!data ? (error ? null : <div className="mt-8"><SkeletonList /></div>) : data.items.length === 0 ? (
                <div className="rp-empty-hero mt-8">
                    <span className="rp-empty-icon"><IconBrandWhatsapp size={26} stroke={1.7} /></span>
                    <h2 className="font-display text-xl font-semibold tracking-tight">{data.connected ? 'Todavía no te escriben' : 'Atiende WhatsApp desde aquí'}</h2>
                    <p className="max-w-md text-sm text-fg-secondary">{data.connected ? 'Cuando un cliente escriba a tu número, la conversación aparecerá aquí.' : 'Conecta el número de tu local: el asistente responde horarios y carta, y arma pedidos y reservas que el cliente confirma.'}</p>
                    {!data.connected && can('location:manage') ? <Link href={settingsHref('whatsapp')} className="rp-ghost-link">Conectar WhatsApp</Link> : null}
                </div>
            ) : (
                <>
                    {!data.connected ? <PanelNotice tone="warning" className="mt-6">WhatsApp está desconectado: no llegan mensajes nuevos. {can('location:manage') ? <Link href={settingsHref('whatsapp')} className="font-semibold underline underline-offset-4">Conectar en Ajustes</Link> : 'Avísale al dueño.'}</PanelNotice> : null}
                    <div className="rw-layout mt-6" data-open={openId !== null}>
                        <section className="rw-list" aria-label="Conversaciones">
                            <div className="ro-segment mb-3" role="tablist" aria-label="Filtrar conversaciones">
                                <button type="button" role="tab" aria-selected={filter === 'all'} onClick={() => setFilter('all')}>Todas</button>
                                <button type="button" role="tab" aria-selected={filter === 'waiting'} onClick={() => setFilter('waiting')}>Las atiendes tú{data.waiting > 0 ? ` · ${data.waiting}` : ''}</button>
                            </div>
                            {items.length === 0 ? <p className="ro-empty">El asistente tiene todo bajo control.</p> : (
                                <ul className="rp-surface rp-list grid-cols-1">
                                    {items.map((chat) => (
                                        <li key={chat.id} className="min-w-0">
                                            <button type="button" className="rw-chat" aria-current={openId === chat.id} onClick={() => setOpenId(chat.id)}>
                                                <span className="min-w-0 flex-1">
                                                    <span className="flex items-baseline gap-2"><span className="truncate text-sm font-semibold">{who(chat)}</span><span className="ml-auto shrink-0 text-xs text-fg-muted tabular-nums">{shortElapsedLabel(chat.lastMessageAt, now)}</span></span>
                                                    <span className="mt-0.5 flex items-center gap-2"><span className="min-w-0 flex-1 truncate text-[13px] text-fg-muted">{chat.previewAuthor === 'staff' ? 'Tú: ' : chat.previewAuthor === 'assistant' ? 'Asistente: ' : ''}{chat.preview}</span>{chat.mode === 'person' && chat.unread > 0 ? <span className="rw-unread" aria-label={`${chat.unread} sin leer`}>{chat.unread}</span> : null}</span>
                                                </span>
                                            </button>
                                        </li>
                                    ))}
                                </ul>
                            )}
                        </section>
                        {openId ? <Thread key={openId} locationId={activeLocation.id} timezone={activeLocation.timezone} chatId={openId} revision={live.revision} assistantOn={assistant} onBack={() => setOpenId(null)} onChanged={load} /> : <div className="rw-thread grid-rows-none! place-content-center text-center text-sm text-fg-muted max-lg:hidden!">Elige una conversación.</div>}
                    </div>
                </>
            )}
        </PanelPageFrame>
    );
}

function Status({ message }: { message: RestoChatMessage }) {
    if (message.status === 'failed') return <span className="flex items-center gap-1 text-(--color-error)"><IconAlertCircle size={14} /> No se envió</span>;
    if (message.status === 'queued') return <IconClock size={14} aria-label="Enviando" />;
    if (message.status === 'sent') return <IconCheck size={14} aria-label="Enviado" />;
    return <IconChecks size={14} className={message.status === 'read' ? 'text-sky-600 dark:text-sky-400' : undefined} aria-label={message.status === 'read' ? 'Leído' : 'Entregado'} />;
}

function Thread({ locationId, timezone, chatId, revision, assistantOn, onBack, onChanged }: { locationId: string; timezone: string; chatId: string; revision: number; assistantOn: boolean; onBack: () => void; onChanged: () => Promise<void> }) {
    const { toast } = useToast();
    const [chat, setChat] = useState<RestoChatDetail | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [body, setBody] = useState('');
    const [busy, setBusy] = useState(false);
    const { keyFor, reset } = useIdempotentKey('chat-reply');
    const end = useRef<HTMLDivElement>(null);

    const load = useCallback(async () => {
        const result = await messagingApi.chat(locationId, chatId);
        if (!result.ok) return setError(result.error.message);
        setChat(result.data);
        setError(null);
        // Verla la marca como leída, salvo que la pestaña esté en segundo plano.
        if (result.data.unread > 0 && document.visibilityState === 'visible') {
            await messagingApi.markRead(locationId, chatId);
            void onChanged();
        }
    }, [chatId, locationId, onChanged]);
    useEffect(() => void load(), [load, revision]);
    const last = chat?.messages.at(-1)?.id;
    useEffect(() => { void end.current?.scrollIntoView({ block: 'nearest' }); }, [last]);

    async function send(event?: FormEvent) {
        event?.preventDefault();
        const text = body.trim();
        if (!text || busy) return;
        setBusy(true);
        const result = await messagingApi.reply(locationId, chatId, text, keyFor(text));
        setBusy(false);
        if (!result.ok) return toast(result.error.message, 'error');
        reset();
        setBody('');
        void load();
        void onChanged();
    }
    async function changeMode(mode: 'assistant' | 'person') {
        setBusy(true);
        const result = await messagingApi.setMode(locationId, chatId, mode);
        setBusy(false);
        toast(result.ok ? (mode === 'person' ? 'Ahora respondes tú.' : 'El asistente sigue desde el próximo mensaje.') : result.error.message, result.ok ? 'success' : 'error');
        void load();
        void onChanged();
    }
    const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
        if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) { event.preventDefault(); void send(); }
    };

    if (!chat) return <section className="rw-thread p-5">{error ? <PanelNotice tone="error">{error}</PanelNotice> : <SkeletonList />}</section>;
    const byAssistant = chat.mode === 'assistant';
    const day = (iso: string) => localToday(timezone, new Date(iso));
    const today = localToday(timezone, new Date());
    return (
        <section className="rw-thread" aria-label={`Conversación con ${who(chat)}`}>
            <header className="flex items-center gap-3 border-b border-border px-4 py-3">
                <button type="button" className="rt-chip lg:hidden" aria-label="Volver a las conversaciones" onClick={onBack}><IconArrowLeft size={18} /></button>
                <div className="min-w-0 flex-1">
                    <h2 className="truncate text-sm font-semibold">{who(chat)}</h2>
                    <p className="truncate text-[13px] text-fg-muted">{chat.name ? chat.phone : 'WhatsApp'}{chat.lastOrder ? ` · Pedido #${chat.lastOrder.number}` : ''}</p>
                </div>
                {byAssistant ? <PanelButton variant="secondary" className="h-10 px-4" disabled={busy} onClick={() => void changeMode('person')}>Atender yo</PanelButton>
                    : assistantOn ? <PanelButton variant="secondary" className="h-10 px-4" disabled={busy} onClick={() => void changeMode('assistant')}>Dejar al asistente</PanelButton> : null}
            </header>
            <div className="rw-messages" role="log" aria-live="polite">
                {chat.messages.map((message, index) => {
                    const previous = chat.messages[index - 1];
                    const date = day(message.createdAt);
                    return (
                        <div key={message.id} className="contents">
                            {!previous || day(previous.createdAt) !== date ? <p className="self-center py-2 text-xs text-fg-muted">{date === today ? 'Hoy' : new Intl.DateTimeFormat('es-CL', { day: 'numeric', month: 'long', timeZone: timezone }).format(new Date(message.createdAt))}</p> : null}
                            <div className="rw-bubble" data-author={message.author}>
                                {message.author !== 'customer' && previous?.author !== message.author ? <p className="mb-1 text-xs font-semibold text-fg-secondary">{message.author === 'assistant' ? 'Asistente' : message.sentBy ?? 'Equipo'}</p> : null}
                                {message.kind === 'audio' ? <p className="mb-1 flex items-center gap-1 text-xs text-fg-muted"><IconMicrophone size={14} /> Mensaje de voz</p> : null}
                                <p className="whitespace-pre-wrap break-words">{message.body || (message.kind === 'audio' ? 'No se pudo transcribir. Escúchalo en el teléfono.' : 'Envió un archivo. Míralo en el teléfono.')}</p>
                                {message.buttons.length > 0 ? <p className="mt-2 flex flex-wrap gap-1.5">{message.buttons.map((title) => <span key={title} className="rounded-lg border border-border px-2 py-1 text-xs">{title}</span>)}</p> : null}
                                <p className="mt-1 flex items-center justify-end gap-1.5 text-[11px] text-fg-muted tabular-nums">{clockLabel(message.createdAt, timezone)}{message.author === 'customer' ? null : <Status message={message} />}</p>
                                {message.error ? <p className="mt-1 text-xs text-(--color-error)">{message.error}</p> : null}
                            </div>
                        </div>
                    );
                })}
                <div ref={end} />
            </div>
            <footer className="border-t border-border p-3">
                {!chat.replyUntil ? <p className="px-1 py-2 text-[13px] text-fg-muted">Pasaron más de 24 horas desde su último mensaje. WhatsApp permite responder cuando vuelva a escribir.</p> : (
                    <form className="flex items-end gap-2" onSubmit={(event) => void send(event)}>
                        <textarea className="form-textarea max-h-40 min-h-11 flex-1 resize-none" rows={1} maxLength={4000} value={body} placeholder={byAssistant ? 'Escribe para atender tú' : 'Escribe un mensaje'} aria-label="Mensaje" onChange={(event) => setBody(event.target.value)} onKeyDown={onKeyDown} />
                        <PanelButton type="submit" variant="primary" className="size-11 shrink-0 p-0!" ariaLabel="Enviar" loading={busy} disabled={!body.trim()}><IconSend size={18} /></PanelButton>
                    </form>
                )}
            </footer>
        </section>
    );
}
