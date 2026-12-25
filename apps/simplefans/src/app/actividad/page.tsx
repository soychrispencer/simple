'use client';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Suspense, useCallback, useEffect, useState, type ReactNode } from 'react';
import {
    IconBookmarkFilled,
} from '@tabler/icons-react';
import { SimpleTabs } from '@simple/ui/layout';
import { useAuth } from '@simple/auth';
import {
    fansFetch,
    convertFansAmount,
    formatFansMoney,
    useFansDisplayCurrency,
    type FansCurrencyCode,
} from '@/lib/fans-api';
import { BrandIcon } from '@simple/ui/brand';
import { PanelSwitch } from '@simple/ui/panel';
import { FansShell } from '@/components/fans-shell';
import { ActivitySkeleton, CreatorAvatar, GuestAccessCard } from '@/components/fans-ui';

type ActivitySection = 'all' | 'subs' | 'bookmarks' | 'ppv' | 'requests' | 'receipts';

function resolveSection(raw: string | null): ActivitySection {
    if (raw === 'subs' || raw === 'bookmarks' || raw === 'ppv' || raw === 'requests' || raw === 'receipts') {
        return raw;
    }
    return 'all';
}

function shortDate(value?: string | null): string {
    const date = value ? new Date(value) : null;
    return date && !Number.isNaN(date.getTime()) ? date.toLocaleDateString('es-CL', { day: 'numeric', month: 'short', year: 'numeric' }) : 'hace poco';
}

function receiptEntryLabel(entryType: string): string {
    const map: Record<string, string> = {
        subscription: 'Suscripción',
        ppv: 'Pago único',
        ppv_post: 'Publicación',
        ppv_dm: 'Archivo por mensaje',
        tip: 'Propina',
        tip_menu: 'Opción de aporte',
        custom_request: 'Pedido a medida',
        collection: 'Pack de contenido',
        saas_plan: 'Plan SimpleFans',
        capacity_pack: 'Ampliación de capacidad',
        featured_boost: 'Destacado en Explorar',
    };
    return map[String(entryType)] ?? entryType;
}

function paymentMethodLabel(method?: string | null): string {
    if (method === 'mercadopago') return 'Mercado Pago';
    if (method === 'usdc_direct') return 'Dólar digital';
    return method || 'Directo';
}

/** Solo se nombra lo que no salió como siempre. */
function receiptStatus(status?: string | null): string | null {
    if (status === 'held') return 'Guardado hasta la entrega';
    if (status === 'refunded') return 'Devuelto';
    if (status === 'pending') return 'Por confirmar';
    return null;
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

    const price = (amount: number, from?: string) => {
        const source = (from || 'USD') as FansCurrencyCode;
        return formatFansMoney(convertFansAmount(amount, source, currency), currency);
    };
    const show = (id: ActivitySection) => section === 'all' || section === id;
    const empty = subscriptions.length + bookmarks.length + unlocks.length + customRequests.length + receipts.length === 0;
    const tabs = [
        { id: 'all', label: 'Todo', count: 1 },
        { id: 'subs', label: 'Suscripciones', count: subscriptions.length },
        { id: 'bookmarks', label: 'Guardados', count: bookmarks.length },
        { id: 'ppv', label: 'Compras', count: unlocks.length },
        { id: 'requests', label: 'Pedidos', count: customRequests.length },
        { id: 'receipts', label: 'Pagos', count: receipts.length },
    ] as const;

    return (
        <FansShell currency={currency} onCurrencyChange={setCurrency}>
            <div className="container-app simple-enter grid max-w-4xl grid-cols-[minmax(0,1fr)] gap-6 py-4 lg:pt-0 lg:pb-8">
                {!authLoading && !user ? (
                    <GuestAccessCard title="Mi actividad" description="Entra para ver tus suscripciones, lo que guardaste y lo que has comprado." onCtaClick={() => openAuth('login')} />
                ) : (
                    <>
                        <h1 className="panel-title-row type-page-title">Mi actividad</h1>
                        {loading ? <ActivitySkeleton /> : empty ? (
                            <div className="grid justify-items-start gap-3">
                                <p className="text-lg text-(--fg-muted)">Aquí verás tus suscripciones, lo que guardes y lo que compres.</p>
                                <Link href="/explorar" className="simple-chip simple-chip--ink">Explorar creadores</Link>
                            </div>
                        ) : (
                            <>
                                <SimpleTabs label="Qué ver" items={tabs.filter((tab) => tab.count > 0 || tab.id === section).map(({ id, label }) => ({ id, label }))} value={section} onChange={setSection} />

                                {show('subs') && (subscriptions.length > 0 || section === 'subs') ? (
                                    <Section title="Suscripciones" empty={subscriptions.length === 0 ? 'Aún no te suscribes a nadie.' : null}>
                                        <ul className="simple-card px-5 py-2">
                                            {subscriptions.map((sub: any) => {
                                                const expires = new Date(sub.expiresAt);
                                                const expired = sub.status !== 'active' || Number.isNaN(expires.getTime()) || expires.getTime() <= Date.now();
                                                const href = `/creador/${sub.creator?.handle ?? ''}`;
                                                return (
                                                    <li key={sub.id} className="simple-row flex-wrap">
                                                        <Link href={href} className="simple-row__main basis-56!">
                                                            <CreatorAvatar src={sub.creator?.avatarUrl} name={sub.creator?.displayName || sub.creator?.handle} />
                                                            <span className="min-w-0">
                                                                <span className="simple-row__title">{sub.creator?.displayName || `@${sub.creator?.handle ?? 'creador'}`}</span>
                                                                <span className="block text-sm text-(--fg-muted)">{sub.tierName}, {price(sub.priceAmount, sub.currency)}. {expired ? 'Venció' : 'Hasta'} el {shortDate(sub.expiresAt)}</span>
                                                            </span>
                                                        </Link>
                                                        {expired ? <Link href={`${href}?renovar=1`} className="simple-chip simple-chip--ink">Renovar</Link> : (
                                                            <label className="flex min-h-11 items-center gap-3 text-sm">
                                                                Avisarme al vencer
                                                                <PanelSwitch checked={Boolean(sub.autoRenew)} disabled={togglingSubId === sub.id} ariaLabel={`Avisarme cuando venza ${sub.creator?.displayName ?? 'la suscripción'}`} onChange={(next) => void handleToggleAutoRenew(sub.id, next)} />
                                                            </label>
                                                        )}
                                                    </li>
                                                );
                                            })}
                                        </ul>
                                    </Section>
                                ) : null}

                                {show('bookmarks') && (bookmarks.length > 0 || section === 'bookmarks') ? (
                                    <Section title="Guardados" empty={bookmarks.length === 0 ? 'Guarda publicaciones para volver a verlas.' : null}>
                                        <div className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:gap-5">
                                            {bookmarks.map((bm: any) => (
                                                <article key={bm.id} className="simple-listing" data-size="compact">
                                                    <div className="simple-listing__media">
                                                        {bm.previewUrl ? <img src={bm.previewUrl} alt="" loading="lazy" className="size-full object-cover" /> : <div className="simple-listing__empty"><BrandIcon appId="simplefans" size="xl" variant="ghost" /></div>}
                                                    </div>
                                                    <Link href={`/creador/${bm.creator?.handle ?? ''}`} className="absolute inset-0 z-1 rounded-[inherit]" aria-label={bm.caption || 'Ver publicación'} />
                                                    <button type="button" className="simple-listing__save" onClick={() => void handleRemoveBookmark(bm.postId)} aria-label="Quitar de guardados"><IconBookmarkFilled size={20} aria-hidden /></button>
                                                    <div className="simple-listing__body">
                                                        <p className="simple-listing__title">{bm.caption || 'Publicación guardada'}</p>
                                                        <p className="simple-listing__detail truncate">@{bm.creator?.handle ?? 'creador'}</p>
                                                    </div>
                                                </article>
                                            ))}
                                        </div>
                                    </Section>
                                ) : null}

                                {show('ppv') && (unlocks.length > 0 || section === 'ppv') ? (
                                    <Section title="Compras" empty={unlocks.length === 0 ? 'Lo que compres queda aquí para siempre.' : null}>
                                        <div className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:gap-5">
                                            {unlocks.map((u: any) => (
                                                <article key={u.id} className="simple-listing cursor-default!" data-size="compact">
                                                    <div className="simple-listing__media">
                                                        {!u.media?.url ? <div className="simple-listing__empty"><BrandIcon appId="simplefans" size="xl" variant="ghost" /></div>
                                                            : u.media.mediaType === 'video' ? <video src={u.media.url} controls playsInline className="size-full object-cover" />
                                                            : u.media.mediaType === 'audio' ? <div className="simple-listing__empty p-3"><audio src={u.media.url} controls className="w-full" /></div>
                                                            : <a href={u.media.url} target="_blank" rel="noreferrer"><img src={u.media.url} alt={u.media.title} loading="lazy" className="size-full object-cover" /></a>}
                                                    </div>
                                                    <div className="simple-listing__body">
                                                        <p className="simple-listing__title">{u.media?.title || 'Archivo'}</p>
                                                        <Link href={u.creator?.handle ? `/creador/${u.creator.handle}` : '/'} className="simple-listing__detail truncate">@{u.creator?.handle ?? 'creador'}</Link>
                                                        <p className="mt-auto pt-1 font-semibold">{price(u.priceAmount, u.currency)}</p>
                                                    </div>
                                                </article>
                                            ))}
                                        </div>
                                    </Section>
                                ) : null}

                                {show('requests') && (customRequests.length > 0 || section === 'requests') ? (
                                    <Section title="Pedidos" empty={customRequests.length === 0 ? 'Aún no has pedido nada a medida.' : null}>
                                        <div className="grid gap-4">
                                            {customRequests.map((req: any) => {
                                                const creatorHandle = req.creator?.handle || req.creatorHandle || '';
                                                const status = req.status === 'delivered' ? 'Listo' : req.status === 'rejected' ? 'Rechazado, te devolvieron el pago' : 'En camino. Tu pago está guardado hasta la entrega';
                                                const chatHref = req.conversationId
                                                    ? `/mensajes?conv=${encodeURIComponent(req.conversationId)}`
                                                    : req.creatorProfileId ? `/mensajes?creatorId=${encodeURIComponent(req.creatorProfileId)}` : '/mensajes';
                                                return (
                                                    <article key={req.id} className="simple-card grid gap-4 p-5">
                                                        <div className="flex items-start justify-between gap-4">
                                                            <div className="min-w-0">
                                                                <h3 className="text-lg font-semibold">{req.creator?.displayName || (creatorHandle ? `@${creatorHandle}` : 'Creador')}</h3>
                                                                <p className="text-sm text-(--fg-muted)">{status}. {shortDate(req.createdAt)}</p>
                                                            </div>
                                                            <p className="text-lg font-semibold">{price(req.offeredAmount, req.currency)}</p>
                                                        </div>
                                                        <p>{req.prompt}</p>
                                                        {req.creatorNote ? <p className="rounded-[1.25rem] bg-(--bg-subtle) px-4 py-3">{req.creatorNote}</p> : null}
                                                        {req.deliveredMediaUrl ? (
                                                            req.deliveredMediaType === 'video' ? <video src={req.deliveredMediaUrl} controls playsInline className="max-h-96 w-full rounded-[1.25rem] bg-black" />
                                                                : req.deliveredMediaType === 'audio' ? <audio src={req.deliveredMediaUrl} controls className="w-full" />
                                                                : <img src={req.deliveredMediaUrl} alt={req.deliveredMediaTitle || 'Lo que pediste'} className="max-h-96 w-full rounded-[1.25rem] object-cover" />
                                                        ) : null}
                                                        <div className="flex flex-wrap gap-2">
                                                            {req.deliveredMediaUrl ? <a href={req.deliveredMediaUrl} target="_blank" rel="noreferrer" className="simple-chip simple-chip--ink">Abrir</a> : null}
                                                            <Link href={chatHref} className="simple-chip simple-chip--soft">Escribirle</Link>
                                                        </div>
                                                    </article>
                                                );
                                            })}
                                        </div>
                                    </Section>
                                ) : null}

                                {show('receipts') && (receipts.length > 0 || section === 'receipts') ? (
                                    <Section title="Pagos" empty={receipts.length === 0 ? 'Aún no hay pagos.' : null}>
                                        {section === 'receipts' && receipts.length > 5 ? <input type="search" value={receiptSearch} onChange={(e) => setReceiptSearch(e.target.value)} aria-label="Buscar un pago" placeholder="Creador o tipo de pago" className="form-input" /> : null}
                                        {visibleReceipts.length === 0 ? <p className="text-(--fg-muted)">No hay pagos con ese nombre.</p> : (
                                            <ul className="simple-card px-5 py-2">
                                                {visibleReceipts.map((r: any) => (
                                                    <li key={r.id} className="simple-row">
                                                        <span className="min-w-0 flex-1">
                                                            <span className="simple-row__title simple-row__title--wrap">{receiptEntryLabel(r.entryType)}</span>
                                                            <span className="mt-0.5 block text-sm text-(--fg-muted)">{[r.creatorHandle ? `@${r.creatorHandle}` : null, shortDate(r.createdAt), paymentMethodLabel(r.paymentMethod)].filter(Boolean).join(', ')}</span>
                                                        </span>
                                                        <span className="simple-row__end">
                                                            <span className="block font-semibold">{price(r.grossAmount, r.currency)}</span>
                                                            {receiptStatus(r.status) ? <span className="block text-sm text-(--fg-muted)">{receiptStatus(r.status)}</span> : null}
                                                        </span>
                                                    </li>
                                                ))}
                                            </ul>
                                        )}
                                        {section === 'all' && filteredReceipts.length > 5 ? <button type="button" onClick={() => setShowAllReceiptsInAll((all) => !all)} className="simple-chip justify-self-start">{showAllReceiptsInAll ? 'Ver menos' : `Ver los ${filteredReceipts.length}`}</button> : null}
                                    </Section>
                                ) : null}
                            </>
                        )}
                    </>
                )}
            </div>
        </FansShell>
    );
}

function Section({ title, empty, children }: { title: string; empty: string | null; children: ReactNode }) {
    return (
        <section className="grid grid-cols-[minmax(0,1fr)] gap-3">
            <h2 className="type-section-title">{title}</h2>
            {empty ? <p className="text-(--fg-muted)">{empty}</p> : children}
        </section>
    );
}

export default function ActividadPage() {
    return (
        <Suspense fallback={null}>
            <ActividadContent />
        </Suspense>
    );
}
