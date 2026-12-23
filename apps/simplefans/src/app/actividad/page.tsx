'use client';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Suspense, useCallback, useEffect, useState } from 'react';
import {
    IconActivity,
    IconBookmarkFilled,
    IconCheck,
    IconExternalLink,
    IconLockOpen,
    IconMessage,
    IconReceipt,
    IconRefresh,
    IconSearch,
    IconSparkles,
} from '@tabler/icons-react';
import { useAuth } from '@simple/auth';
import {
    fansFetch,
    formatApproximateCurrency,
    useFansDisplayCurrency,
    type FansCurrencyCode,
} from '@/lib/fans-api';
import { FansShell } from '@/components/fans-shell';
import { ActivitySkeleton, CreatorAvatar, GuestAccessCard } from '@/components/fans-ui';

type ActivitySection = 'all' | 'subs' | 'bookmarks' | 'ppv' | 'requests' | 'receipts';

function resolveSection(raw: string | null): ActivitySection {
    if (raw === 'subs' || raw === 'bookmarks' || raw === 'ppv' || raw === 'requests' || raw === 'receipts') {
        return raw;
    }
    return 'all';
}

function formatActivityDate(value?: string | null): string {
    if (!value) return 'Fecha reciente';
    const d = new Date(value);
    if (Number.isNaN(d.getTime())) return 'Fecha reciente';
    return d.toLocaleDateString('es-CL', {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
    });
}

function receiptEntryLabel(entryType: string): string {
    const map: Record<string, string> = {
        subscription: 'Suscripción',
        ppv: 'Pago único',
        ppv_post: 'Desbloqueo de publicación',
        ppv_dm: 'Archivo por mensaje',
        tip: 'Aporte directo',
        tip_menu: 'Opción de aporte',
        custom_request: 'Pedido personalizado',
        collection: 'Pack de contenido',
        saas_plan: 'Plan SimpleFans',
        capacity_pack: 'Ampliación de capacidad',
        featured_boost: 'Destacado en Explorar',
    };
    return map[String(entryType)] ?? entryType;
}

function paymentMethodLabel(method?: string | null): string {
    if (method === 'mercadopago') return 'Mercado Pago';
    if (method === 'usdc_direct') return 'Dólar Digital (USDC)';
    return method || 'Directo';
}

function receiptStatusBadge(status?: string | null) {
    if (status === 'held') {
        return { label: 'Retenido', cls: 'bg-amber-500/15 text-amber-700 dark:text-amber-300' };
    }
    if (status === 'refunded') {
        return { label: 'Reembolsado', cls: 'bg-rose-500/15 text-rose-600 dark:text-rose-400' };
    }
    if (status === 'pending') {
        return { label: 'Pendiente', cls: 'bg-slate-500/15 text-slate-600 dark:text-slate-300' };
    }
    return { label: 'Aprobado', cls: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300' };
}

function ActividadContent() {
    const searchParams = useSearchParams();
    const { user, authLoading, openAuth } = useAuth();
    const [currency, setCurrency] = useFansDisplayCurrency();
    const [loading, setLoading] = useState(true);
    const [library, setLibrary] = useState<any>(null);
    const [section, setSection] = useState<ActivitySection>(() => resolveSection(searchParams.get('section')));
    const [togglingSubId, setTogglingSubId] = useState<string | null>(null);
    const [receiptSearch, setReceiptSearch] = useState('');
    const [showAllReceiptsInAll, setShowAllReceiptsInAll] = useState(false);

    useEffect(() => {
        const param = searchParams.get('section');
        if (param) setSection(resolveSection(param));
    }, [searchParams]);

    const load = useCallback(async () => {
        if (!user) return;
        setLoading(true);
        const res = await fansFetch('/api/fans/library');
        if (res.ok) setLibrary(res);
        setLoading(false);
    }, [user]);

    useEffect(() => {
        if (user) void load();
        else if (!authLoading) setLoading(false);
    }, [user, authLoading, load]);

    async function handleRemoveBookmark(postId: string) {
        await fansFetch(`/api/fans/posts/${postId}/bookmark`, { method: 'POST' });
        setLibrary((prev: any) => prev ? {
            ...prev,
            bookmarks: (prev.bookmarks ?? []).filter((b: any) => b.postId !== postId),
        } : prev);
    }

    async function handleToggleAutoRenew(subId: string, nextAutoRenew: boolean) {
        setTogglingSubId(subId);
        const res = await fansFetch<{ subscription: any }>(`/api/fans/subscriptions/${subId}`, {
            method: 'PATCH',
            body: JSON.stringify({ autoRenew: nextAutoRenew }),
        });
        setTogglingSubId(null);
        if (res.ok) {
            setLibrary((prev: any) => prev ? {
                ...prev,
                subscriptions: (prev.subscriptions ?? []).map((s: any) =>
                    s.id === subId ? { ...s, autoRenew: nextAutoRenew } : s,
                ),
            } : prev);
        }
    }

    const subscriptions = (library?.subscriptions ?? []) as any[];
    const bookmarks = (library?.bookmarks ?? []) as any[];
    const unlocks = (library?.unlocks ?? []) as any[];
    const customRequests = (library?.customRequests ?? []) as any[];
    const receipts = (library?.receipts ?? []) as any[];

    const filteredReceipts = receipts.filter((r) => {
        const q = receiptSearch.trim().toLowerCase();
        if (!q) return true;
        const typeStr = receiptEntryLabel(r.entryType).toLowerCase();
        const creatorStr = (r.creatorHandle || r.creatorName || '').toLowerCase();
        const methodStr = paymentMethodLabel(r.paymentMethod).toLowerCase();
        return typeStr.includes(q) || creatorStr.includes(q) || methodStr.includes(q);
    });

    const visibleReceipts = section === 'all' && !showAllReceiptsInAll
        ? filteredReceipts.slice(0, 5)
        : filteredReceipts;

    return (
        <FansShell currency={currency} onCurrencyChange={setCurrency}>
            <div className="mx-auto max-w-3xl px-3 sm:px-0 py-4 space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                        <h1 className="text-xl font-extrabold flex items-center gap-2">
                            <IconActivity size={22} style={{ color: 'var(--accent-ink)' }} /> Mi actividad
                        </h1>
                        <p className="text-xs" style={{ color: 'var(--fg-muted)' }}>
                            Tus suscripciones, guardados, compras, pedidos y comprobantes en SimpleFans.
                        </p>
                    </div>
                </div>

                {!authLoading && !user ? (
                    <GuestAccessCard
                        badge="Mi actividad"
                        title="Inicia sesión para ver tu actividad"
                        description="Consulta tus suscripciones activas, publicaciones guardadas, compras exclusivas, pedidos y comprobantes."
                        onCtaClick={() => openAuth('login')}
                    />
                ) : loading ? (
                    <ActivitySkeleton />
                ) : (
                    <>
                        {/* Section Switcher */}
                        <div className="flex flex-wrap gap-1.5">
                            {([
                                { id: 'all', label: 'Todo' },
                                { id: 'subs', label: `Suscripciones (${subscriptions.length})` },
                                { id: 'bookmarks', label: `Guardados (${bookmarks.length})` },
                                { id: 'ppv', label: `Compras (${unlocks.length})` },
                                { id: 'requests', label: `Pedidos (${customRequests.length})` },
                                { id: 'receipts', label: `Comprobantes (${receipts.length})` },
                            ] as const).map((t) => (
                                <button
                                    key={t.id}
                                    type="button"
                                    onClick={() => setSection(t.id)}
                                    className="h-8 shrink-0 rounded-full border px-3 text-xs font-bold transition"
                                    style={{
                                        borderColor: section === t.id ? 'var(--accent)' : 'var(--border)',
                                        background: section === t.id ? 'var(--accent-subtle)' : 'var(--surface)',
                                        color: section === t.id ? 'var(--accent-ink)' : 'var(--fg-muted)',
                                    }}
                                >
                                    {t.label}
                                </button>
                            ))}
                        </div>

                        {/* Subscriptions */}
                        {section === 'all' || section === 'subs' ? (
                            <section className="rounded-3xl border border-(--border) bg-(--surface) p-4 space-y-3">
                                <div className="flex items-center justify-between gap-2">
                                    <h2 className="text-sm font-bold">Suscripciones ({subscriptions.length})</h2>
                                    {subscriptions.length === 0 ? (
                                        <Link href="/explorar" className="text-xs font-bold hover:underline" style={{ color: 'var(--accent-ink)' }}>
                                            Explorar creadores →
                                        </Link>
                                    ) : null}
                                </div>
                                {subscriptions.length === 0 ? (
                                    <p className="text-xs" style={{ color: 'var(--fg-muted)' }}>
                                        Aún no tienes suscripciones activas. Descubre creadores en Explorar para sumarte a sus planes.
                                    </p>
                                ) : (
                                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                        {subscriptions.map((sub: any) => {
                                            const expiresMs = new Date(sub.expiresAt).getTime();
                                            const isExpired = sub.status !== 'active' || Number.isNaN(expiresMs) || expiresMs <= Date.now();
                                            const subCurr = (sub.currency || 'USD') as FansCurrencyCode;
                                            return (
                                                <div key={sub.id} className="rounded-2xl bg-(--bg-subtle) p-3 flex items-center justify-between gap-3">
                                                    <Link href={`/creador/${sub.creator?.handle ?? ''}`} className="flex items-center gap-3 min-w-0 flex-1 hover:opacity-90">
                                                        <CreatorAvatar
                                                            src={sub.creator?.avatarUrl}
                                                            name={sub.creator?.displayName || sub.creator?.handle}
                                                            size="md"
                                                            className="h-11 w-11"
                                                        />
                                                        <div className="min-w-0 flex-1 text-xs">
                                                            <div className="font-bold truncate">{sub.creator?.displayName || `@${sub.creator?.handle ?? 'creador'}`}</div>
                                                            <div className="truncate" style={{ color: 'var(--fg-muted)' }}>
                                                                {sub.tierName} · {formatApproximateCurrency(sub.priceAmount, subCurr, currency)}
                                                            </div>
                                                            {isExpired ? (
                                                                <div className="text-[10px] font-semibold mt-0.5 text-rose-500">
                                                                    Vencida el {new Date(sub.expiresAt).toLocaleDateString('es-CL')}
                                                                </div>
                                                            ) : (
                                                                <div className="text-[10px] font-semibold mt-0.5 text-emerald-600 dark:text-emerald-400">
                                                                    Activa · Vence {new Date(sub.expiresAt).toLocaleDateString('es-CL')} · {sub.autoRenew ? 'Te avisamos para renovar' : 'Sin aviso de renovación'}
                                                                </div>
                                                            )}
                                                        </div>
                                                    </Link>
                                                    {isExpired ? (
                                                        <Link
                                                            href={`/creador/${sub.creator?.handle ?? ''}`}
                                                            className="h-8 shrink-0 rounded-full px-3 text-[11px] font-bold inline-flex items-center"
                                                            style={{ background: 'var(--accent)', color: 'var(--accent-contrast)' }}
                                                        >
                                                            Renovar
                                                        </Link>
                                                    ) : (
                                                        <button
                                                            type="button"
                                                            disabled={togglingSubId === sub.id}
                                                            onClick={() => void handleToggleAutoRenew(sub.id, !sub.autoRenew)}
                                                            className="h-8 shrink-0 rounded-full border border-(--border) px-2.5 text-[11px] font-semibold inline-flex items-center gap-1 hover:opacity-80"
                                                            style={{ color: sub.autoRenew ? 'var(--fg-muted)' : 'var(--accent-ink)' }}
                                                        >
                                                            <IconRefresh size={12} /> {sub.autoRenew ? 'Quitar aviso' : 'Activar aviso'}
                                                        </button>
                                                    )}
                                                </div>
                                            );
                                        })}
                                    </div>
                                )}
                            </section>
                        ) : null}

                        {/* Saved Bookmarks */}
                        {section === 'all' || section === 'bookmarks' ? (
                            <section className="rounded-3xl border border-(--border) bg-(--surface) p-4 space-y-3">
                                <h2 className="text-sm font-bold flex items-center gap-1.5">
                                    <IconBookmarkFilled size={16} className="text-amber-500" /> Publicaciones guardadas ({bookmarks.length})
                                </h2>
                                {bookmarks.length === 0 ? (
                                    <p className="text-xs" style={{ color: 'var(--fg-muted)' }}>Guarda cualquier publicación del feed con el ícono marcador para volver rápido.</p>
                                ) : (
                                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                        {bookmarks.map((bm: any) => {
                                            const typeLabel = bm.postType === 'reel'
                                                ? 'Reel'
                                                : bm.mediaType === 'video'
                                                    ? 'Video'
                                                    : bm.mediaType === 'audio'
                                                        ? 'Audio'
                                                        : 'Post';
                                            return (
                                                <div key={bm.id} className="rounded-2xl border border-(--border) bg-(--bg) p-2.5 flex items-center gap-3">
                                                    <Link href={`/creador/${bm.creator?.handle ?? ''}`} className="h-16 w-16 shrink-0 rounded-xl overflow-hidden bg-slate-900">
                                                        {bm.previewUrl ? (
                                                            <img src={bm.previewUrl} alt={bm.caption || 'Guardado'} className="h-full w-full object-cover" />
                                                        ) : null}
                                                    </Link>
                                                    <div className="min-w-0 flex-1 text-xs space-y-1">
                                                        <div className="flex items-center justify-between gap-1.5">
                                                            <Link href={`/creador/${bm.creator?.handle ?? ''}`} className="font-bold hover:underline truncate">
                                                                @{bm.creator?.handle ?? 'creador'}
                                                            </Link>
                                                            <span
                                                                className="rounded-full px-2 py-0.5 text-[10px] font-bold shrink-0"
                                                                style={{ background: 'var(--surface)', color: 'var(--fg-muted)' }}
                                                            >
                                                                {typeLabel}
                                                            </span>
                                                        </div>
                                                        <p className="text-[11px] line-clamp-2" style={{ color: 'var(--fg-muted)' }}>
                                                            {bm.caption || 'Publicación guardada'}
                                                        </p>
                                                        <div className="flex items-center gap-3 pt-0.5">
                                                            <Link
                                                                href={`/creador/${bm.creator?.handle ?? ''}`}
                                                                className="text-[10px] font-bold hover:underline inline-flex items-center gap-0.5"
                                                                style={{ color: 'var(--accent-ink)' }}
                                                            >
                                                                Ver publicación <IconExternalLink size={10} />
                                                            </Link>
                                                            <button
                                                                type="button"
                                                                onClick={() => void handleRemoveBookmark(bm.postId)}
                                                                className="text-[10px] font-semibold text-rose-500 hover:underline"
                                                            >
                                                                Quitar
                                                            </button>
                                                        </div>
                                                    </div>
                                                </div>
                                            );
                                        })}
                                    </div>
                                )}
                            </section>
                        ) : null}

                        {/* Purchased Media */}
                        {section === 'all' || section === 'ppv' ? (
                            <section className="rounded-3xl border border-(--border) bg-(--surface) p-4 space-y-3">
                                <div className="flex items-center justify-between gap-2">
                                    <h2 className="text-sm font-bold flex items-center gap-1.5">
                                        <IconLockOpen size={16} style={{ color: 'var(--accent-ink)' }} /> Contenido adquirido ({unlocks.length})
                                    </h2>
                                    {unlocks.length === 0 ? (
                                        <Link href="/explorar" className="text-xs font-bold hover:underline" style={{ color: 'var(--accent-ink)' }}>
                                            Explorar →
                                        </Link>
                                    ) : null}
                                </div>
                                {unlocks.length === 0 ? (
                                    <p className="text-xs" style={{ color: 'var(--fg-muted)' }}>
                                        Tus publicaciones pagas y packs desbloqueados aparecerán aquí guardados para verlos cuando quieras.
                                    </p>
                                ) : (
                                    <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
                                        {unlocks.map((u: any) => {
                                            const uCurr = (u.currency || 'USD') as FansCurrencyCode;
                                            return (
                                                <div key={u.id} className="rounded-2xl border border-(--border) overflow-hidden bg-(--bg) flex flex-col justify-between">
                                                    {u.media?.url ? (
                                                        u.media.mediaType === 'video' ? (
                                                            <video src={u.media.url} controls playsInline className="w-full aspect-square object-cover bg-slate-950" />
                                                        ) : u.media.mediaType === 'audio' ? (
                                                            <div className="aspect-square flex flex-col items-center justify-center p-3 bg-slate-900 text-white gap-2">
                                                                <span className="text-xs font-semibold truncate max-w-full">{u.media.title}</span>
                                                                <audio src={u.media.url} controls className="w-full h-8" />
                                                            </div>
                                                        ) : (
                                                            <img src={u.media.url} alt={u.media.title} className="w-full aspect-square object-cover" />
                                                        )
                                                    ) : (
                                                        <div className="aspect-square flex items-center justify-center text-xs" style={{ color: 'var(--fg-muted)' }}>Archivo disponible</div>
                                                    )}
                                                    <div className="p-2.5 space-y-0.5 text-[11px]">
                                                        {u.media?.title ? (
                                                            <div className="font-semibold truncate">{u.media.title}</div>
                                                        ) : null}
                                                        <div className="flex items-center justify-between gap-2">
                                                            <Link href={u.creator?.handle ? `/creador/${u.creator.handle}` : '/'} className="font-bold truncate hover:underline">
                                                                @{u.creator?.handle ?? 'creador'}
                                                            </Link>
                                                            <span style={{ color: 'var(--fg-muted)' }}>{formatApproximateCurrency(u.priceAmount, uCurr, currency)}</span>
                                                        </div>
                                                    </div>
                                                </div>
                                            );
                                        })}
                                    </div>
                                )}
                            </section>
                        ) : null}

                        {/* Custom Requests */}
                        {section === 'all' || section === 'requests' ? (
                            <section className="rounded-3xl border border-(--border) bg-(--surface) p-4 space-y-3">
                                <h2 className="text-sm font-bold flex items-center gap-1.5">
                                    <IconSparkles size={16} style={{ color: 'var(--accent-ink)' }} /> Pedidos personalizados ({customRequests.length})
                                </h2>
                                {customRequests.length === 0 ? (
                                    <p className="text-xs" style={{ color: 'var(--fg-muted)' }}>Aún no has enviado pedidos personalizados.</p>
                                ) : (
                                    <div className="space-y-3">
                                        {customRequests.map((req: any) => {
                                            const handle = req.creator?.handle || req.creatorHandle || '';
                                            const creatorLabel = req.creator?.displayName || (handle ? `@${handle}` : 'Creador');
                                            const reqCurr = (req.currency || 'USD') as FansCurrencyCode;
                                            const isDelivered = req.status === 'delivered';
                                            const isRejected = req.status === 'rejected';
                                            const chatHref = req.conversationId
                                                ? `/mensajes?conv=${encodeURIComponent(req.conversationId)}`
                                                : req.creatorProfileId
                                                    ? `/mensajes?creatorId=${encodeURIComponent(req.creatorProfileId)}`
                                                    : '/mensajes';

                                            return (
                                                <div key={req.id} className="rounded-2xl border border-(--border) bg-(--bg) p-3.5 space-y-2.5 text-xs">
                                                    <div className="flex items-start justify-between gap-2 flex-wrap">
                                                        <div className="space-y-0.5">
                                                            <div className="flex items-center gap-2 flex-wrap">
                                                                <Link href={handle ? `/creador/${handle}` : '/explorar'} className="font-bold hover:underline">
                                                                    {creatorLabel}{handle ? ` (@${handle})` : ''}
                                                                </Link>
                                                                <span className="font-extrabold" style={{ color: 'var(--accent-ink)' }}>
                                                                    {formatApproximateCurrency(req.offeredAmount, reqCurr, currency)}
                                                                </span>
                                                            </div>
                                                            <div className="text-[11px]" style={{ color: 'var(--fg-muted)' }}>
                                                                Pedido el {formatActivityDate(req.createdAt)}
                                                            </div>
                                                        </div>
                                                        <span
                                                            className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
                                                                isDelivered
                                                                    ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                                                                    : isRejected
                                                                        ? 'bg-rose-500/15 text-rose-600 dark:text-rose-400'
                                                                        : 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                                                            }`}
                                                        >
                                                            {isDelivered
                                                                ? 'Entregado'
                                                                : isRejected
                                                                    ? 'Rechazado · Reembolsado'
                                                                    : 'Pago retenido · Pendiente de entrega'}
                                                        </span>
                                                    </div>

                                                    <p className="rounded-xl border border-(--border) bg-(--surface) px-3 py-2 text-xs leading-relaxed">
                                                        {req.prompt}
                                                    </p>

                                                    {req.creatorNote ? (
                                                        <p className="text-[11px]" style={{ color: 'var(--fg-muted)' }}>
                                                            <strong>Nota del creador:</strong> {req.creatorNote}
                                                        </p>
                                                    ) : null}

                                                    {req.deliveredMediaUrl ? (
                                                        <div className="rounded-xl border border-(--border) bg-(--surface) p-2.5 space-y-2">
                                                            <div className="flex items-center justify-between gap-2 text-[11px]">
                                                                <span className="font-bold truncate">
                                                                    {req.deliveredMediaTitle || 'Entrega lista'}
                                                                </span>
                                                                <a
                                                                    href={req.deliveredMediaUrl}
                                                                    target="_blank"
                                                                    rel="noreferrer"
                                                                    className="font-bold inline-flex items-center gap-1 shrink-0 hover:underline"
                                                                    style={{ color: 'var(--accent-ink)' }}
                                                                >
                                                                    Abrir archivo <IconExternalLink size={11} />
                                                                </a>
                                                            </div>
                                                            {req.deliveredMediaType === 'video' ? (
                                                                <video src={req.deliveredMediaUrl} controls playsInline className="w-full max-h-60 rounded-lg bg-slate-950" />
                                                            ) : req.deliveredMediaType === 'audio' ? (
                                                                <audio src={req.deliveredMediaUrl} controls className="w-full h-9" />
                                                            ) : (
                                                                <img src={req.deliveredMediaUrl} alt={req.deliveredMediaTitle || 'Entrega'} className="w-full max-h-60 rounded-lg object-cover" />
                                                            )}
                                                        </div>
                                                    ) : null}

                                                    <div className="flex flex-wrap items-center gap-2 pt-0.5">
                                                        <Link
                                                            href={chatHref}
                                                            className="h-8 rounded-full border border-(--border) bg-(--surface) px-3 text-[11px] font-semibold inline-flex items-center gap-1.5"
                                                        >
                                                            <IconMessage size={12} /> Ir al chat
                                                        </Link>
                                                        {handle ? (
                                                            <Link
                                                                href={`/creador/${handle}`}
                                                                className="h-8 rounded-full border border-(--border) bg-(--surface) px-3 text-[11px] font-semibold inline-flex items-center gap-1"
                                                            >
                                                                Ver perfil
                                                            </Link>
                                                        ) : null}
                                                    </div>
                                                </div>
                                            );
                                        })}
                                    </div>
                                )}
                            </section>
                        ) : null}

                        {/* Payment Receipts */}
                        {section === 'all' || section === 'receipts' ? (
                            <section className="rounded-3xl border border-(--border) bg-(--surface) p-4 space-y-3">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                    <h2 className="text-sm font-bold flex items-center gap-1.5">
                                        <IconReceipt size={16} style={{ color: 'var(--accent-ink)' }} /> Comprobantes de pago ({receipts.length})
                                    </h2>
                                    {section === 'receipts' && receipts.length > 0 ? (
                                        <div className="relative">
                                            <IconSearch size={13} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2" style={{ color: 'var(--fg-muted)' }} />
                                            <input
                                                value={receiptSearch}
                                                onChange={(e) => setReceiptSearch(e.target.value)}
                                                placeholder="Buscar creador o tipo…"
                                                className="h-8 rounded-full border border-(--border) bg-(--bg) pl-8 pr-3 text-[11px]"
                                            />
                                        </div>
                                    ) : null}
                                </div>

                                {receipts.length === 0 ? (
                                    <p className="text-xs" style={{ color: 'var(--fg-muted)' }}>Sin pagos registrados aún.</p>
                                ) : visibleReceipts.length === 0 ? (
                                    <p className="text-xs py-3 text-center" style={{ color: 'var(--fg-muted)' }}>
                                        No hay comprobantes que coincidan con &ldquo;{receiptSearch}&rdquo;.
                                    </p>
                                ) : (
                                    <div className="space-y-1.5">
                                        {visibleReceipts.map((r: any) => {
                                            const badge = receiptStatusBadge(r.status);
                                            const rCurr = (r.currency || 'USD') as FansCurrencyCode;
                                            return (
                                                <div key={r.id} className="rounded-xl border border-(--border) bg-(--bg) px-3 py-2.5 flex items-center justify-between gap-3 text-xs">
                                                    <div className="min-w-0 space-y-0.5">
                                                        <div className="flex items-center gap-2 flex-wrap">
                                                            <span className="font-bold">{receiptEntryLabel(r.entryType)}</span>
                                                            {r.creatorHandle ? (
                                                                <Link href={`/creador/${r.creatorHandle}`} className="font-semibold hover:underline" style={{ color: 'var(--accent-ink)' }}>
                                                                    @{r.creatorHandle}
                                                                </Link>
                                                            ) : null}
                                                            <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${badge.cls}`}>
                                                                {badge.label}
                                                            </span>
                                                        </div>
                                                        <div className="text-[11px]" style={{ color: 'var(--fg-muted)' }}>
                                                            {formatActivityDate(r.createdAt)} · {paymentMethodLabel(r.paymentMethod)}
                                                        </div>
                                                    </div>
                                                    <span className="font-extrabold shrink-0">
                                                        {formatApproximateCurrency(r.grossAmount, rCurr, currency)}
                                                    </span>
                                                </div>
                                            );
                                        })}

                                        {section === 'all' && filteredReceipts.length > 5 ? (
                                            <div className="pt-1 flex justify-center">
                                                <button
                                                    type="button"
                                                    onClick={() => setShowAllReceiptsInAll((v) => !v)}
                                                    className="h-8 rounded-full border border-(--border) bg-(--bg) px-4 text-[11px] font-bold"
                                                >
                                                    {showAllReceiptsInAll
                                                        ? 'Mostrar menos'
                                                        : `Ver los ${filteredReceipts.length} comprobantes`}
                                                </button>
                                            </div>
                                        ) : null}
                                    </div>
                                )}
                            </section>
                        ) : null}
                    </>
                )}
            </div>
        </FansShell>
    );
}

export default function ActividadPage() {
    return (
        <Suspense fallback={<div className="p-8 text-center text-sm">Cargando tu actividad…</div>}>
            <ActividadContent />
        </Suspense>
    );
}
