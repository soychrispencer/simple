'use client';

import Link from 'next/link';
import { useEffect, useMemo, useState, type ComponentType, type CSSProperties, type ReactNode } from 'react';
import { useSearchParams } from 'next/navigation';
import { SimpleTabs } from '@simple/ui/layout';
import { PanelButton, PanelCard, PanelStatusBadge, ContextMessagesLink, getPanelButtonClassName } from '@simple/ui/panel';
import {
    IconCheck,
    IconClock,
    IconCurrencyDollar,
    IconHourglass,
    IconMapPin,
    IconMessage,
    IconMusic,
    IconPencil,
    IconPhone,
    IconUsers,
    IconX,
} from '@tabler/icons-react';
import { type Serenata, type SerenataGroup, serenatasApi } from '@/lib/serenatas-api';
import { buildSerenataGroupSelectOptions } from '@/lib/serenata-group-select';
import { SerenataRejectModal } from './serenata-reject-modal';
import { SolicitudWaitTimer } from '../solicitud-wait-timer';
import { isOwnerSolicitudesInbox, isPendingSerenataAction } from '@/lib/serenata-pending';
import {
    sortSolicitudesInbox,
} from '@/lib/solicitud-wait-time';
import { SerenataClosureActions } from '../serenata-closure-actions';
import { SerenataSetlistPanel } from '../serenata-setlist-panel';
import { panelMiNegocioHref } from '@/lib/panel-routes';
import { formatSerenataCollectionMethod } from '@/lib/owner-collection-method';
import { useSerenataPanelFormat } from '@/hooks/use-serenata-panel-format';
import {
    EmptyBlock,
    FieldSelect,
    FormFeedback,
    formatSerenataListSummary,
    formatServiceSongsIncludedLabel,
    formatSerenataEventPlace,
    googleMapsUrl,
    ownerCanViewClientPhone,
    money,
    serenataStatusLabel,
    serenataStatusTone,
    type FormStatus,
} from '../shared';
import { SerenataForm } from './serenata-form';

type SolicitudFilter = 'inbox' | 'closed';
type SerenataMode = 'detail' | 'edit';

/** Solicitudes del dueño: lo que espera respuesta y lo que ya se cerró. Lo confirmado vive en Agenda. */
export function SerenatasView({ serenatas, groups, selectedSerenataId, refresh, onAgendaDeepLink }: { serenatas: Serenata[]; groups: SerenataGroup[]; selectedSerenataId?: string | null; refresh: () => Promise<void>; onAgendaDeepLink?: (serenataId: string) => void }) {
    const fmt = useSerenataPanelFormat(true);
    const searchParams = useSearchParams();
    const urlFilter = searchParams.get('filter');
    const [filter, setFilter] = useState<SolicitudFilter>('inbox');
    const [selectedId, setSelectedId] = useState<string | null>(null);
    const [mode, setMode] = useState<SerenataMode>('detail');
    const [, setUrgencyTick] = useState(0);
    const inbox = serenatas.filter(isOwnerSolicitudesInbox);
    const closed = serenatas.filter((item) => !isOwnerSolicitudesInbox(item));
    const waiting = serenatas.some(isPendingSerenataAction);
    // Por revisar: lo más urgente primero. Cerradas: lo más reciente primero.
    const shown = filter === 'inbox' ? sortSolicitudesInbox(inbox) : [...closed].sort((a, b) => b.eventDate.localeCompare(a.eventDate));
    const selected = shown.find((item) => item.id === selectedId) ?? shown[0] ?? null;

    // El orden depende de cuánto plazo queda.
    useEffect(() => {
        if (!waiting) return;
        const timer = window.setInterval(() => setUrgencyTick((value) => value + 1), 30_000);
        return () => window.clearInterval(timer);
    }, [waiting]);

    // Enlaces de avisos: abren la solicitud, o la agenda si ya está confirmada.
    useEffect(() => {
        const target = selectedSerenataId ? serenatas.find((item) => item.id === selectedSerenataId) : null;
        if (selectedSerenataId && !target) {
            onAgendaDeepLink?.(selectedSerenataId);
            return;
        }
        setFilter(target ? (isOwnerSolicitudesInbox(target) ? 'inbox' : 'closed') : urlFilter === 'closed' ? 'closed' : 'inbox');
        if (target) setSelectedId(target.id);
        setMode('detail');
    // Solo al llegar por un enlace: al actualizarse la lista no se cambia lo que la persona está mirando.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [selectedSerenataId, urlFilter]);

    return (
        <>
            <SimpleTabs
                label="Qué solicitudes ver"
                items={[{ id: 'inbox', label: 'Por revisar', count: inbox.length }, { id: 'closed', label: 'Cerradas', count: closed.length }]}
                value={filter}
                onChange={(next) => { setFilter(next); setMode('detail'); }}
            />
            <div className={`grid min-w-0 grid-cols-[minmax(0,1fr)] items-start gap-4 ${selected ? 'lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]' : ''}`}>
                <PanelCard className="min-w-0">
                <div className="grid grid-cols-[minmax(0,1fr)] gap-3">
                    {shown.length === 0 ? (
                        <EmptyBlock
                            title={filter === 'inbox' ? 'Estás al día' : 'Nada por aquí'}
                            description={filter === 'inbox' ? 'Cuando alguien te pida una serenata, la verás aquí. Las confirmadas están en Agenda.' : 'Aquí quedan las que rechazaste, cancelaste o vencieron.'}
                        />
                    ) : (
                        <>
                            {shown.map((item) => {
                                const needsGroup = item.status === 'accepted_pending_group' && !item.groupId;
                                const showWaitTimer = isPendingSerenataAction(item);
                                return (
                                <button
                                    key={item.id}
                                    type="button"
                                    onClick={() => {
                                        setSelectedId(item.id);
                                        setMode('detail');
                                        // En el celular el detalle queda bajo la lista.
                                        if (window.matchMedia('(max-width: 1023px)').matches) requestAnimationFrame(() => document.getElementById('detalle-serenata')?.scrollIntoView({ behavior: 'smooth' }));
                                    }}
                                    aria-pressed={selected?.id === item.id}
                                    className="simple-option bg-(--bg-subtle)"
                                >
                                    <span className="grid min-w-0 flex-1 gap-1">
                                        <span className="flex items-baseline justify-between gap-3">
                                            <span className="truncate font-semibold">{item.recipientName}</span>
                                            <span className="shrink-0 font-semibold">{money(item.price)}</span>
                                        </span>
                                        <span className="truncate text-sm text-(--fg-muted)">{formatSerenataListSummary(item)}</span>
                                        <span className="truncate text-sm text-(--fg-muted)">{[fmt.formatShortSerenataDate(item), item.comuna].filter(Boolean).join(', ')}</span>
                                        <span className="mt-2 flex flex-wrap items-center gap-2">
                                            {showWaitTimer
                                                ? <SolicitudWaitTimer item={item} />
                                                : <PanelStatusBadge tone={serenataStatusTone(item.status)} label={needsGroup ? 'Falta el equipo' : serenataStatusLabel(item.status)} size="sm" />}
                                        </span>
                                    </span>
                                </button>
                                );
                            })}
                        </>
                    )}
                </div>
                </PanelCard>

                {mode === 'edit' && selected ? (
                <SerenataForm title="Editar serenata" item={selected} groups={groups} refresh={refresh} onDone={(item) => { setSelectedId(item.id); setMode('detail'); }} onCancel={() => setMode('detail')} />
            ) : selected ? (
                <SerenataDetail item={selected} groups={groups} refresh={refresh} onEdit={() => setMode('edit')} />
            ) : null}
            </div>

        </>
    );
}

function SerenataDetail({ item, groups, refresh, onEdit }: { item: Serenata; groups: SerenataGroup[]; refresh: () => Promise<void>; onEdit: () => void }) {
    const fmt = useSerenataPanelFormat(true);
    const assignedGroup = groups.find((entry) => entry.id === item.groupId);
    const [status, setStatus] = useState<FormStatus>({ loading: false, error: null, ok: null });
    const [pickedGroupId, setPickedGroupId] = useState(item.groupId ?? '');
    const [groupPickError, setGroupPickError] = useState<string | null>(null);
    const [groupSaving, setGroupSaving] = useState(false);
    const [serviceSongsIncluded, setServiceSongsIncluded] = useState<number | null>(item.songsIncludedAtBooking ?? null);
    const [rejectModalOpen, setRejectModalOpen] = useState(false);
    const isPendingApp = isPendingSerenataAction(item);
    const showGroupPicker = isPendingApp || item.status === 'accepted_pending_group';
    const groupOptions = useMemo(() => buildSerenataGroupSelectOptions(item, groups), [item, groups]);

    useEffect(() => {
        setPickedGroupId(item.groupId ?? '');
        setGroupPickError(null);
        setRejectModalOpen(false);
    }, [item.id, item.groupId]);

    useEffect(() => {
        if (item.songsIncludedAtBooking != null) {
            setServiceSongsIncluded(item.songsIncludedAtBooking);
            return;
        }
        if (!item.providerGroupId || !item.selectedServiceId) {
            setServiceSongsIncluded(0);
            return;
        }
        let cancelled = false;
        void serenatasApi.providerGroupServices(item.providerGroupId).then((response) => {
            if (cancelled || !response.ok) return;
            const service = response.items.find((entry) => entry.id === item.selectedServiceId);
            setServiceSongsIncluded(service?.songsIncluded ?? 0);
        });
        return () => {
            cancelled = true;
        };
    }, [item.id, item.providerGroupId, item.selectedServiceId, item.songsIncludedAtBooking]);
    const eventPlace = formatSerenataEventPlace(item);
    const showClientPhone = ownerCanViewClientPhone(item);

    async function persistGroupSelection(nextGroupId: string) {
        if (!nextGroupId) return true;
        setGroupSaving(true);
        setGroupPickError(null);
        const response = await serenatasApi.updateSerenata(item.id, { groupId: nextGroupId });
        setGroupSaving(false);
        if (!response.ok) {
            setGroupPickError(response.error ?? 'No pudimos asignar el grupo.');
            return false;
        }
        await refresh();
        return true;
    }

    async function handleGroupChange(nextGroupId: string) {
        setPickedGroupId(nextGroupId);
        setGroupPickError(null);
        if (item.status === 'accepted_pending_group' && nextGroupId) {
            await persistGroupSelection(nextGroupId);
        }
    }

    async function acceptOffer() {
        setStatus({ loading: true, error: null, ok: null });
        const response = await serenatasApi.acceptSerenataOffer(item.id);
        if (!response.ok) {
            setStatus({ loading: false, error: response.error ?? 'No pudimos responder esta solicitud.', ok: null });
            return;
        }
        let okMessage = 'Solicitud aceptada. Asigna un grupo cuando puedas para confirmarla en agenda.';
        if (pickedGroupId) {
            const assigned = await persistGroupSelection(pickedGroupId);
            okMessage = assigned
                ? 'Listo: solicitud aceptada, grupo asignado y serenata confirmada en tu agenda.'
                : 'Solicitud aceptada, pero no pudimos asignar el grupo elegido. Elige otro grupo e inténtalo de nuevo.';
        }
        setStatus({ loading: false, error: null, ok: okMessage });
        await refresh();
    }

    async function confirmReject(reason: string) {
        setStatus({ loading: true, error: null, ok: null });
        const response = await serenatasApi.rejectSerenataOffer(item.id, { reason });
        if (!response.ok) {
            setStatus({ loading: false, error: response.error ?? 'No pudimos rechazar esta solicitud.', ok: null });
            return;
        }
        setRejectModalOpen(false);
        setStatus({ loading: false, error: null, ok: 'Solicitud rechazada. El cliente recibirá el motivo indicado.' });
        await refresh();
    }

    const serviceLabel = item.eventType ?? item.packageCode ?? 'Serenata';
    const collectionLabel = formatSerenataCollectionMethod(item);

    return (
        <PanelCard id="detalle-serenata" size="lg" className="min-w-0 scroll-mt-20">
            <div className="flex flex-col gap-5 border-b border-border pb-6 sm:flex-row sm:items-start sm:justify-between">
                <div className="min-w-0">
                    <p className="mb-3"><PanelStatusBadge tone={serenataStatusTone(item.status)} label={serenataStatusLabel(item.status)} /></p>
                    <h2 className="break-words text-2xl font-bold text-fg lg:text-3xl">{item.recipientName}</h2>
                    <p className="mt-2 text-sm text-fg-muted">{serviceLabel}, {item.source === 'own_lead' ? 'la agregaste tú' : 'llegó por Simple'}</p>
                </div>
                <div className="shrink-0 text-left sm:text-right">
                    <p className="text-3xl font-bold text-(--accent-ink) lg:text-4xl">{money(item.price)}</p>
                    <p className="mt-1 text-sm text-fg-muted">por serenata</p>
                </div>
            </div>

            {isPendingApp ? (
                <div className="mt-6 flex flex-wrap items-center justify-between gap-3 rounded-card bg-(--bg-subtle) p-4">
                    <p className="text-sm font-semibold">El cliente ya pagó</p>
                    <SolicitudWaitTimer item={item} />
                </div>
            ) : null}

            <div className={`flex flex-col gap-8 ${isPendingApp ? 'mt-8' : 'mt-6'}`}>
                <div className="grid grid-cols-1 gap-x-8 gap-y-8 md:grid-cols-2">
                    <SerenataDetailMetric
                        icon={IconClock}
                        label="Fecha y hora"
                        title={`${fmt.formatDate(item.eventDate)} a las ${item.eventTime}`}
                    />
                    <SerenataDetailMetric
                        icon={IconMapPin}
                        label="Lugar del evento"
                        title={eventPlace.street}
                        description={eventPlace.zone}
                        action={
                            <a
                                href={googleMapsUrl(item)}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 text-xs font-semibold text-(--accent-ink) hover:underline"
                            >
                                <IconMapPin size={14} />
                                Ver en mapa
                            </a>
                        }
                    />
                    <SerenataDetailMetric icon={IconHourglass} label="Duración" title={`${item.duration} minutos`} />
                    {collectionLabel ? (
                        <SerenataDetailMetric icon={IconCurrencyDollar} label="Forma de pago" title={collectionLabel} />
                    ) : null}
                    <SerenataDetailMetric
                        icon={IconMusic}
                        label="Canciones del servicio"
                        title={
                            serviceSongsIncluded == null
                                ? 'Cargando…'
                                : formatServiceSongsIncludedLabel(serviceSongsIncluded)
                        }
                    />
                </div>

                {showClientPhone ? (
                    <SerenataDetailMetric icon={IconPhone} label="Contacto solicitante" title={item.clientPhone ?? 'Sin teléfono'} />
                ) : null}

                {showGroupPicker ? (
                    <SerenataDetailGroupPicker
                        value={pickedGroupId}
                        options={groupOptions}
                        disabled={status.loading || groupSaving}
                        error={groupPickError}
                        onChange={(next) => void handleGroupChange(next)}
                    />
                ) : (
                    <SerenataDetailMetric
                        icon={IconUsers}
                        label="Grupo"
                        title={assignedGroup?.name ?? 'Sin grupo asignado'}
                    />
                )}

                {item.message ? (
                    <div className="rounded-card border border-border bg-bg-subtle p-5">
                        <SerenataDetailMetric icon={IconMessage} label="Mensaje" title={item.message} />
                    </div>
                ) : null}

                {item.clientId ? (
                    <ContextMessagesLink
                        vertical="serenatas"
                        contextType="serenata"
                        contextId={item.id}
                        className="w-full sm:w-auto"
                    />
                ) : null}

                {item.providerGroupId ? (
                    <SerenataSetlistPanel serenata={item} mode="owner" refresh={refresh} embedded />
                ) : null}
            </div>

            <SerenataRejectModal
                open={rejectModalOpen}
                recipientName={item.recipientName}
                loading={status.loading}
                onClose={() => {
                    if (status.loading) return;
                    setRejectModalOpen(false);
                }}
                onConfirm={(reason) => void confirmReject(reason)}
            />

            <FormFeedback status={status} />
            <div className="mt-8 flex flex-col gap-3 border-t border-(--border) pt-6 sm:flex-row">
                {isPendingApp ? (
                    <>
                        <PanelButton variant="primary" className="sm:flex-1" disabled={status.loading} onClick={() => void acceptOffer()}>
                            <IconCheck size={15} />
                            {pickedGroupId ? 'Aceptar y confirmar' : 'Aceptar solicitud'}
                        </PanelButton>
                        <PanelButton
                            className="sm:flex-1"
                            variant="secondary"
                            disabled={status.loading}
                            onClick={() => setRejectModalOpen(true)}
                        >
                            <IconX size={15} />
                            Rechazar
                        </PanelButton>
                    </>
                ) : item.status === 'accepted_pending_group' ? (
                    <PanelButton className="sm:flex-1" variant="secondary" onClick={onEdit}>
                        <IconPencil size={15} />
                        Editar
                    </PanelButton>
                ) : (
                    <>
                        <PanelButton className="sm:flex-1" onClick={onEdit}>
                            <IconPencil size={15} />
                            Editar
                        </PanelButton>
                        <div className="flex w-full flex-col gap-2 sm:flex-1">
                            <SerenataClosureActions item={item} refresh={refresh} size="default" />
                        </div>
                    </>
                )}
            </div>
        </PanelCard>
    );
}

function SerenataDetailMetric({
    icon: Icon,
    label,
    title,
    description,
    action,
}: {
    icon: ComponentType<{ size?: number; stroke?: number; style?: CSSProperties; className?: string }>;
    label: string;
    title: string;
    description?: string;
    action?: ReactNode;
}) {
    return (
        <div className="flex items-start gap-4">
            <Icon size={20} stroke={1.75} className="mt-0.5 shrink-0 text-fg-muted" />
            <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-xs font-medium text-fg-muted">{label}</p>
                    {action}
                </div>
                <p className="mt-2 text-sm font-semibold leading-snug text-fg">{title}</p>
                {description ? <p className="mt-1.5 text-sm leading-relaxed text-fg-secondary">{description}</p> : null}
            </div>
        </div>
    );
}

function SerenataDetailGroupPicker({
    value,
    options,
    disabled,
    error,
    onChange,
}: {
    value: string;
    options: { value: string; label: string }[];
    disabled?: boolean;
    error: string | null;
    onChange: (next: string) => void;
}) {
    const groupsHref = panelMiNegocioHref('grupos');
    return (
        <div className="flex items-start gap-4">
            <IconUsers size={20} stroke={1.75} className="mt-0.5 shrink-0 text-fg-muted" />
            <div className="min-w-0 flex-1">
                <p className="text-xs font-medium text-fg-muted">Grupo</p>
                <div className="mt-3 flex flex-col gap-3 sm:flex-row sm:items-center">
                    <FieldSelect
                        value={value}
                        options={options}
                        disabled={disabled}
                        placeholder="Sin grupo (asignar después)"
                        onChange={(event) => onChange(event.target.value)}
                        className="min-w-0 flex-1"
                    />
                    <Link
                        href={groupsHref}
                        prefetch={false}
                        className={getPanelButtonClassName({ variant: 'secondary', size: 'sm', className: 'shrink-0 justify-center sm:w-auto w-full' })}
                    >
                        Ir a Grupos
                    </Link>
                </div>
                {error ? <p className="mt-1.5 text-xs text-(--color-danger-text,#b91c1c)">{error}</p> : null}
            </div>
        </div>
    );
}

