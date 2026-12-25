'use client';

import { useEffect, useState } from 'react';
import { IconCheck, IconChevronLeft, IconChevronRight, IconMapPin, IconPencil, IconPlus } from '@tabler/icons-react';
import Link from 'next/link';
import { SimpleLoading, SimpleTabs, SimpleTaskList } from '@simple/ui/layout';
import { PanelFiguresCard, PanelPageHeader, PanelStatusBadge, PanelWeekStrip } from '@simple/ui/panel';
import { localDateKey, normalizeTimezone, todayKey } from '@simple/utils';
import { useSerenata } from '@/context/serenata-context';
import { useMyMariachi } from '@/hooks/use-my-mariachi';
import { panelSectionHref } from '@/lib/panel-routes';
import { eventDateYmd, resolveSerenataBusinessTimezone } from '@/lib/serenata-dates';
import type { Serenata, SerenataGroup } from '@/lib/serenatas-api';
import { MapView } from './map-view';
import { formatDate, googleMapsUrl, money, serenataStatusLabel, serenataStatusTone } from './shared';
import { SerenataClosureActions, SerenataPastDateNotice } from './serenata-closure-actions';
import { SerenataSetlistPanel } from './serenata-setlist-panel';
import { SerenataCreateModal, SerenataForm } from './serenatas-view';

export type AgendaPart = 'day' | 'map';

const VIEWS = [{ id: 'day', label: 'Día' }, { id: 'map', label: 'Mapa' }] as const;

/** Mediodía local: al sumar días nunca cambia de fecha por el horario de verano. */
const dayOf = (key: string) => new Date(`${key}T12:00:00`);
const plural = (count: number) => `${count} ${count === 1 ? 'serenata' : 'serenatas'}`;

function shift(key: string, days: number): string {
    const date = dayOf(key);
    date.setDate(date.getDate() + days);
    return localDateKey(date);
}

function weekStartOf(key: string): string {
    return shift(key, -((dayOf(key).getDay() + 6) % 7));
}

/** Agenda: el día elegido como lista o como ruta en el mapa. */
export function AgendaView({ view, onViewChange, ownerFeaturesEnabled: isOwner, date, setDate, items, routeItems, all, closures, groups, refresh, refreshAgenda, agendaLoading, action, clearAction }: {
    view: AgendaPart;
    onViewChange: (view: AgendaPart) => void;
    ownerFeaturesEnabled: boolean;
    date: string;
    setDate: (date: string) => void;
    /** Las del día elegido. */
    items: Serenata[];
    /** Las del día que siguen por hacer, en orden de ruta. */
    routeItems: Serenata[];
    /** Todas, para marcar los días con trabajo y encontrar la próxima. */
    all: Serenata[];
    /** Ya pasaron y nadie dijo cómo terminaron. */
    closures: Serenata[];
    groups: SerenataGroup[];
    refresh: () => Promise<void>;
    refreshAgenda?: () => Promise<void>;
    agendaLoading?: boolean;
    action?: string | null;
    clearAction?: () => void;
}) {
    const { mariachi } = useMyMariachi({ enabled: isOwner });
    const { accountUser } = useSerenata();
    const timezone = isOwner ? resolveSerenataBusinessTimezone(mariachi) : normalizeTimezone(accountUser?.timezone);
    const today = todayKey(timezone);
    const [editing, setEditing] = useState<Serenata | null>(null);
    const [creating, setCreating] = useState(false);

    useEffect(() => {
        if (!isOwner || action !== 'create') return;
        setCreating(true);
        clearAction?.();
    }, [action, clearAction, isOwner]);

    const booked = all.filter((item) => item.status === 'scheduled' || item.status === 'completed');
    const countOn = (key: string) => booked.filter((item) => eventDateYmd(item.eventDate) === key).length;
    const next = booked
        .filter((item) => item.status === 'scheduled' && (eventDateYmd(item.eventDate) ?? '') > date && (eventDateYmd(item.eventDate) ?? '') >= today)
        .sort((a, b) => `${eventDateYmd(a.eventDate)}${a.eventTime}`.localeCompare(`${eventDateYmd(b.eventDate)}${b.eventTime}`))[0];
    const weekStart = weekStartOf(date);
    const weekEnd = shift(weekStart, 6);
    const week = booked.filter((item) => {
        const key = eventDateYmd(item.eventDate) ?? '';
        return key >= weekStart && key <= weekEnd;
    });
    const left = items.filter((item) => item.status === 'scheduled').length;

    const dayName = dayOf(date).toLocaleDateString('es-CL', { weekday: 'long', day: 'numeric', month: 'long' }).replace(',', '');
    const title = date !== today
        ? `${dayName[0].toUpperCase()}${dayName.slice(1)}`
        : agendaLoading ? 'Hoy'
        : items.length === 0 ? 'Hoy no tienes serenatas'
        : left === 0 ? `Hoy hiciste ${plural(items.length)}`
        : left === items.length ? `Hoy tienes ${plural(left)}` : `Te ${left === 1 ? 'queda' : 'quedan'} ${plural(left)} hoy`;

    async function handleSaved(item: Serenata) {
        const key = eventDateYmd(item.eventDate);
        if (key) setDate(key);
        await refresh();
        await refreshAgenda?.();
    }
    const closeForm = () => { setEditing(null); setCreating(false); };

    return (
        <div>
            <PanelPageHeader
                title={title}
                actions={isOwner ? (
                    <button type="button" onClick={() => setCreating(true)} className="simple-chip simple-chip--ink"><IconPlus size={18} aria-hidden /> Nueva serenata</button>
                ) : null}
            />

            <div className="mb-5 flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
                {isOwner ? <SimpleTabs label="Cómo ver el día" items={VIEWS} value={view} onChange={onViewChange} /> : <span />}
                <div className="flex gap-2">
                    <button type="button" onClick={() => setDate(today)} className="simple-chip" aria-pressed={date === today}>Hoy</button>
                    <button type="button" onClick={() => setDate(shift(date, -7))} aria-label="Semana anterior" className="simple-round"><IconChevronLeft size={20} aria-hidden /></button>
                    <button type="button" onClick={() => setDate(shift(date, 7))} aria-label="Semana siguiente" className="simple-round"><IconChevronRight size={20} aria-hidden /></button>
                </div>
            </div>

            <div className={`grid grid-cols-[minmax(0,1fr)] items-start gap-4 ${view === 'day' ? 'lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]' : ''}`}>
                <section className="simple-card min-w-0 p-5" aria-label={title}>
                    <PanelWeekStrip weekStart={dayOf(weekStart)} selectedKey={date} todayKey={today} countOn={countOn} unit={['serenata', 'serenatas']} onPick={(day) => setDate(localDateKey(day))} />
                    {agendaLoading ? <div className="flex justify-center py-16"><SimpleLoading label="Cargando el día" /></div>
                        : view === 'map' && routeItems.length > 0 ? <MapView items={routeItems} />
                        : view === 'day' && items.length > 0 ? (
                            <ol className="mt-4 -mb-2">
                                {items.map((item) => <AgendaRow key={item.id} item={item} isOwner={isOwner} timezone={timezone} today={today} refresh={refresh} onEdit={setEditing} />)}
                            </ol>
                        ) : (
                            <div className="flex flex-wrap items-center justify-between gap-3 px-1 pt-6 pb-2">
                                <p className="text-(--fg-muted)">{view === 'map' ? 'No hay ruta que mostrar este día.' : 'Nada agendado este día.'}</p>
                                {next ? (
                                    <button type="button" className="simple-chip" onClick={() => setDate(eventDateYmd(next.eventDate)!)}>Ir a la próxima, {formatDate(next.eventDate)}</button>
                                ) : null}
                            </div>
                        )}
                </section>

                {view === 'day' ? (
                    <div className="grid min-w-0 gap-4">
                        <PanelFiguresCard
                            title={date === today || (today >= weekStart && today <= weekEnd) ? 'Esta semana' : `Semana del ${dayOf(weekStart).getDate()}`}
                            figures={[
                                { label: week.length === 1 ? 'Serenata' : 'Serenatas', value: week.length },
                                ...(isOwner ? [{ label: 'Suman', value: money(week.reduce((sum, item) => sum + (item.price ?? 0), 0)) }] : []),
                            ]}
                        />
                        <SimpleTaskList
                            title="Por cerrar"
                            tasks={closures.map((item) => ({
                                key: item.id,
                                icon: IconCheck,
                                title: item.recipientName,
                                detail: `Fue el ${formatDate(item.eventDate)}`,
                                action: 'Cerrar',
                                ...(item.status === 'scheduled'
                                    ? { onAction: () => setDate(eventDateYmd(item.eventDate)!) }
                                    : { href: `${panelSectionHref('solicitudes')}?serenata=${encodeURIComponent(item.id)}` }),
                            }))}
                            LinkComponent={Link}
                        />
                    </div>
                ) : null}
            </div>

            {editing || creating ? (
                <SerenataCreateModal onClose={closeForm}>
                    <SerenataForm
                        title={editing ? 'Editar serenata' : 'Nueva serenata'}
                        item={editing ?? undefined}
                        groups={groups}
                        refresh={refresh}
                        onDone={async (item) => {
                            await handleSaved(item);
                            closeForm();
                        }}
                        onCancel={closeForm}
                        modal
                    />
                </SerenataCreateModal>
            ) : null}
        </div>
    );
}

function AgendaRow({ item, isOwner, timezone, today, refresh, onEdit }: { item: Serenata; isOwner: boolean; timezone: string; today: string; refresh: () => Promise<void>; onEdit: (item: Serenata) => void }) {
    const started = (eventDateYmd(item.eventDate) ?? '') <= today;
    return (
        <li className="simple-row flex-wrap items-start!" data-done={item.status === 'completed' || undefined}>
            <span className="simple-row__lead pt-0.5">{item.eventTime}</span>
            <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-baseline justify-between gap-x-3">
                    <p className="simple-row__title simple-row__title--wrap">{item.recipientName}</p>
                    {isOwner ? <p className="font-semibold">{money(item.price)}</p> : null}
                </div>
                <p className="simple-row__detail whitespace-normal!">{[item.address, item.comuna, `${item.duration} min`].filter(Boolean).join(', ')}</p>
                {item.status === 'scheduled' ? null : <p className="mt-2"><PanelStatusBadge size="sm" tone={serenataStatusTone(item.status)} label={serenataStatusLabel(item.status)} /></p>}
                {isOwner ? <SerenataPastDateNotice item={item} timezone={timezone} /> : null}
            </div>
            {/* En el celular los botones usan todo el ancho, no solo la columna del texto. */}
            <div className="basis-full sm:pl-16">
                <div className="flex flex-wrap items-center gap-2">
                    {item.status === 'scheduled' ? <a className="simple-chip" href={googleMapsUrl(item)} target="_blank" rel="noreferrer"><IconMapPin size={18} aria-hidden /> Cómo llegar</a> : null}
                    {isOwner ? (
                        <>
                            <button type="button" className="simple-chip" onClick={() => onEdit(item)}><IconPencil size={18} aria-hidden /> Editar</button>
                            <SerenataClosureActions item={item} refresh={refresh} inline timezone={timezone} canComplete={started} />
                        </>
                    ) : null}
                </div>
                {isOwner ? null : <SerenataSetlistPanel serenata={item} mode="musician" refresh={refresh} />}
            </div>
        </li>
    );
}
