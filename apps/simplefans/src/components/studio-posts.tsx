'use client';

import { useMemo, useState } from 'react';
import { IconPinFilled } from '@tabler/icons-react';
import { SimpleMenu, SimpleTabs } from '@simple/ui/layout';
import { BrandIcon } from '@simple/ui/brand';
import { MediaImage } from '@simple/ui/content';
import { PanelButton, PanelField, PanelScrollModal, usePanelConfirm } from '@simple/ui/panel';
import { convertFansAmount, fansFetch, formatBytes, formatFansMoney, type FansCurrencyCode } from '@/lib/fans-api';

const AUDIENCE: Record<string, string> = { public_sfw: 'Para todos', followers_free: 'Para seguidores', subscribers_only: 'Para suscriptores', ppv: 'Se paga una vez' };
const FILTERS = [{ id: 'all', label: 'Todas' }, { id: 'public', label: 'Gratis' }, { id: 'subscribers_only', label: 'Suscriptores' }, { id: 'ppv', label: 'Con precio' }, { id: 'story', label: 'Historias' }, { id: 'scheduled', label: 'Programadas' }] as const;
type Filter = (typeof FILTERS)[number]['id'];

const isScheduled = (post: any) => Boolean(post.scheduledFor && new Date(post.scheduledFor).getTime() > Date.now());
const matches = (post: any, filter: Filter) => filter === 'all'
    || (filter === 'public' ? post.visibility === 'public_sfw' || post.visibility === 'followers_free'
    : filter === 'story' ? post.postType === 'story'
    : filter === 'scheduled' ? isScheduled(post)
    : post.visibility === filter);
const revenueOf = (post: any) => (typeof post.revenueAmount === 'number'
    ? post.revenueAmount
    : (post.visibility === 'ppv' ? Number(post.unlocksCount ?? 0) * Number(post.ppvPriceAmount ?? 0) : 0) + Number(post.goalRaisedAmount ?? 0));
const pollVotesOf = (post: any) => (typeof post.pollVotesTotal === 'number'
    ? post.pollVotesTotal
    : Object.values((post.pollVoteCounts ?? {}) as Record<string, number>).reduce((sum, votes) => sum + Number(votes || 0), 0));
const count = (value: unknown, one: string, many: string) => `${Number(value ?? 0).toLocaleString('es-CL')} ${Number(value ?? 0) === 1 ? one : many}`;

/** Las publicaciones de un creador, con lo que logró cada una. */
export function StudioPostsManager({ profile, posts = [], displayCurrency = 'USD', onRefresh, onNotice }: {
    profile: any;
    posts?: any[];
    displayCurrency?: FansCurrencyCode;
    onRefresh: () => void;
    onNotice: (message: string) => void;
}) {
    const { confirm } = usePanelConfirm();
    const [filter, setFilter] = useState<Filter>('all');
    const [query, setQuery] = useState('');
    const [sortBy, setSortBy] = useState<'recent' | 'revenue' | 'unlocks' | 'views' | 'likes'>('recent');
    const [editing, setEditing] = useState<{ id: string; caption: string; visibility: string; price: string } | null>(null);
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState('');

    const money = (post: any, amount: number) => formatFansMoney(convertFansAmount(amount, (post.currency || profile.currency || 'USD') as FansCurrencyCode, displayCurrency), displayCurrency);
    const shown = useMemo(() => {
        const text = query.trim().toLowerCase();
        const amount = (post: any) => (sortBy === 'revenue' ? revenueOf(post) : Number(post[`${sortBy}Count`] ?? 0));
        return posts
            .filter((post) => matches(post, filter) && (!text || (post.caption ?? '').toLowerCase().includes(text)))
            .sort((a, b) => (sortBy === 'recent'
                ? Number(Boolean(b.isPinned)) - Number(Boolean(a.isPinned)) || new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
                : amount(b) - amount(a)));
    }, [posts, filter, query, sortBy]);

    async function pin(post: any) {
        const res = await fansFetch(`/api/fans/studio/profiles/${profile.id}/posts/${post.id}`, { method: 'PATCH', body: JSON.stringify({ isPinned: !post.isPinned }) });
        onNotice(res.ok ? (post.isPinned ? 'Ya no está primero.' : 'Ahora aparece primero en tu página.') : res.error || 'No pudimos cambiarlo.');
        if (res.ok) onRefresh();
    }

    async function remove(post: any) {
        const yes = await confirm({
            title: '¿Eliminar esta publicación?',
            message: Number(post.unlocksCount ?? 0) > 0 ? 'Hay personas que pagaron por verla. No se puede deshacer.' : 'No se puede deshacer.',
            confirmLabel: 'Eliminar',
            tone: 'danger',
        });
        if (!yes) return;
        const res = await fansFetch<{ freedBytes?: number }>(`/api/fans/studio/profiles/${profile.id}/posts/${post.id}`, { method: 'DELETE' });
        const freed = Number(res.freedBytes ?? 0);
        onNotice(res.ok ? (freed > 0 ? `Eliminada. Recuperaste ${formatBytes(freed)} de espacio.` : 'Eliminada.') : res.error || 'No pudimos eliminarla.');
        if (res.ok) onRefresh();
    }

    async function save() {
        if (!editing) return;
        setSaving(true);
        const res = await fansFetch(`/api/fans/studio/profiles/${profile.id}/posts/${editing.id}`, {
            method: 'PATCH',
            body: JSON.stringify({ caption: editing.caption, visibility: editing.visibility, ppvPriceAmount: editing.visibility === 'ppv' ? Number(editing.price) || 0 : 0 }),
        });
        setSaving(false);
        if (!res.ok) {
            setError(res.error || 'No pudimos guardarla.');
            return;
        }
        setEditing(null);
        onNotice('Guardado.');
        onRefresh();
    }

    if (posts.length === 0) return <p className="text-(--fg-muted)">Aún no publicas nada. Toca Publicar y comparte lo primero.</p>;

    return (
        <section className="grid grid-cols-[minmax(0,1fr)] gap-4">
            <div className="grid gap-2 sm:grid-cols-[1fr_auto]">
                <input type="search" value={query} onChange={(event) => setQuery(event.target.value)} aria-label="Buscar en tus publicaciones" placeholder="Buscar" className="form-input bg-(--surface)!" />
                <select aria-label="Ordenar" value={sortBy} onChange={(event) => setSortBy(event.target.value as typeof sortBy)} className="form-select bg-(--surface)!">
                    <option value="recent">Las más nuevas</option>
                    <option value="revenue">Las que más ganan</option>
                    <option value="unlocks">Las más compradas</option>
                    <option value="views">Las más vistas</option>
                    <option value="likes">Las que más gustan</option>
                </select>
            </div>
            <SimpleTabs filter label="Filtrar publicaciones" items={FILTERS.filter(({ id }) => id === 'all' || posts.some((post) => matches(post, id)))} value={filter} onChange={setFilter} />
            {shown.length === 0 ? <p className="text-(--fg-muted)">No encontramos publicaciones así.</p> : (
                <ul className="simple-card px-5 py-2">
                    {shown.map((post) => {
                        const media = post.media?.[0];
                        const cover = media?.mediaType === 'video' ? media.previewUrl : media?.url || media?.previewUrl;
                        const revenue = revenueOf(post);
                        const votes = pollVotesOf(post);
                        const goal = Number(post.goalTargetAmount ?? 0);
                        const facts = [
                            count(post.viewsCount, 'vista', 'vistas'),
                            count(post.likesCount, 'me gusta', 'me gusta'),
                            Number(post.commentsCount) > 0 ? count(post.commentsCount, 'comentario', 'comentarios') : null,
                            post.visibility === 'ppv' ? count(post.unlocksCount, 'compra', 'compras') : null,
                            votes > 0 ? count(votes, 'voto', 'votos') : null,
                            goal > 0 ? `${Math.min(100, Math.round((Number(post.goalRaisedAmount ?? 0) / goal) * 100))}% de la meta` : null,
                        ].filter(Boolean).join(', ');
                        return (
                            <li key={post.id} className="simple-row items-start!">
                                <span className="grid size-16 shrink-0 place-items-center overflow-hidden rounded-[1.25rem] bg-(--bg-subtle)">{cover ? <MediaImage src={cover} alt="" sizes="64px" className="size-full object-cover" /> : <BrandIcon appId="simplefans" variant="ghost" />}</span>
                                <span className="min-w-0 flex-1">
                                    <span className="line-clamp-2 font-semibold">{post.isPinned ? <IconPinFilled size={16} className="mr-1 inline" aria-label="Fijada" /> : null}{post.caption || (post.postType === 'story' ? 'Historia' : 'Sin texto')}</span>
                                    <span className="block text-sm text-(--fg-muted)">{isScheduled(post) ? `Se publica el ${new Date(post.scheduledFor).toLocaleString('es-CL', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' })}` : `${AUDIENCE[post.visibility] ?? 'Para todos'}${post.visibility === 'ppv' ? `, ${money(post, post.ppvPriceAmount)}` : ''}${post.postType === 'story' ? ', historia' : ''}`}</span>
                                    <span className="block text-sm text-(--fg-muted)">{facts}</span>
                                    {revenue > 0 ? <span className="block text-sm font-semibold">Ganaste {money({ currency: post.revenueCurrency }, revenue)}</span> : null}
                                </span>
                                <SimpleMenu
                                    label="Opciones de la publicación"
                                    items={[
                                        { label: 'Editar', onSelect: () => { setError(''); setEditing({ id: post.id, caption: post.caption ?? '', visibility: post.visibility ?? 'public_sfw', price: String(post.ppvPriceAmount || 5) }); } },
                                        { label: post.isPinned ? 'Dejar de fijar' : 'Poner primero', onSelect: () => void pin(post) },
                                        { label: 'Eliminar', onSelect: () => void remove(post) },
                                    ]}
                                />
                            </li>
                        );
                    })}
                </ul>
            )}
            {editing ? (
                <PanelScrollModal title="Editar publicación" onClose={() => setEditing(null)} footer={<div className="modal-actions"><PanelButton variant="secondary" onClick={() => setEditing(null)}>Cancelar</PanelButton><PanelButton disabled={saving} onClick={() => void save()}>{saving ? 'Guardando…' : 'Guardar'}</PanelButton></div>}>
                    <div className="grid gap-5">
                        <PanelField label="Texto"><textarea rows={4} value={editing.caption} onChange={(event) => setEditing({ ...editing, caption: event.target.value })} className="form-textarea" /></PanelField>
                        <PanelField label="Quién puede verla"><select value={editing.visibility} onChange={(event) => setEditing({ ...editing, visibility: event.target.value })} className="form-select"><option value="public_sfw">Todos</option><option value="followers_free">Seguidores</option><option value="subscribers_only">Suscriptores</option><option value="ppv">Quien pague</option></select></PanelField>
                        {editing.visibility === 'ppv' ? <PanelField label="Precio en dólares"><input type="number" min={1} inputMode="numeric" value={editing.price} onChange={(event) => setEditing({ ...editing, price: event.target.value })} className="form-input" /></PanelField> : null}
                        {error ? <p className="simple-notice simple-notice--error" role="alert">{error}</p> : null}
                    </div>
                </PanelScrollModal>
            ) : null}
        </section>
    );
}
