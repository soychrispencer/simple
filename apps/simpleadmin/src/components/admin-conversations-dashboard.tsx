'use client';

import { Fragment, useState } from 'react';
import Link from 'next/link';
import { IconCheck, IconChevronDown, IconChevronUp, IconPlus, IconSend } from '@tabler/icons-react';
import { ModernSelect } from '@simple/ui';
import {
    PanelButton,
    PanelEmptyState,
    PanelList,
    PanelListHeader,
    PanelListRow,
    PanelNotice,
    PanelPageHeader,
    PanelStatCard,
    PanelStatusBadge,
    SkeletonList,
} from '@simple/ui/panel';
import { CaptureConversationDialog } from './conversations/capture-conversation-dialog';
import { RecordOutboundMessageDialog } from './conversations/record-outbound-message-dialog';
import { useAdminConversations, type ConversationStatusFilter } from './conversations/use-admin-conversations';

const STATUS_OPTIONS: Array<{ value: ConversationStatusFilter; label: string }> = [
    { value: 'pending', label: 'Pendientes' },
    { value: 'done', label: 'Respondidas' },
    { value: 'all', label: 'Todas' },
];

const VERTICAL_FILTER_OPTIONS = [
    { value: 'all', label: 'Todos los servicios' },
    { value: 'agenda', label: 'SimpleAgenda' },
    { value: 'propiedades', label: 'SimplePropiedades' },
    { value: 'autos', label: 'SimpleAutos' },
    { value: 'serenatas', label: 'SimpleSerenatas' },
    { value: 'platform', label: 'Simple' },
    { value: 'general', label: 'Otro / general' },
    { value: 'unclassified', label: 'Sin clasificar' },
];

const VERTICAL_LABELS: Record<string, string> = {
    agenda: 'SimpleAgenda', propiedades: 'SimplePropiedades', autos: 'SimpleAutos',
    serenatas: 'SimpleSerenatas', platform: 'Simple', general: 'Otro / general',
};

const PURPOSE_LABELS: Record<string, string> = {
    alliance: 'Alianza o inmobiliaria', app_invitation: 'Invitación a probar una aplicación',
    client_prospecting: 'Posible cliente', follow_up: 'Seguimiento', support: 'Soporte', other: 'Otro motivo comercial',
};

const CHANNEL_LABELS: Record<string, string> = {
    whatsapp_personal: 'WhatsApp personal', whatsapp_business: 'WhatsApp Business de Simple', email: 'Correo electrónico',
    whatsapp: 'WhatsApp', web_form: 'Formulario web',
};

function formatHours(hours: number): string {
    if (hours < 1) return `${Math.max(1, Math.round(hours * 60))} min`;
    if (hours < 48) return `${Math.round(hours)} h`;
    return `${Math.round(hours / 24)} d`;
}

function formatActivityDate(value: string): string {
    return new Intl.DateTimeFormat('es-CL', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value));
}

export function AdminConversationsDashboard() {
    const [status, setStatus] = useState<ConversationStatusFilter>('pending');
    const [vertical, setVertical] = useState('all');
    const [showCapture, setShowCapture] = useState(false);
    const [showOutbound, setShowOutbound] = useState(false);
    const [expandedThreadId, setExpandedThreadId] = useState<string | null>(null);
    const { items, summary, loading, error, busyThreadId, load, markDone, capture, recordOutbound } = useAdminConversations(status, vertical);

    return (
        <div className="simple-enter space-y-5">
            <PanelPageHeader
                title={summary.pendingCount ? `${summary.pendingCount} sin responder` : 'Mensajes'}
                onRefresh={() => void load()}
                refreshing={loading}
                description="A quién contactaste y quién espera respuesta."
                actions={(
                    <>
                        <button type="button" className="simple-chip" onClick={() => setShowCapture(true)}><IconPlus size={18} aria-hidden /> Registrar respuesta</button>
                        <button type="button" className="simple-chip" onClick={() => setShowOutbound(true)}><IconSend size={18} aria-hidden /> Registrar envío</button>
                    </>
                )}
            />

            {summary.pendingCount || summary.overdueCount || summary.doneCount ? (
            <div className="grid grid-cols-2 gap-3 max-sm:[&>:last-child]:col-span-2 sm:grid-cols-3">
                <PanelStatCard label="Sin responder" value={String(summary.pendingCount)} meta="Pendientes" />
                <PanelStatCard label="Más de 24 horas" value={String(summary.overdueCount)} meta="Prioridad" />
                <PanelStatCard label="Respondidas" value={String(summary.doneCount)} meta="Historial" />
            </div>
            ) : null}

            <div className="grid w-full max-w-xl grid-cols-2 gap-3">
                <div className="min-w-0"><ModernSelect value={vertical} onChange={setVertical} options={VERTICAL_FILTER_OPTIONS} ariaLabel="Filtrar por servicio" /></div>
                <div className="min-w-0"><ModernSelect value={status} onChange={(value) => setStatus(value as ConversationStatusFilter)} options={STATUS_OPTIONS} ariaLabel="Filtrar conversaciones" /></div>
            </div>

            {error ? <PanelNotice tone="error">{error}</PanelNotice> : null}

            <PanelList>
                <PanelListHeader className="gap-3 grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)_80px_minmax(0,1fr)]">
                    <span>Contacto / servicio</span><span>Último mensaje</span><span>Espera</span><span className="text-right">Historial / estado</span>
                </PanelListHeader>
                {loading ? (
                    <PanelListRow className="p-0"><SkeletonList count={4} /></PanelListRow>
                ) : items.length === 0 ? (
                    <PanelListRow className="p-5"><PanelEmptyState title="Sin mensajes" description="No hay contactos para este filtro." /></PanelListRow>
                ) : items.map((item) => (
                    <Fragment key={item.threadId}>
                        <PanelListRow className="grid grid-cols-1 gap-3 p-4 md:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)_80px_minmax(0,1fr)] md:items-center">
                            <div className="min-w-0">
                                <p className="break-words font-semibold">{item.name || item.email || item.phone || item.threadId}{item.company ? `, ${item.company}` : ''}</p>
                                <p className="mt-0.5 break-words text-sm text-(--fg-muted)">{item.email ? <a className="break-all underline underline-offset-2" href={`mailto:${encodeURIComponent(item.email)}`}>{item.email}</a> : item.phone || 'Sin teléfono'}</p>
                                {(item.email || item.phone) ? (
                                    <Link
                                        href={`/cuentas?q=${encodeURIComponent(item.email || item.phone || '')}`}
                                        className="simple-link mt-1 inline-block"
                                    >
                                        Ver su cuenta
                                    </Link>
                                ) : null}
                                <p className="mt-1 text-sm font-medium text-(--accent-ink)">{VERTICAL_LABELS[item.sourceVertical || ''] || 'Sin clasificar'}{item.purpose ? `, ${PURPOSE_LABELS[item.purpose] || item.purpose}` : ''}</p>
                                <p className="mt-0.5 text-sm text-(--fg-muted)">{CHANNEL_LABELS[item.channel] || item.channel}</p>
                                {item.campaignName ? <p className="mt-0.5 break-words text-sm text-(--fg-muted)">{item.campaignName}</p> : null}
                            </div>
                            <p className="line-clamp-3 whitespace-pre-wrap break-words text-(--fg-muted)">{item.lastMessage || 'Sin mensaje registrado'}</p>
                            <p className="text-sm text-(--fg-muted)">{item.status === 'pending' ? formatHours(item.hoursPending) : 'Hecho'}</p>
                            <div className="flex flex-wrap justify-start gap-2 md:justify-end">
                                <PanelButton variant="secondary" onClick={() => setExpandedThreadId(expandedThreadId === item.threadId ? null : item.threadId)}>
                                    {expandedThreadId === item.threadId ? <IconChevronUp size={14} /> : <IconChevronDown size={14} />} Historial ({item.eventCount})
                                </PanelButton>
                                {item.status === 'pending' ? (
                                    <PanelButton variant="secondary" disabled={busyThreadId === item.threadId} onClick={() => void markDone(item.threadId)}><IconCheck size={14} /> Respondido</PanelButton>
                                ) : <PanelStatusBadge label="Cerrada" tone="success" />}
                            </div>
                        </PanelListRow>
                        {expandedThreadId === item.threadId ? (
                            <PanelListRow className="p-4 md:px-8">
                                <ol className="space-y-3">
                                    {item.activities.map((activity) => (
                                        <li key={activity.id} className="rounded-(--radius-small) bg-(--bg-subtle) p-4">
                                            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-(--fg-muted)">
                                                <span className={`font-semibold uppercase tracking-wide ${activity.direction === 'outbound' ? 'text-(--accent-ink)' : activity.direction === 'inbound' ? 'text-success' : ''}`}>
                                                    {activity.direction === 'outbound' ? 'Enviado' : activity.direction === 'inbound' ? 'Recibido' : 'Gestión'}
                                                </span>
                                                <span>{activity.channel ? CHANNEL_LABELS[activity.channel] || activity.channel : ''}</span>
                                                <time dateTime={activity.occurredAt}>{formatActivityDate(activity.occurredAt)}</time>
                                                {(activity.sourceVertical || activity.purpose) ? <span>{VERTICAL_LABELS[activity.sourceVertical || ''] || ''}{activity.purpose ? `, ${PURPOSE_LABELS[activity.purpose] || activity.purpose}` : ''}</span> : null}
                                                {activity.campaignName ? <span>{activity.campaignName}</span> : null}
                                            </div>
                                            <p className="mt-2 whitespace-pre-wrap break-words text-sm text-(--fg)">{activity.message || 'Sin texto registrado.'}</p>
                                        </li>
                                    ))}
                                </ol>
                                {item.eventCount > item.activities.length ? <p className="mt-2 text-sm text-(--fg-muted)">Se muestran las 20 interacciones más recientes.</p> : null}
                            </PanelListRow>
                        ) : null}
                    </Fragment>
                ))}
            </PanelList>

            {showCapture ? <CaptureConversationDialog onClose={() => setShowCapture(false)} onCapture={capture} /> : null}
            {showOutbound ? <RecordOutboundMessageDialog onClose={() => setShowOutbound(false)} onSave={recordOutbound} /> : null}
        </div>
    );
}
