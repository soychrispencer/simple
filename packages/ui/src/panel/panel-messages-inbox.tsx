'use client';

import { useEffect, useMemo, useState, type FormEvent, type ReactNode } from 'react';
import { useSearchParams } from 'next/navigation';
import { IconArchive, IconArrowLeft, IconBan, IconExternalLink } from '@tabler/icons-react';
import {
    fetchMessageThreadDetail,
    fetchMessageThreads,
    sendThreadMessage,
    updateMessageThreadState,
    fetchMessageThreadByContext,
    submitContextConversation,
    notifyPanelMessagesChanged,
    type MessageContextType,
    type MessageEntry,
    type MessageThread,
    type MessageVertical,
} from '@simple/utils';
import { PanelButton } from './panel-button.js';
import { PanelCard } from './panel-card.js';
import { PanelEmptyState, PanelPageHeader } from './panel-display.js';
import { SimpleMenu } from '../layout/simple-menu.js';
import { SimpleTabs } from '../layout/simple-tabs.js';
import { PanelSearchField } from './panel-navigation.js';
import { personInitials } from './panel-people.js';

export type PanelMessagesCopy = {
    emptyInbox: string;
    emptyArchived: string;
    emptySpam: string;
    contextLabel: string;
    viewContextLink: string;
};

const DEFAULT_COPY: Record<MessageVertical, PanelMessagesCopy> = {
    autos: {
        emptyInbox: 'Cuando un comprador te escriba desde una publicación aparecerá aquí.',
        emptyArchived: 'Todavía no has archivado conversaciones.',
        emptySpam: 'No hay conversaciones marcadas como spam.',
        contextLabel: 'Publicación',
        viewContextLink: 'Ver publicación',
    },
    propiedades: {
        emptyInbox: 'Cuando un interesado te escriba desde una propiedad aparecerá aquí.',
        emptyArchived: 'Todavía no has archivado conversaciones.',
        emptySpam: 'No hay conversaciones marcadas como spam.',
        contextLabel: 'Publicación',
        viewContextLink: 'Ver publicación',
    },
    agenda: {
        emptyInbox: 'Cuando un cliente te escriba desde tu perfil o una reserva aparecerá aquí.',
        emptyArchived: 'Todavía no has archivado conversaciones.',
        emptySpam: 'No hay conversaciones marcadas como spam.',
        contextLabel: 'Consulta',
        viewContextLink: 'Ver cita',
    },
    serenatas: {
        emptyInbox: 'Cuando un cliente te escriba desde una solicitud aparecerá aquí.',
        emptyArchived: 'Todavía no has archivado conversaciones.',
        emptySpam: 'No hay conversaciones marcadas como spam.',
        contextLabel: 'Solicitud',
        viewContextLink: 'Ver solicitud',
    },
};

export type PanelMessagesInboxProps = {
    vertical: MessageVertical;
    copy?: Partial<PanelMessagesCopy>;
    className?: string;
    headerActions?: ReactNode;
};

export function PanelMessagesInbox({ vertical, copy, className, headerActions }: PanelMessagesInboxProps) {
    const text = { ...DEFAULT_COPY[vertical], ...copy };
    const searchParams = useSearchParams();
    const initialThreadId = searchParams.get('thread');
    const contextType = searchParams.get('contextType') as MessageContextType | null;
    const contextId = searchParams.get('contextId');
    const [threads, setThreads] = useState<MessageThread[]>([]);
    const [folder, setFolder] = useState<MessageThread['folder']>('inbox');
    const [loading, setLoading] = useState(true);
    const [selectedId, setSelectedId] = useState<string | null>(initialThreadId);
    const [query, setQuery] = useState('');
    const [detailLoading, setDetailLoading] = useState(false);
    const [entries, setEntries] = useState<MessageEntry[]>([]);
    const [selectedThread, setSelectedThread] = useState<MessageThread | null>(null);
    // La persona abrió una conversación (o llegó a una desde un aviso).
    const [opened, setOpened] = useState(Boolean(initialThreadId));
    const [draft, setDraft] = useState('');
    const [sending, setSending] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [contextDraft, setContextDraft] = useState('');
    const [contextSending, setContextSending] = useState(false);

    useEffect(() => {
        let active = true;
        const run = async () => {
            setLoading(true);
            const items = await fetchMessageThreads(vertical, folder);
            if (!active) return;
            setThreads(items);
            setLoading(false);
        };
        void run();
        return () => {
            active = false;
        };
    }, [folder, vertical]);

    useEffect(() => {
        if (!contextType || !contextId || initialThreadId) return;
        let active = true;
        void fetchMessageThreadByContext(vertical, contextType, contextId).then((thread) => {
            if (!active || !thread) return;
            setSelectedId(thread.id);
            setOpened(true);
        });
        return () => {
            active = false;
        };
    }, [contextType, contextId, initialThreadId, vertical]);

    useEffect(() => {
        let active = true;
        const interval = window.setInterval(() => {
            if (document.visibilityState !== 'visible') return;
            void fetchMessageThreads(vertical, folder).then((items) => {
                if (active) setThreads(items);
            });
            if (selectedId) {
                void fetchMessageThreadDetail(vertical, selectedId).then((detail) => {
                    if (!active || !detail) return;
                    setSelectedThread(detail.item);
                    setEntries(detail.entries);
                });
            }
        }, 30_000);
        return () => {
            active = false;
            window.clearInterval(interval);
        };
    }, [folder, selectedId, vertical]);

    const filtered = useMemo(() => {
        const normalized = query.trim().toLowerCase();
        if (!normalized) return threads;
        return threads.filter((item) =>
            item.listing?.title.toLowerCase().includes(normalized)
            || item.counterpart?.name.toLowerCase().includes(normalized)
            || item.lastMessagePreview?.toLowerCase().includes(normalized)
        );
    }, [query, threads]);

    useEffect(() => {
        if (filtered.length === 0) {
            if (initialThreadId && selectedId === initialThreadId) return;
            setSelectedId(null);
            setSelectedThread(null);
            setEntries([]);
            return;
        }
        if (initialThreadId && selectedId === initialThreadId) {
            setSelectedId(initialThreadId);
            return;
        }
        if (!selectedId || !filtered.some((item) => item.id === selectedId)) {
            // En el celular no se abre ninguna sola: quedaría leída sin haberla visto.
            setSelectedId(window.matchMedia('(min-width: 1280px)').matches ? filtered[0]?.id ?? null : null);
        }
    }, [filtered, initialThreadId, selectedId]);

    useEffect(() => {
        if (!selectedId) {
            setSelectedThread(null);
            setEntries([]);
            return;
        }
        let active = true;
        setDetailLoading(true);
        setError(null);
        const run = async () => {
            const detail = await fetchMessageThreadDetail(vertical, selectedId);
            if (!active) return;
            setSelectedThread(detail?.item ?? null);
            setEntries(detail?.entries ?? []);
            setDetailLoading(false);
        };
        void run();
        return () => {
            active = false;
        };
    }, [selectedId, vertical]);

    async function handleSend(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        if (!selectedId || !draft.trim()) return;
        setSending(true);
        setError(null);
        const result = await sendThreadMessage(vertical, selectedId, draft.trim());
        setSending(false);
        if (!result.ok || !result.item || !result.entry) {
            setError(result.error || 'No pudimos enviar el mensaje.');
            return;
        }

        setDraft('');
        setSelectedThread(result.item);
        setEntries((current) => [...current, result.entry!]);
        setThreads((current) => [result.item!, ...current.filter((item) => item.id !== result.item!.id)]);
        if (result.item.folder !== folder) {
            setFolder(result.item.folder);
        }
        notifyPanelMessagesChanged();
    }

    async function handleContextStart(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        if (!contextType || !contextId || !contextDraft.trim()) return;
        setContextSending(true);
        setError(null);
        const result = await submitContextConversation(contextType, contextId, contextDraft.trim());
        setContextSending(false);
        if (!result.ok || !result.thread) {
            setError(result.error || 'No pudimos iniciar la conversación.');
            return;
        }
        setContextDraft('');
        setSelectedId(result.thread.id);
        setOpened(true);
        setSelectedThread(result.thread);
        setThreads((current) => [result.thread!, ...current.filter((item) => item.id !== result.thread!.id)]);
        notifyPanelMessagesChanged();
    }

    async function handleThreadAction(action: 'archive' | 'unarchive' | 'spam' | 'unspam') {
        if (!selectedId) return;
        setError(null);
        const result = await updateMessageThreadState(vertical, selectedId, action);
        if (!result.ok || !result.item) {
            setError(result.error || 'No pudimos actualizar la conversación.');
            return;
        }

        setSelectedThread(result.item);
        setThreads((current) => {
            const next = current.filter((item) => item.id !== result.item!.id);
            if (result.item!.folder === folder) {
                return [result.item!, ...next];
            }
            return next;
        });
        if (result.item.folder !== folder) {
            setFolder(result.item.folder);
        }
    }

    const emptyFolderDescription =
        folder === 'inbox' ? text.emptyInbox : folder === 'archived' ? text.emptyArchived : text.emptySpam;

    const startsNew = !selectedId && Boolean(contextType && contextId);
    const hasList = loading || filtered.length > 0;
    const unread = folder === 'inbox' ? threads.reduce((sum, thread) => sum + thread.unreadCount, 0) : 0;
    // En el celular se ve la lista o la conversación, no las dos.
    const reading = startsNew || opened;

    const openThread = (id: string) => {
        setSelectedId(id);
        setOpened(true);
    };

    return (
        <div className={className ?? 'container-app panel-page py-4 lg:pt-0 lg:pb-8'}>
            <div className={reading ? 'max-xl:hidden' : undefined}>
                <PanelPageHeader
                    title={unread > 0 ? `${unread} ${unread === 1 ? 'mensaje' : 'mensajes'} sin leer` : 'Mensajes'}
                    actions={headerActions}
                />
                <div className="flex flex-wrap items-center gap-3">
                    <PanelSearchField className="w-full sm:w-80" placeholder="Buscar conversación" value={query} onChange={setQuery} />
                    <SimpleTabs
                        filter
                        bleed={false}
                        label="Carpetas de mensajes"
                        value={folder}
                        onChange={(next) => { setFolder(next); setOpened(false); }}
                        items={[{ id: 'inbox', label: 'Recibidos' }, { id: 'archived', label: 'Archivados' }, { id: 'spam', label: 'No deseados' }]}
                    />
                </div>
            </div>

            {!hasList && !startsNew && !selectedId ? (
                <PanelCard className="mt-5"><PanelEmptyState title={query ? 'Sin resultados' : 'Sin conversaciones'} description={query ? `Nada coincide con «${query}».` : emptyFolderDescription} /></PanelCard>
            ) : (
                <div className="mt-5 grid grid-cols-[minmax(0,1fr)] gap-4 xl:grid-cols-[minmax(320px,0.9fr)_minmax(0,1.4fr)] xl:items-start">
                    <section className={`simple-card px-5 py-2 ${reading ? 'max-xl:hidden' : ''}`} aria-label="Conversaciones">
                        {loading ? <p className="py-6 text-(--fg-muted)">Cargando conversaciones…</p> : filtered.length === 0 ? (
                            <p className="py-6 text-(--fg-muted)">{emptyFolderDescription}</p>
                        ) : (
                            <ul>
                                {filtered.map((thread) => (
                                    <li key={thread.id} className="simple-row">
                                        <button type="button" onClick={() => openThread(thread.id)} aria-current={thread.id === selectedId || undefined} className="simple-row__main">
                                            <span aria-hidden className={`simple-row__icon ${thread.id === selectedId ? 'xl:bg-(--accent) xl:text-(--accent-contrast)' : ''}`}>{personInitials(thread.counterpart?.name ?? '?')}</span>
                                            <span className="min-w-0 flex-1">
                                                <span className="simple-row__title">{thread.counterpart?.name ?? 'Contacto'}</span>
                                                <span className="simple-row__detail">{thread.lastMessagePreview || 'Conversación iniciada'}</span>
                                                <span className="simple-row__detail">{thread.listing?.title ?? text.contextLabel}</span>
                                            </span>
                                            <span className="flex shrink-0 flex-col items-end gap-1.5 self-start pt-0.5 text-sm text-(--fg-muted)">
                                                {thread.lastMessageAgo}
                                                {thread.unreadCount > 0 ? <span className="simple-tag simple-tag--signal" aria-label={`${thread.unreadCount} sin leer`}>{thread.unreadCount}</span> : null}
                                            </span>
                                        </button>
                                    </li>
                                ))}
                            </ul>
                        )}
                    </section>

                    <section className={`simple-card p-5 ${reading ? '' : 'max-xl:hidden'}`} aria-label="Conversación">
                        {startsNew ? (
                            <form className="grid gap-4" onSubmit={(event) => void handleContextStart(event)}>
                                <h2 className="text-xl font-semibold tracking-tight">Escribe el primer mensaje</h2>
                                <MessageBox value={contextDraft} onChange={setContextDraft} sending={contextSending} error={error} />
                            </form>
                        ) : !selectedId ? (
                            <p className="py-10 text-center text-(--fg-muted)">Elige una conversación.</p>
                        ) : detailLoading || !selectedThread ? (
                            <p className="py-10 text-center text-(--fg-muted)">Cargando mensajes…</p>
                        ) : (
                            <div className="grid gap-4">
                                <header className="flex items-start justify-between gap-3">
                                    <button type="button" className="simple-round simple-round--muted xl:hidden" aria-label="Volver a las conversaciones" onClick={() => setOpened(false)}><IconArrowLeft size={20} aria-hidden /></button>
                                    <div className="min-w-0 flex-1">
                                        <h2 className="truncate text-xl font-semibold tracking-tight">{selectedThread.counterpart?.name ?? 'Contacto'}</h2>
                                        <p className="truncate text-sm text-(--fg-muted)">{[selectedThread.listing?.title ?? text.contextLabel, selectedThread.listing?.location].filter(Boolean).join(', ')}</p>
                                    </div>
                                    <SimpleMenu
                                        label="Opciones de la conversación"
                                        items={[
                                            selectedThread.listing?.href ? { label: text.viewContextLink, icon: <IconExternalLink size={20} />, href: selectedThread.listing.href } : null,
                                            { label: selectedThread.archived ? 'Volver a recibidos' : 'Archivar', icon: <IconArchive size={20} />, onSelect: () => void handleThreadAction(selectedThread.archived ? 'unarchive' : 'archive') },
                                            { label: selectedThread.spam ? 'Sí es deseado' : 'Marcar como no deseado', icon: <IconBan size={20} />, onSelect: () => void handleThreadAction(selectedThread.spam ? 'unspam' : 'spam') },
                                        ]}
                                    />
                                </header>

                                <ol className="grid max-h-[46vh] gap-2 overflow-y-auto" aria-label="Mensajes">
                                    {entries.map((entry) => (
                                        <li key={entry.id} className={`max-w-[85%] rounded-(--radius-small) px-4 py-3 ${entry.isMine ? 'justify-self-end bg-(--accent) text-(--accent-contrast)' : 'justify-self-start bg-(--bg-subtle)'}`}>
                                            <p className="break-words whitespace-pre-wrap">{entry.body}</p>
                                            <p className="mt-1 text-xs opacity-70">{entry.createdAgo}</p>
                                        </li>
                                    ))}
                                </ol>

                                <form onSubmit={(event) => void handleSend(event)}>
                                    <MessageBox value={draft} onChange={setDraft} sending={sending} error={error} />
                                </form>
                            </div>
                        )}
                    </section>
                </div>
            )}
        </div>
    );
}

function MessageBox({ value, onChange, sending, error }: { value: string; onChange: (value: string) => void; sending: boolean; error: string | null }) {
    return (
        <>
            <div className="flex items-end gap-2">
                <textarea rows={2} className="form-textarea min-w-0 flex-1" aria-label="Tu mensaje" placeholder="Escribe tu mensaje" value={value} onChange={(event) => onChange(event.target.value)} />
                <PanelButton type="submit" variant="primary" loading={sending} disabled={!value.trim()}>Enviar</PanelButton>
            </div>
            {error ? <p role="alert" className="mt-2 text-sm text-(--color-error)">{error}</p> : null}
        </>
    );
}
