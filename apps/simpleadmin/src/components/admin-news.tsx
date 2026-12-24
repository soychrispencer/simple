'use client';

import { useCallback, useEffect, useState } from 'react';
import { API_BASE } from '@simple/config';
import { PanelButton, PanelNotice, PanelPageHeader, usePanelConfirm } from '@simple/ui/panel';

type NewsItem = { id: string; title: string; body: string; linkHref: string | null; linkLabel: string | null; publishedAt: string | null };
type Draft = { id: string | null; title: string; body: string; linkHref: string; linkLabel: string; published: boolean };

const EMPTY: Draft = { id: null, title: '', body: '', linkHref: '', linkLabel: '', published: false };
const PUBLIC_URL = 'https://simpleagenda.app/novedades';

/** El mismo texto que se envía a los usuarios, listo para pegar en WhatsApp. */
function whatsappText(items: NewsItem[]): string {
    const list = items.map((item) => `*${item.title}*\n${item.body}`).join('\n\n');
    return `¡Hola! 👋 Te cuento las novedades de *SimpleAgenda*:\n\n${list}\n\nMira todo aquí: ${PUBLIC_URL}`;
}

/** Novedades de SimpleAgenda que se publican en su página pública. */
export function AdminNews() {
    const { confirm } = usePanelConfirm();
    const [items, setItems] = useState<NewsItem[]>([]);
    const [draft, setDraft] = useState<Draft>(EMPTY);
    const [selected, setSelected] = useState<string[]>([]);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const [message, setMessage] = useState('');

    const request = useCallback(async (path: string, method = 'GET', body?: unknown) => {
        const response = await fetch(`${API_BASE}/api/admin/news${path}`, {
            method,
            credentials: 'include',
            headers: body ? { 'Content-Type': 'application/json' } : undefined,
            body: body ? JSON.stringify(body) : undefined,
        }).catch(() => null);
        const json = await response?.json().catch(() => null) as { ok?: boolean; error?: string; items?: NewsItem[] } | null | undefined;
        if (!response?.ok || !json?.ok) {
            setError(json?.error ?? 'No pudimos completar la acción.');
            return null;
        }
        setError('');
        return json;
    }, []);

    const load = useCallback(async () => {
        const json = await request('');
        if (json) setItems(json.items ?? []);
    }, [request]);

    useEffect(() => { void load(); }, [load]);

    const change = (patch: Partial<Draft>) => setDraft((current) => ({ ...current, ...patch }));

    const save = async (published: boolean) => {
        setBusy(true);
        setMessage('');
        const { id, ...fields } = draft;
        const json = await request(id ? `/${id}` : '', id ? 'PUT' : 'POST', { ...fields, published });
        setBusy(false);
        if (!json) return;
        setDraft(EMPTY);
        setMessage(published ? 'Publicada: ya la ven los usuarios.' : 'Guardada como borrador.');
        await load();
    };

    const remove = async (item: NewsItem) => {
        if (!await confirm({ title: '¿Eliminar esta novedad?', message: `Se eliminará «${item.title}».`, confirmLabel: 'Eliminar', tone: 'danger' })) return;
        if (!await request(`/${item.id}`, 'DELETE')) return;
        if (draft.id === item.id) setDraft(EMPTY);
        setSelected((current) => current.filter((id) => id !== item.id));
        await load();
    };

    const copy = async () => {
        await navigator.clipboard.writeText(whatsappText(items.filter((item) => selected.includes(item.id))));
        setMessage('Mensaje copiado. Pégalo en WhatsApp.');
    };

    return (
        <div className="container-app panel-page space-y-6 py-6">
            <PanelPageHeader title="Novedades" description="Lo nuevo de SimpleAgenda: aparece en la página pública simpleagenda.app/novedades." />

            <section className="space-y-4 rounded-2xl border border-border bg-surface p-5">
                <h2 className="text-base font-semibold text-fg">{draft.id ? 'Editar novedad' : 'Nueva novedad'}</h2>
                <label className="block space-y-1.5">
                    <span className="text-sm font-medium text-fg">Título</span>
                    <input value={draft.title} onChange={(event) => change({ title: event.target.value })} maxLength={120} className="form-input w-full" />
                </label>
                <label className="block space-y-1.5">
                    <span className="text-sm font-medium text-fg">Texto</span>
                    <textarea value={draft.body} onChange={(event) => change({ body: event.target.value })} maxLength={600} className="form-input min-h-28 w-full resize-y py-2" />
                </label>
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <label className="block space-y-1.5">
                        <span className="text-sm font-medium text-fg">Enlace del botón (opcional)</span>
                        <input value={draft.linkHref} onChange={(event) => change({ linkHref: event.target.value })} placeholder="/panel/disponibilidad" className="form-input w-full" />
                    </label>
                    <label className="block space-y-1.5">
                        <span className="text-sm font-medium text-fg">Texto del botón</span>
                        <input value={draft.linkLabel} onChange={(event) => change({ linkLabel: event.target.value })} maxLength={40} placeholder="Probarlo" className="form-input w-full" />
                    </label>
                </div>
                <div className="flex flex-wrap gap-2">
                    <PanelButton variant="accent" onClick={() => void save(true)} disabled={busy || !draft.title.trim() || !draft.body.trim()}>Publicar</PanelButton>
                    <PanelButton variant="secondary" onClick={() => void save(false)} disabled={busy || !draft.title.trim() || !draft.body.trim()}>Guardar borrador</PanelButton>
                    {draft.id ? <PanelButton variant="secondary" onClick={() => setDraft(EMPTY)}>Cancelar</PanelButton> : null}
                </div>
            </section>

            {error ? <PanelNotice tone="error">{error}</PanelNotice> : null}
            {message ? <PanelNotice tone="success">{message}</PanelNotice> : null}

            <section className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                    <p className="text-sm text-fg-muted">Marca las publicadas que quieras enviar.</p>
                    <PanelButton variant="secondary" onClick={() => void copy()} disabled={!selected.length}>Copiar para WhatsApp</PanelButton>
                </div>
                {items.map((item) => (
                    <article key={item.id} className="flex flex-wrap items-start gap-3 rounded-2xl border border-border bg-surface p-4">
                        <input
                            type="checkbox"
                            aria-label={`Incluir «${item.title}» en el mensaje`}
                            className="mt-1"
                            checked={selected.includes(item.id)}
                            disabled={!item.publishedAt}
                            onChange={(event) => setSelected((current) => event.target.checked ? [...current, item.id] : current.filter((id) => id !== item.id))}
                        />
                        <div className="min-w-0 flex-1 basis-60">
                            <p className="text-sm font-semibold text-fg">{item.title}</p>
                            <p className="mt-1 text-sm text-fg-muted">{item.body}</p>
                            <p className="mt-2 text-xs text-fg-muted">{item.publishedAt ? `Publicada el ${new Date(item.publishedAt).toLocaleDateString('es-CL')}` : 'Borrador'}</p>
                        </div>
                        <div className="flex gap-2">
                            <PanelButton variant="secondary" onClick={() => { setDraft({ id: item.id, title: item.title, body: item.body, linkHref: item.linkHref ?? '', linkLabel: item.linkLabel ?? '', published: Boolean(item.publishedAt) }); window.scrollTo({ top: 0, behavior: 'smooth' }); }}>Editar</PanelButton>
                            <PanelButton variant="secondary" onClick={() => void remove(item)}>Eliminar</PanelButton>
                        </div>
                    </article>
                ))}
            </section>
        </div>
    );
}
