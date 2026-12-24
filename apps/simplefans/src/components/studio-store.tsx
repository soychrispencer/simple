'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, type FormEvent, type ReactNode } from 'react';
import { IconCopy, IconPlus, IconUpload } from '@tabler/icons-react';
import { SimpleMenu, SimpleTabs } from '@simple/ui/layout';
import { MediaImage } from '@simple/ui/content';
import { BrandIcon } from '@simple/ui/brand';
import { PanelButton, PanelField, PanelScrollModal, usePanelConfirm } from '@simple/ui/panel';
import { convertFansAmount, fansFetch, formatFansMoney, type FansCurrencyCode } from '@/lib/fans-api';

export type StoreSection = 'catalog' | 'campaigns' | 'orders';
type OfferKind = 'tier' | 'collection' | 'tip' | 'promo' | 'pass';
type OrdersFilter = 'all' | 'open' | 'delivered' | 'rejected';

const OFFERS: Record<OfferKind, { path: string; create: string; edit: string; description: string; noun: string; empty: string }> = {
    tier: { path: 'tiers', create: 'Nueva suscripción', edit: 'Editar suscripción', description: 'Pagan cada cierto tiempo y ven todo tu contenido.', noun: 'la suscripción', empty: 'Crea la primera para que tus fans te apoyen cada mes.' },
    collection: { path: 'collections', create: 'Nuevo pack', edit: 'Editar pack', description: 'Varios archivos juntos, se pagan una vez.', noun: 'el pack', empty: 'Junta fotos, videos o audios y véndelos juntos.' },
    tip: { path: 'tip-menu', create: 'Nueva propina', edit: 'Editar propina', description: 'Algo pequeño con precio fijo, como un saludo.', noun: 'la propina', empty: 'Ofrece saludos o detalles con precio fijo.' },
    promo: { path: 'promo-links', create: 'Nuevo código', edit: 'Editar código', description: 'Un descuento con su propio enlace. Sabrás cuántos llegan desde cada lugar.', noun: 'el código', empty: 'Crea descuentos y mira cuántos llegan desde cada red.' },
    pass: { path: 'vip-passes', create: 'Nueva invitación', edit: 'Editar invitación', description: 'Regala unas horas de acceso para que te conozcan.', noun: 'la invitación', empty: 'Regala unas horas de acceso a quien tú quieras.' },
};

const EMPTY_FORM: Record<OfferKind, Record<string, string>> = {
    tier: { name: '', price: '12', period: '30', trial: '0', description: '', perks: '' },
    collection: { name: '', price: '15', description: '' },
    tip: { name: '', price: '5', description: '' },
    promo: { code: '', discount: '15', source: 'TikTok', limit: '', hours: '' },
    pass: { code: '', label: 'Invitación especial', hours: '24', limit: '25' },
};

const PERIOD_ES: Record<number, string> = { 30: 'al mes', 90: 'cada 3 meses', 180: 'cada 6 meses' };

const isOpenOrder = (order: any) => order.status === 'pending' || order.status === 'in_progress';
const day = (value?: string | null) => {
    const date = value ? new Date(value) : null;
    return date && !Number.isNaN(date.getTime()) ? date.toLocaleDateString('es-CL', { day: 'numeric', month: 'short' }) : null;
};

/** Cuánto queda para entregar un pedido. */
function orderDeadline(order: { createdAt?: string | null; deliveryDays?: number | null }): string {
    const days = Number(order.deliveryDays) > 0 ? Number(order.deliveryDays) : 3;
    const created = order.createdAt ? new Date(order.createdAt).getTime() : NaN;
    if (Number.isNaN(created)) return `Tienes ${days} días para entregarlo`;
    const left = Math.ceil((created + days * 86_400_000 - Date.now()) / 86_400_000);
    if (left < 0) return `Atrasado ${Math.abs(left)} ${left === -1 ? 'día' : 'días'}`;
    if (left === 0) return 'Se entrega hoy';
    if (left === 1) return 'Se entrega mañana';
    return `Quedan ${left} días`;
}

/** Todo lo que vende un creador: suscripciones, packs, propinas, códigos, invitaciones y pedidos. */
export function StudioStore({ overview, section, displayCurrency, onSectionChange, onRefresh, onNotice }: {
    overview: any;
    section: StoreSection;
    displayCurrency: FansCurrencyCode;
    onSectionChange: (section: StoreSection) => void;
    onRefresh: () => void;
    onNotice: (message: string) => void;
}) {
    const router = useRouter();
    const { confirm } = usePanelConfirm();
    const [editor, setEditor] = useState<{ kind: OfferKind; id: string | null } | null>(null);
    const [form, setForm] = useState<Record<string, string>>({});
    const [vaultIds, setVaultIds] = useState<string[]>([]);
    const [saving, setSaving] = useState(false);
    const [formError, setFormError] = useState('');
    const [busyId, setBusyId] = useState<string | null>(null);
    const [uploading, setUploading] = useState(false);
    const [filter, setFilter] = useState<OrdersFilter>('all');
    const [orderModal, setOrderModal] = useState<{ mode: 'deliver' | 'reject'; order: any } | null>(null);
    const [replies, setReplies] = useState<Record<string, { vaultItemId: string; note: string }>>({});
    const [agendaSlug, setAgendaSlug] = useState<string>(overview?.activeProfile?.agendaSlug ?? '');

    const profile = overview.activeProfile;
    const base = `/api/fans/studio/profiles/${profile.id}`;
    const vault = (overview.vaultItems ?? []) as any[];
    const orders = [...((overview.customRequests ?? []) as any[])].sort((a, b) => Number(isOpenOrder(b)) - Number(isOpenOrder(a)) || new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime());
    const openOrders = orders.filter(isOpenOrder).length;
    const price = (amount: number, currency?: string) => formatFansMoney(convertFansAmount(amount, (currency || profile.currency || 'USD') as FansCurrencyCode, displayCurrency), displayCurrency);
    const set = (key: string) => (event: { target: { value: string } }) => setForm((current) => ({ ...current, [key]: event.target.value }));

    function openEditor(kind: OfferKind, item?: any) {
        const values: Record<string, string> = !item ? EMPTY_FORM[kind]
            : kind === 'tier' ? { name: item.name, price: String(item.priceAmount), period: String(item.billingPeriodDays || 30), trial: String(item.trialDays || 0), description: item.description || '', perks: (Array.isArray(item.perksJson) ? item.perksJson : []).join(', ') }
            : { name: item.title, price: String(item.priceAmount), description: item.description || '' };
        setForm(values);
        setVaultIds([]);
        setFormError('');
        setEditor({ kind, id: item?.id ?? null });
    }

    async function save(event: FormEvent) {
        event.preventDefault();
        if (!editor) return;
        const { kind, id } = editor;
        if (kind === 'collection' && !id && vaultIds.length === 0) {
            setFormError('Elige al menos un archivo.');
            return;
        }
        const amount = Math.max(1, Number(form.price) || 1);
        const description = form.description?.trim() || null;
        const body: Record<string, unknown> = kind === 'tier' ? {
            name: form.name.trim(),
            description,
            priceAmount: amount,
            billingPeriodDays: Number(form.period),
            trialDays: Number(form.trial),
            perks: form.perks.split(/[,;\n]/).map((perk) => perk.trim()).filter(Boolean).slice(0, 8),
        } : kind === 'collection' ? {
            title: form.name.trim(),
            description: description ?? '',
            priceAmount: amount,
            ...(id ? {} : { vaultItemIds: vaultIds }),
        } : kind === 'tip' ? { title: form.name.trim(), description, priceAmount: amount }
        : kind === 'promo' ? {
            code: form.code,
            sourceLabel: form.source,
            discountPct: Math.max(0, Math.min(80, Number(form.discount) || 0)),
            maxRedemptions: Number(form.limit) > 0 ? Number(form.limit) : null,
            expiresInHours: Number(form.hours) > 0 ? Number(form.hours) : null,
        } : {
            code: form.code,
            label: form.label.trim() || 'Invitación especial',
            durationHours: Number(form.hours),
            maxRedemptions: Math.max(1, Number(form.limit) || 20),
        };
        setSaving(true);
        const res = await fansFetch(`${base}/${OFFERS[kind].path}${id ? `/${id}` : ''}`, { method: id ? 'PATCH' : 'POST', body: JSON.stringify(body) });
        setSaving(false);
        if (!res.ok) {
            setFormError(res.error || 'No pudimos guardarlo. Inténtalo de nuevo.');
            return;
        }
        setEditor(null);
        onNotice('Guardado.');
        onRefresh();
    }

    async function setActive(kind: OfferKind, id: string, isActive: boolean) {
        setBusyId(id);
        const res = await fansFetch(`${base}/${OFFERS[kind].path}/${id}`, { method: 'PATCH', body: JSON.stringify({ isActive }) });
        setBusyId(null);
        onNotice(res.ok ? (isActive ? 'Ya se puede usar de nuevo.' : 'Quedó en pausa.') : res.error || 'No pudimos cambiarlo.');
        if (res.ok) onRefresh();
    }

    async function remove(kind: OfferKind, id: string, name: string) {
        const yes = await confirm({ title: `¿Eliminar ${OFFERS[kind].noun} ${name}?`, message: 'No se puede deshacer.', confirmLabel: 'Eliminar', tone: 'danger' });
        if (!yes) return;
        const res = await fansFetch(`${base}/${OFFERS[kind].path}/${id}`, { method: 'DELETE' });
        onNotice(res.ok ? 'Eliminado.' : res.error || 'No pudimos eliminarlo.');
        if (res.ok) onRefresh();
    }

    async function upload(files: FileList | null, folderName: string, onDone: (ids: string[]) => void) {
        if (!files || files.length === 0) return;
        const list = Array.from(files);
        setUploading(true);
        const ids: string[] = [];
        let error = '';
        for (const file of list) {
            const data = new FormData();
            data.append('file', file);
            data.append('folderName', folderName);
            data.append('title', file.name.replace(/\.[^.]+$/, '') || 'Archivo');
            const res = await fetch(`${base}/vault/upload`, { method: 'POST', credentials: 'include', body: data }).catch(() => null);
            const json = res ? await res.json().catch(() => ({})) : {};
            if (res?.ok && json.item?.id) ids.push(json.item.id);
            else error = json.error || `No pudimos subir ${file.name}.`;
        }
        setUploading(false);
        setFormError(error);
        if (ids.length > 0) {
            onDone(ids);
            onRefresh();
        }
    }

    async function answerOrder(order: any, action: 'deliver' | 'reject') {
        const reply = replies[order.id] ?? { vaultItemId: '', note: '' };
        setSaving(true);
        const res = await fansFetch(`${base}/custom-requests/${order.id}/respond`, {
            method: 'POST',
            body: JSON.stringify({ action, deliveredVaultItemId: action === 'deliver' ? reply.vaultItemId : undefined, creatorNote: reply.note.trim() || undefined }),
        });
        setSaving(false);
        if (!res.ok) {
            setFormError(res.error || 'No pudimos responder el pedido.');
            return;
        }
        setOrderModal(null);
        onNotice(action === 'deliver' ? 'Entregado. Tu fan ya lo tiene.' : 'Pedido rechazado. Le avisamos a tu fan.');
        onRefresh();
    }

    async function openChat(order: any) {
        if (order.conversationId || !order.fanUserId) {
            router.push(order.conversationId ? `/mensajes?conv=${encodeURIComponent(order.conversationId)}` : '/mensajes');
            return;
        }
        setBusyId(order.id);
        const res = await fansFetch<{ conversation?: { id: string } }>('/api/fans/messages/conversations', { method: 'POST', body: JSON.stringify({ creatorProfileId: profile.id, fanUserId: order.fanUserId }) });
        setBusyId(null);
        if (res.ok && res.conversation?.id) router.push(`/mensajes?conv=${encodeURIComponent(res.conversation.id)}`);
        else onNotice(res.error || 'No pudimos abrir la conversación.');
    }

    async function saveAgenda(slug: string | null) {
        const res = await fansFetch(base, { method: 'PATCH', body: JSON.stringify({ agendaSlug: slug }) });
        onNotice(res.ok ? (slug ? 'Tus fans ya pueden reservar contigo.' : 'Quitamos las reservas.') : res.error || 'No pudimos guardarlo.');
        if (res.ok) {
            setAgendaSlug(slug ?? '');
            onRefresh();
        }
    }

    async function copy(text: string) {
        await navigator.clipboard?.writeText(text);
        onNotice('Enlace copiado.');
    }

    const menu = (kind: OfferKind, item: any, name: string) => (
        <SimpleMenu
            label={`Opciones de ${name}`}
            disabled={busyId === item.id}
            items={[
                kind !== 'promo' && kind !== 'pass' && { label: 'Editar', onSelect: () => openEditor(kind, item) },
                kind !== 'tip' && { label: item.isActive === false ? 'Activar' : 'Pausar', onSelect: () => void setActive(kind, item.id, item.isActive === false) },
                { label: 'Eliminar', onSelect: () => void remove(kind, item.id, name) },
            ]}
        />
    );
    const group = (kind: OfferKind, title: string, items: any[], row: (item: any) => ReactNode) => (
        <section className="grid grid-cols-[minmax(0,1fr)] gap-3">
            <div className="flex items-center justify-between gap-4">
                <h2 className="type-section-title">{title}</h2>
                <button type="button" className="simple-round" aria-label={OFFERS[kind].create} onClick={() => openEditor(kind)}><IconPlus size={20} /></button>
            </div>
            {items.length === 0 ? <p className="text-(--fg-muted)">{OFFERS[kind].empty}</p> : <ul className="simple-card px-5 py-2">{items.map((item) => <li key={item.id} className="simple-row">{row(item)}</li>)}</ul>}
        </section>
    );
    const text = (title: string, detail: string, extra?: string) => (
        <span className="min-w-0 flex-1">
            <span className="simple-row__title simple-row__title--wrap">{title}</span>
            <span className="block text-sm text-(--fg-muted)">{detail}</span>
            {extra ? <span className="block text-sm text-(--fg-muted)">{extra}</span> : null}
        </span>
    );
    const campaignState = (item: any, used: number, limit: number) => item.isActive === false ? 'En pausa'
        : item.expiresAt && new Date(item.expiresAt).getTime() <= Date.now() ? 'Venció'
        : limit > 0 && used >= limit ? 'Se acabaron los cupos'
        : item.expiresAt ? `Hasta el ${day(item.expiresAt)}` : 'Activo';
    const shown = orders.filter((order) => filter === 'all' || (filter === 'open' ? isOpenOrder(order) : order.status === filter));
    const currentOrder = orderModal?.order;
    const reply = (currentOrder && replies[currentOrder.id]) || { vaultItemId: '', note: '' };
    const setReply = (patch: Partial<typeof reply>) => currentOrder && setReplies((current) => ({ ...current, [currentOrder.id]: { ...reply, ...patch } }));

    return (
        <div className="grid grid-cols-[minmax(0,1fr)] gap-8">
            <div className="grid grid-cols-[minmax(0,1fr)] items-center gap-3 lg:grid-cols-[minmax(0,1fr)_auto]">
                <SimpleTabs label="Partes de la tienda" items={[{ id: 'catalog', label: 'Lo que vendes' }, { id: 'campaigns', label: 'Promociones' }, { id: 'orders', label: 'Pedidos', count: openOrders || null }]} value={section} onChange={onSectionChange} />
                <Link href="/mensajes?broadcast=1" className="simple-link justify-self-start">Escribir a todos tus fans</Link>
            </div>

            {section === 'catalog' ? (
                <>
                    {group('tier', 'Suscripciones', overview.tiers ?? [], (tier) => (
                        <>
                            {text(tier.name, `${price(tier.priceAmount, tier.currency)} ${PERIOD_ES[tier.billingPeriodDays] ?? `cada ${tier.billingPeriodDays} días`}${tier.trialDays ? `, ${tier.trialDays} días gratis` : ''}`, `${tier.subscribersCount ?? 0} ${(tier.subscribersCount ?? 0) === 1 ? 'suscriptor' : 'suscriptores'}${tier.isActive === false ? ', en pausa' : ''}`)}
                            {menu('tier', tier, tier.name)}
                        </>
                    ))}
                    {group('collection', 'Packs', overview.collections ?? [], (pack) => (
                        <>
                            <span className="grid size-16 shrink-0 place-items-center overflow-hidden rounded-[1.25rem] bg-(--bg-subtle)">{pack.coverUrl ? <MediaImage src={pack.coverUrl} alt="" sizes="64px" className="size-full object-cover" /> : <BrandIcon appId="simplefans" variant="ghost" />}</span>
                            {text(pack.title, `${price(pack.priceAmount, pack.currency)}, ${pack.itemsCount} ${pack.itemsCount === 1 ? 'archivo' : 'archivos'}`, `${pack.salesCount ?? 0} ${(pack.salesCount ?? 0) === 1 ? 'vendido' : 'vendidos'}${pack.isActive === false ? ', en pausa' : ''}`)}
                            {menu('collection', pack, pack.title)}
                        </>
                    ))}
                    {group('tip', 'Propinas', overview.tipMenu ?? [], (tip) => <>{text(tip.title, [price(tip.priceAmount, tip.currency), tip.description].filter(Boolean).join('. '))}{menu('tip', tip, tip.title)}</>)}
                    {overview.availableAgendaProfile || profile.agendaSlug ? (
                        <section className="simple-card grid gap-4 p-5 lg:p-6">
                            <div><h2 className="type-section-title">Reservas contigo</h2><p className="mt-1 text-(--fg-muted)">Tus fans pueden pedir una hora desde tu página, usando tu Agenda.</p></div>
                            <form className="flex flex-wrap gap-2" onSubmit={(event) => { event.preventDefault(); void saveAgenda(agendaSlug.trim() || null); }}>
                                <input value={agendaSlug} onChange={(event) => setAgendaSlug(event.target.value)} aria-label="Tu nombre en Agenda" placeholder={overview.availableAgendaProfile?.slug || 'tu-nombre-en-agenda'} className="form-input min-w-48 flex-1" />
                                {overview.availableAgendaProfile && agendaSlug !== overview.availableAgendaProfile.slug
                                    ? <button type="button" className="simple-chip simple-chip--ink" onClick={() => void saveAgenda(overview.availableAgendaProfile.slug)}>Usar mi Agenda</button>
                                    : <button type="submit" disabled={agendaSlug === (profile.agendaSlug ?? '')} className="simple-chip simple-chip--ink">Guardar</button>}
                                {profile.agendaSlug ? <button type="button" className="simple-chip simple-chip--soft" onClick={() => void saveAgenda(null)}>Quitar</button> : null}
                            </form>
                        </section>
                    ) : null}
                </>
            ) : null}

            {section === 'campaigns' ? (
                <>
                    {group('promo', 'Códigos de descuento', overview.promoLinks ?? [], (promo) => {
                        const used = Number(promo.conversionsCount) || 0;
                        const limit = Number(promo.maxRedemptions) || 0;
                        return (
                            <>
                                {text(promo.code, `${promo.discountPct > 0 ? `${promo.discountPct}% menos` : 'Solo enlace'}${promo.sourceLabel ? `, ${promo.sourceLabel}` : ''}. ${campaignState(promo, used, limit)}`, `${Number(promo.clicksCount) || 0} visitas, ${used} ${used === 1 ? 'uso' : 'usos'}${limit ? ` de ${limit}` : ''}`)}
                                <button type="button" className="simple-round simple-round--muted" aria-label={`Copiar el enlace de ${promo.code}`} onClick={() => void copy(`${window.location.origin}/creador/${profile.handle}?promo=${encodeURIComponent(promo.code)}`)}><IconCopy size={20} /></button>
                                {menu('promo', promo, promo.code)}
                            </>
                        );
                    })}
                    {group('pass', 'Invitaciones gratis', overview.vipPasses ?? [], (pass) => {
                        const used = Number(pass.redemptionsCount) || 0;
                        const limit = Math.max(1, Number(pass.maxRedemptions) || 1);
                        return (
                            <>
                                {text(pass.label || pass.code, `${pass.durationHours} horas gratis, código ${pass.code}. ${campaignState(pass, used, limit)}`, `${used} de ${limit} usadas`)}
                                <button type="button" className="simple-round simple-round--muted" aria-label={`Copiar el enlace de ${pass.code}`} onClick={() => void copy(`${window.location.origin}/creador/${profile.handle}?pass=${encodeURIComponent(pass.code)}`)}><IconCopy size={20} /></button>
                                {menu('pass', pass, pass.code)}
                            </>
                        );
                    })}
                </>
            ) : null}

            {section === 'orders' ? (orders.length === 0 ? <p className="text-(--fg-muted)">Cuando un fan te pida algo a medida, lo verás aquí. Su pago queda guardado hasta que lo entregues.</p> : (
                <section className="grid grid-cols-[minmax(0,1fr)] gap-4">
                    <SimpleTabs
                        filter
                        label="Filtrar pedidos"
                        value={filter}
                        onChange={setFilter}
                        items={([{ id: 'all', label: 'Todos' }, { id: 'open', label: 'Por entregar' }, { id: 'delivered', label: 'Entregados' }, { id: 'rejected', label: 'Rechazados' }] as const).filter(({ id }) => id === 'all' || orders.some((order) => (id === 'open' ? isOpenOrder(order) : order.status === id)))}
                    />
                    {shown.map((order) => (
                        <article key={order.id} className="simple-card grid gap-4 p-5">
                            <div className="flex items-start justify-between gap-4">
                                <div className="min-w-0"><h3 className="text-lg font-semibold">{order.fanName || 'Fan'}</h3><p className="text-sm text-(--fg-muted)">{isOpenOrder(order) ? orderDeadline(order) : order.status === 'delivered' ? 'Entregado' : 'Rechazado, se devolvió el pago'}{day(order.createdAt) ? `. Lo pidió el ${day(order.createdAt)}` : ''}</p></div>
                                <p className="shrink-0 text-lg font-semibold">{price(order.offeredAmount, order.currency)}</p>
                            </div>
                            <p>{order.prompt}</p>
                            {!isOpenOrder(order) && (order.deliveredVaultItemTitle || order.creatorNote) ? <p className="rounded-[1.25rem] bg-(--bg-subtle) px-4 py-3">{[order.deliveredVaultItemTitle, order.creatorNote].filter(Boolean).join('. ')}</p> : null}
                            <div className="flex flex-wrap gap-2">
                                {isOpenOrder(order) ? <button type="button" className="simple-chip simple-chip--ink" onClick={() => { setFormError(''); setOrderModal({ mode: 'deliver', order }); }}>Entregar</button> : null}
                                <button type="button" disabled={busyId === order.id} className="simple-chip simple-chip--soft" onClick={() => void openChat(order)}>Escribirle</button>
                                {isOpenOrder(order) ? <button type="button" className="simple-chip simple-chip--soft" onClick={() => { setFormError(''); setOrderModal({ mode: 'reject', order }); }}>Rechazar</button> : null}
                            </div>
                        </article>
                    ))}
                </section>
            )) : null}

            {editor ? (
                <PanelScrollModal
                    title={editor.id ? OFFERS[editor.kind].edit : OFFERS[editor.kind].create}
                    description={OFFERS[editor.kind].description}
                    onClose={() => setEditor(null)}
                    footer={<div className="modal-actions"><PanelButton variant="secondary" onClick={() => setEditor(null)}>Cancelar</PanelButton><PanelButton type="submit" form="fans-offer-form" disabled={saving || uploading}>{saving ? 'Guardando…' : editor.id ? 'Guardar' : 'Crear'}</PanelButton></div>}
                >
                    <form id="fans-offer-form" onSubmit={save} className="grid gap-5">
                        {editor.kind === 'promo' || editor.kind === 'pass' ? (
                            <>
                                <PanelField label={editor.kind === 'promo' ? 'Código' : 'Código, si quieres uno propio'}><input value={form.code} onChange={(event) => setForm((current) => ({ ...current, code: event.target.value.toUpperCase() }))} placeholder={editor.kind === 'promo' ? 'VERANO20' : 'Lo creamos por ti'} className="form-input" /></PanelField>
                                {editor.kind === 'promo' ? (
                                    <>
                                        <div className="grid gap-4 sm:grid-cols-2">
                                            <PanelField label="Descuento, en %"><input type="number" min={0} max={80} inputMode="numeric" value={form.discount} onChange={set('discount')} className="form-input" /></PanelField>
                                            <PanelField label="Dónde lo compartirás"><input value={form.source} onChange={set('source')} className="form-input" /></PanelField>
                                        </div>
                                        <div className="grid gap-4 sm:grid-cols-2">
                                            <PanelField label="Cuántas personas pueden usarlo"><input type="number" min={1} inputMode="numeric" value={form.limit} onChange={set('limit')} placeholder="Todas" className="form-input" /></PanelField>
                                            <PanelField label="Hasta cuándo"><select value={form.hours} onChange={set('hours')} className="form-select"><option value="">Siempre</option><option value="24">24 horas</option><option value="48">48 horas</option><option value="168">7 días</option></select></PanelField>
                                        </div>
                                    </>
                                ) : (
                                    <>
                                        <PanelField label="Cómo se llama"><input value={form.label} onChange={set('label')} className="form-input" /></PanelField>
                                        <div className="grid gap-4 sm:grid-cols-2">
                                            <PanelField label="Cuánto dura"><select value={form.hours} onChange={set('hours')} className="form-select"><option value="24">24 horas</option><option value="48">48 horas</option><option value="72">72 horas</option></select></PanelField>
                                            <PanelField label="Para cuántas personas"><input type="number" min={1} max={500} inputMode="numeric" value={form.limit} onChange={set('limit')} className="form-input" /></PanelField>
                                        </div>
                                    </>
                                )}
                            </>
                        ) : (
                            <>
                                <PanelField label="Nombre"><input required value={form.name} onChange={set('name')} placeholder={editor.kind === 'tier' ? 'Club mensual' : editor.kind === 'collection' ? 'Rutina completa' : 'Saludo personal'} className="form-input" /></PanelField>
                                <div className="grid gap-4 sm:grid-cols-2">
                                    <PanelField label="Precio en dólares"><input required type="number" min={1} inputMode="numeric" value={form.price} onChange={set('price')} className="form-input" /></PanelField>
                                    {editor.kind === 'tier' ? <PanelField label="Se paga"><select value={form.period} onChange={set('period')} className="form-select"><option value="30">Cada mes</option><option value="90">Cada 3 meses</option><option value="180">Cada 6 meses</option></select></PanelField> : null}
                                </div>
                                <PanelField label="Qué incluye, opcional"><input value={form.description} onChange={set('description')} className="form-input" /></PanelField>
                                {editor.kind === 'tier' ? (
                                    <>
                                        <PanelField label="Beneficios, separados por coma"><input value={form.perks} onChange={set('perks')} placeholder="Chat directo, fotos cada semana" className="form-input" /></PanelField>
                                        <PanelField label="Días gratis para probar"><select value={form.trial} onChange={set('trial')} className="form-select"><option value="0">Ninguno</option><option value="3">3 días</option><option value="7">7 días</option></select></PanelField>
                                    </>
                                ) : null}
                                {editor.kind === 'collection' && !editor.id ? (
                                    <div className="grid gap-3">
                                        <p className="font-semibold">Archivos{vaultIds.length > 0 ? `, ${vaultIds.length} ${vaultIds.length === 1 ? 'elegido' : 'elegidos'}` : ''}</p>
                                        <div className="flex flex-wrap gap-2">
                                            <label className="simple-chip simple-chip--soft cursor-pointer"><IconUpload size={18} aria-hidden /> {uploading ? 'Subiendo…' : 'Subir'}<input type="file" multiple accept="image/*,video/*,audio/*" disabled={uploading} className="sr-only" onChange={(event) => { void upload(event.target.files, 'Packs', (ids) => setVaultIds((current) => [...new Set([...current, ...ids])])); event.target.value = ''; }} /></label>
                                            {vault.map((item) => <button key={item.id} type="button" aria-pressed={vaultIds.includes(item.id)} className="simple-chip simple-chip--soft max-w-full" onClick={() => setVaultIds((current) => (current.includes(item.id) ? current.filter((id) => id !== item.id) : [...current, item.id]))}><span className="truncate">{item.title}</span></button>)}
                                        </div>
                                    </div>
                                ) : null}
                            </>
                        )}
                        {formError ? <p className="simple-notice simple-notice--error" role="alert">{formError}</p> : null}
                    </form>
                </PanelScrollModal>
            ) : null}

            {orderModal && currentOrder ? (
                <PanelScrollModal
                    title={orderModal.mode === 'deliver' ? 'Entregar pedido' : 'Rechazar pedido'}
                    description={`${currentOrder.fanName || 'Fan'}, ${price(currentOrder.offeredAmount, currentOrder.currency)}`}
                    onClose={() => setOrderModal(null)}
                    footer={(
                        <div className="modal-actions">
                            <PanelButton variant="secondary" onClick={() => setOrderModal(null)}>Cancelar</PanelButton>
                            {orderModal.mode === 'deliver'
                                ? <PanelButton disabled={!reply.vaultItemId || saving || uploading} onClick={() => void answerOrder(currentOrder, 'deliver')}>{saving ? 'Enviando…' : 'Entregar'}</PanelButton>
                                : <PanelButton variant="danger" disabled={saving} onClick={() => void answerOrder(currentOrder, 'reject')}>{saving ? 'Rechazando…' : 'Rechazar y devolver'}</PanelButton>}
                        </div>
                    )}
                >
                    <div className="grid gap-5">
                        <p className="rounded-[1.25rem] bg-(--bg-subtle) px-5 py-4">{currentOrder.prompt}</p>
                        {orderModal.mode === 'deliver' ? (
                            <div className="grid gap-3">
                                <PanelField label="Archivo para tu fan">
                                    <select value={reply.vaultItemId} onChange={(event) => setReply({ vaultItemId: event.target.value })} className="form-select"><option value="">Elegir</option>{vault.map((item) => <option key={item.id} value={item.id}>{item.title}</option>)}</select>
                                </PanelField>
                                <label className="simple-chip simple-chip--soft cursor-pointer justify-self-start"><IconUpload size={18} aria-hidden /> {uploading ? 'Subiendo…' : 'Subir uno nuevo'}<input type="file" accept="image/*,video/*,audio/*" disabled={uploading} className="sr-only" onChange={(event) => { void upload(event.target.files, 'Pedidos', ([id]) => setReply({ vaultItemId: id })); event.target.value = ''; }} /></label>
                            </div>
                        ) : <p>Se cancela y le devolvemos el pago a tu fan.</p>}
                        <PanelField label={orderModal.mode === 'deliver' ? 'Un mensaje, opcional' : 'Por qué, opcional. Tu fan lo verá'}><textarea rows={3} value={reply.note} onChange={(event) => setReply({ note: event.target.value })} className="form-textarea" /></PanelField>
                        {formError ? <p className="simple-notice simple-notice--error" role="alert">{formError}</p> : null}
                    </div>
                </PanelScrollModal>
            ) : null}
        </div>
    );
}
