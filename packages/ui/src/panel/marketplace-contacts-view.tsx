'use client';

import Link from 'next/link';
import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import {
    IconCheck,
    IconLoader2,
    IconPlus,
} from '@tabler/icons-react';
import {
    createMarketplaceContactTask,
    fetchMarketplaceContactDetail,
    fetchMarketplaceContactAssignment,
    fetchMarketplaceContactTasks,
    fetchMarketplaceContacts,
    updateMarketplaceContactAssignment,
    updateMarketplaceContactTask,
    type MarketplaceContact,
    type MarketplaceContactAssignmentContext,
    type MarketplaceContactDetail,
    type MarketplaceContactStage,
    type MarketplaceContactTask,
    type MessageVertical,
} from '@simple/utils';
import { SimpleTabs } from '../layout/simple-tabs.js';
import { PanelButton } from './panel-button.js';
import { PanelCard } from './panel-card.js';
import { PanelSearchField } from './panel-navigation.js';
import { countTitle, PanelPeopleList, PanelPersonHeader, PanelTimeline } from './panel-people.js';
import { PanelEmptyState } from './panel-display.js';
import { PanelSectionPage } from './panel-section-page.js';
import { RelationshipNotesPanel } from './relationship-notes-panel.js';

const TIMELINE_LABELS: Record<string, string> = {
    'lead.opened': 'Lead abierto',
    'conversation.started': 'Conversación iniciada',
    'conversation.message_sent': 'Mensaje enviado',
    'engagement.saved': 'Aviso guardado',
    'engagement.followed': 'Siguieron tu perfil',
    'note.written': 'Nota interna',
    'relationship.stage_changed': 'Etapa actualizada',
    'visit.scheduled': 'Visita agendada',
    'task.created': 'Seguimiento creado',
    'task.completed': 'Seguimiento completado',
};

const STAGE_LABELS: Record<MarketplaceContactStage, string> = {
    new: 'Nuevo',
    contacted: 'Contactado',
    visit_scheduled: 'Visita agendada',
    negotiation: 'En negociación',
    won: 'Cerrado',
    lost: 'No concretado',
};

type MarketplaceContactsVertical = Extract<MessageVertical, 'autos' | 'propiedades'>;

const EMPTY_TEXT = 'Cuando alguien guarde un aviso, te siga o te escriba, aparecerá aquí.';

function sourceLabel(sources: MarketplaceContact['sources'] | undefined) {
    if (!sources?.length) return null;
    const labels: string[] = [];
    if (sources.includes('message')) labels.push('Te escribió');
    if (sources.includes('saved')) labels.push('Guardó un aviso');
    if (sources.includes('follow')) labels.push('Te sigue');
    return labels.join(', ');
}

function timelineLabel(type: string) {
    return TIMELINE_LABELS[type] ?? type;
}

function formatWhen(ts: number | null | string | undefined) {
    if (ts == null || ts === '') return '—';
    const date = typeof ts === 'number' ? new Date(ts) : new Date(ts);
    if (Number.isNaN(date.getTime())) return '—';
    return new Intl.DateTimeFormat('es-CL', {
        dateStyle: 'medium',
        timeStyle: 'short',
    }).format(date);
}

function ContactDetail({
    vertical,
    buyerUserId,
    onBack,
}: {
    vertical: MarketplaceContactsVertical;
    buyerUserId: string;
    onBack: () => void;
}) {
    const [detail, setDetail] = useState<MarketplaceContactDetail | null>(null);
    const [assignment, setAssignment] = useState<MarketplaceContactAssignmentContext | null>(null);
    const [tasks, setTasks] = useState<MarketplaceContactTask[]>([]);
    const [loading, setLoading] = useState(true);
    const [assignmentSaving, setAssignmentSaving] = useState(false);
    const [assignmentError, setAssignmentError] = useState<string | null>(null);
    const [taskSaving, setTaskSaving] = useState(false);
    const [taskError, setTaskError] = useState<string | null>(null);
    const [taskFormOpen, setTaskFormOpen] = useState(false);
    const [taskTitle, setTaskTitle] = useState('');
    const [taskDueAt, setTaskDueAt] = useState('');
    const [taskAssigneeId, setTaskAssigneeId] = useState('');
    const [tab, setTab] = useState<'leads' | 'historial' | 'notas' | 'seguimiento'>('leads');
    const configuredAgendaBase = process.env.NEXT_PUBLIC_SIMPLEAGENDA_URL?.trim();
    const [agendaBaseUrl, setAgendaBaseUrl] = useState(configuredAgendaBase || 'https://simpleagenda.app');

    useEffect(() => {
        let cancelled = false;
        void (async () => {
            setLoading(true);
            const [next, nextAssignment, nextTaskContext] = await Promise.all([
                fetchMarketplaceContactDetail(vertical, buyerUserId),
                fetchMarketplaceContactAssignment(vertical, buyerUserId),
                fetchMarketplaceContactTasks(vertical, buyerUserId),
            ]);
            if (!cancelled) {
                setDetail(next);
                setAssignment(nextAssignment);
                setTasks(nextTaskContext?.tasks ?? []);
                setTaskAssigneeId(nextAssignment?.assignedUserId ?? nextTaskContext?.viewerUserId ?? '');
                setTab('leads');
                setLoading(false);
            }
        })();
        return () => {
            cancelled = true;
        };
    }, [buyerUserId, vertical]);

    useEffect(() => {
        if (configuredAgendaBase || typeof window === 'undefined') return;
        if (['localhost', '127.0.0.1'].includes(window.location.hostname)) {
            setAgendaBaseUrl(`${window.location.protocol}//${window.location.hostname}:3004`);
        }
    }, [configuredAgendaBase]);

    if (loading) {
        return (
            <div className="flex items-center justify-center gap-2 py-16 text-sm text-fg-muted">
                <IconLoader2 size={18} className="animate-spin" />
                Cargando contacto…
            </div>
        );
    }

    if (!detail) {
        return (
            <div className="space-y-4">
                <PanelPersonHeader back="Clientes" onBack={onBack} name="No encontramos a esta persona" />
            </div>
        );
    }

    const { contact, leads, events } = detail;
    const assignedMember = assignment?.members.find((member) => member.userId === assignment.assignedUserId);
    const pendingTaskCount = tasks.filter((task) => task.status === 'open').length;

    function buildAgendaVisitHref(): string {
        const base = agendaBaseUrl.replace(/\/$/, '');
        const params = new URLSearchParams({
            nueva: '1',
            contactoId: buyerUserId,
            contactoNombre: contact.displayName,
        });
        const propertyId = leads.find((lead) => lead.listingId)?.listingId;
        if (propertyId) params.set('propiedadId', propertyId);
        return `${base}/panel/visitas-equipo?${params.toString()}`;
    }

    async function saveAssignment(input: { assignedUserId?: string | null; stage?: MarketplaceContactStage }) {
        if (!assignment || assignmentSaving) return;
        if (input.assignedUserId !== undefined && !assignment.canManage) return;
        if (input.stage !== undefined && !assignment.canUpdateStage) return;
        setAssignmentSaving(true);
        setAssignmentError(null);
        const result = await updateMarketplaceContactAssignment({ vertical, personId: buyerUserId, ...input });
        if (!result.ok) {
            setAssignmentError(result.error ?? 'No pudimos actualizar la asignación.');
        } else {
            setAssignment((current) => current ? { ...current, ...input } : current);
        }
        setAssignmentSaving(false);
    }

    async function createTask(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        const title = taskTitle.trim();
        if (!title || taskSaving) return;
        const parsedDueAt = taskDueAt ? new Date(taskDueAt) : null;
        if (parsedDueAt && Number.isNaN(parsedDueAt.getTime())) {
            setTaskError('Elige una fecha válida.');
            return;
        }
        setTaskSaving(true);
        setTaskError(null);
        const result = await createMarketplaceContactTask({
            vertical,
            personId: buyerUserId,
            title,
            dueAt: parsedDueAt?.toISOString() ?? null,
            assignedUserId: assignment?.teamEnabled && assignment.canManage ? taskAssigneeId || null : undefined,
        });
        if (!result.ok || !result.task) {
            setTaskError(result.error ?? 'No pudimos guardar el seguimiento.');
        } else {
            setTasks((current) => [...current, result.task!].sort((a, b) => {
                if (!a.dueAt) return 1;
                if (!b.dueAt) return -1;
                return Date.parse(a.dueAt) - Date.parse(b.dueAt);
            }));
            setTaskTitle('');
            setTaskDueAt('');
            setTaskFormOpen(false);
        }
        setTaskSaving(false);
    }

    async function toggleTask(task: MarketplaceContactTask) {
        if (!task.canUpdate || taskSaving) return;
        const nextStatus = task.status === 'done' ? 'open' : 'done';
        setTaskSaving(true);
        setTaskError(null);
        const result = await updateMarketplaceContactTask(task.id, { status: nextStatus });
        if (!result.ok) {
            setTaskError(result.error ?? 'No pudimos actualizar el seguimiento.');
        } else {
            setTasks((current) => current.map((item) => item.id === task.id
                ? { ...item, status: nextStatus, completedAt: nextStatus === 'done' ? new Date().toISOString() : null }
                : item));
        }
        setTaskSaving(false);
    }

    return (
        <div className="space-y-5">
            <PanelPersonHeader
                back="Clientes"
                onBack={onBack}
                name={contact.displayName}
                detail={[contact.email, sourceLabel(contact.sources), `${contact.threadCount} ${contact.threadCount === 1 ? 'conversación' : 'conversaciones'}`, contact.unreadCount > 0 ? `${contact.unreadCount} sin leer` : null].filter(Boolean).join(', ')}
            />

            {assignment?.workspaceEnabled ? (
                <div className="simple-card space-y-4 p-5">
                    <div>
                        <h2 className="text-xl font-semibold tracking-tight">En qué va</h2>
                    </div>
                    <div className={`grid grid-cols-1 gap-3 ${assignment.teamEnabled ? 'sm:grid-cols-2' : ''}`}>
                        {assignment.teamEnabled ? (
                            <label className="space-y-1.5">
                                <span className="text-xs font-medium text-fg-muted">Responsable</span>
                                {assignment.canManage ? (
                                    <select
                                        aria-label="Responsable del contacto"
                                        className="form-select"
                                        value={assignment.assignedUserId ?? ''}
                                        disabled={assignmentSaving}
                                        onChange={(event) => void saveAssignment({ assignedUserId: event.target.value || null })}
                                    >
                                        <option value="">Sin asignar</option>
                                        {assignment.members.map((member) => (
                                            <option key={member.userId} value={member.userId}>
                                                {member.name} · {member.role === 'owner' ? 'Dueño' : member.role === 'admin' ? 'Administrador' : 'Agente'}
                                            </option>
                                        ))}
                                    </select>
                                ) : (
                                    <p className="flex h-10 items-center text-sm font-medium text-(--fg)">
                                        {assignedMember?.name ?? 'Sin asignar'}
                                    </p>
                                )}
                            </label>
                        ) : null}
                        <label className="space-y-1.5">
                            <span className="text-xs font-medium text-fg-muted">Etapa</span>
                            {assignment.canUpdateStage ? (
                                <select
                                    aria-label="Etapa del contacto"
                                    className="form-select"
                                    value={assignment.stage}
                                    disabled={assignmentSaving}
                                    onChange={(event) => void saveAssignment({ stage: event.target.value as MarketplaceContactStage })}
                                >
                                    {Object.entries(STAGE_LABELS).map(([value, label]) => (
                                        <option key={value} value={value}>{label}</option>
                                    ))}
                                </select>
                            ) : (
                                <p className="flex h-10 items-center text-sm font-medium text-(--fg)">
                                    {STAGE_LABELS[assignment.stage]}
                                </p>
                            )}
                        </label>
                    </div>
                    {assignmentError ? <p role="alert" className="w-full text-sm text-error">{assignmentError}</p> : null}
                    {assignment.teamEnabled ? (
                        <a href={buildAgendaVisitHref()} target="_blank" rel="noreferrer" className="w-full text-sm font-medium text-accent-ink hover:underline">
                            Agendar una visita en SimpleAgenda
                        </a>
                    ) : null}
                </div>
            ) : null}

            <SimpleTabs
                label={`Ficha de ${contact.displayName}`}
                value={tab}
                onChange={setTab}
                items={[
                    { id: 'leads', label: 'Conversaciones', count: leads.length || null },
                    ...(assignment?.workspaceEnabled ? [{ id: 'seguimiento' as const, label: 'Seguimiento', count: pendingTaskCount || null }] : []),
                    { id: 'historial', label: 'Historial' },
                    { id: 'notas', label: 'Notas' },
                ]}
            />

            {tab === 'notas' ? (
                <RelationshipNotesPanel vertical={vertical} personId={buyerUserId} />
            ) : tab === 'seguimiento' && assignment?.workspaceEnabled ? (
                <div className="space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                        <div>
                            <h2 className="text-xl font-semibold tracking-tight">Próximos pasos</h2>
                        </div>
                        <button
                            type="button"
                            onClick={() => {
                                setTaskError(null);
                                setTaskFormOpen((open) => !open);
                            }}
                            className="simple-chip"
                        >
                            <IconPlus size={18} aria-hidden />
                            {taskFormOpen ? 'Cerrar' : 'Agregar seguimiento'}
                        </button>
                    </div>

                    {taskFormOpen ? (
                        <form onSubmit={(event) => void createTask(event)} className="simple-card space-y-4 p-5">
                            <label className="block space-y-1.5">
                                <span className="text-xs font-medium text-fg-muted">¿Qué hay que hacer?</span>
                                <input
                                    autoFocus
                                    value={taskTitle}
                                    onChange={(event) => setTaskTitle(event.target.value)}
                                    maxLength={180}
                                    required
                                    placeholder="Ej.: Llamar para confirmar la visita"
                                    className="form-input"
                                />
                            </label>
                            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                                <label className="block space-y-1.5">
                                    <span className="text-xs font-medium text-fg-muted">Fecha y hora (opcional)</span>
                                    <input
                                        type="datetime-local"
                                        value={taskDueAt}
                                        onChange={(event) => setTaskDueAt(event.target.value)}
                                        className="form-input"
                                    />
                                </label>
                                {assignment.teamEnabled && assignment.canManage ? (
                                    <label className="block space-y-1.5">
                                        <span className="text-xs font-medium text-fg-muted">Responsable</span>
                                        <select
                                            value={taskAssigneeId}
                                            onChange={(event) => setTaskAssigneeId(event.target.value)}
                                            className="form-select"
                                        >
                                            <option value="">Sin asignar</option>
                                            {assignment.members.map((member) => (
                                                <option key={member.userId} value={member.userId}>{member.name}</option>
                                            ))}
                                        </select>
                                    </label>
                                ) : null}
                            </div>
                            {taskError ? <p role="alert" className="text-sm text-error">{taskError}</p> : null}
                            <div className="flex justify-end gap-2">
                                <PanelButton type="button" variant="secondary" onClick={() => setTaskFormOpen(false)}>Cancelar</PanelButton>
                                <PanelButton type="submit" variant="primary" disabled={!taskTitle.trim()} loading={taskSaving}>Guardar</PanelButton>
                            </div>
                        </form>
                    ) : null}

                    {taskError && !taskFormOpen ? <p role="alert" className="text-sm text-error">{taskError}</p> : null}

                    {tasks.length === 0 ? (
                        <PanelCard className="p-6 text-sm text-fg-muted">
                            Anota qué falta hacer y cuándo retomarlo.
                        </PanelCard>
                    ) : (
                        <ul className="simple-card px-5 py-2">
                            {tasks.map((task) => (
                                <li key={task.id} className="simple-row">
                                    {task.canUpdate ? (
                                        <button
                                            type="button"
                                            onClick={() => void toggleTask(task)}
                                            disabled={taskSaving}
                                            aria-label={task.status === 'done' ? 'Reabrir seguimiento' : 'Marcar seguimiento como listo'}
                                            className={`mt-0.5 inline-flex size-5 shrink-0 items-center justify-center rounded-button border ${task.status === 'done' ? 'border-accent bg-accent text-accent-contrast' : 'border-(--border) text-transparent hover:border-accent'}`}
                                        >
                                            <IconCheck size={13} stroke={2} />
                                        </button>
                                    ) : (
                                        <span className={`mt-1.5 size-2 shrink-0 rounded-full ${task.status === 'done' ? 'bg-accent' : 'bg-(--border)'}`} />
                                    )}
                                    <div className="min-w-0 flex-1">
                                        <p className={`text-sm font-medium ${task.status === 'done' ? 'text-fg-muted line-through' : 'text-(--fg)'}`}>
                                            {task.title}
                                        </p>
                                        <p className="mt-1 text-xs text-fg-muted">
                                            {task.status === 'done' ? 'Listo' : task.status === 'cancelled' ? 'Cancelado' : task.dueAt ? formatWhen(task.dueAt) : 'Sin fecha'}
                                            {task.assignedName ? ` · ${task.assignedName}` : ''}
                                        </p>
                                    </div>
                                </li>
                            ))}
                        </ul>
                    )}
                </div>
            ) : tab === 'leads' ? (
                leads.length === 0 ? (
                    <PanelEmptyState
                        title="Sin conversaciones"
                        description="Puede haber guardado avisos o seguido tu perfil. Revisa el historial."
                    />
                ) : (
                    <ul className="simple-card px-5 py-2">
                        {leads.map((lead) => (
                            <li key={lead.threadId} className="simple-row">
                                <div className="min-w-0 flex-1">
                                    <p className="simple-row__title">{lead.listingTitle ?? 'Publicación'}</p>
                                    <p className="simple-row__detail">
                                        {[lead.unreadCount > 0 ? `${lead.unreadCount} sin leer` : null, lead.lastMessagePreview || 'Sin mensajes', lead.lastMessageAt ? formatWhen(lead.lastMessageAt) : null].filter(Boolean).join(', ')}
                                    </p>
                                </div>
                                <Link href={`/panel/mensajes?thread=${encodeURIComponent(lead.threadId)}`} className="simple-chip simple-chip--soft shrink-0">Abrir chat</Link>
                            </li>
                        ))}
                    </ul>
                )
            ) : events.length === 0 ? (
                <PanelCard className="p-6 text-sm text-fg-muted">
                    Aquí queda cada mensaje, aviso guardado y visita.
                </PanelCard>
            ) : (
                <PanelTimeline
                    items={events.map((event) => {
                        const listingTitle =
                            typeof event.payload?.listingTitle === 'string'
                                ? event.payload.listingTitle
                                : null;
                        const eventTitle =
                            typeof event.payload?.title === 'string'
                                ? event.payload.title
                                : null;
                        const startsAt =
                            typeof event.payload?.startsAt === 'string'
                                ? event.payload.startsAt
                                : null;
                        const dueAt =
                            typeof event.payload?.dueAt === 'string'
                                ? event.payload.dueAt
                                : null;
                        const stageFrom =
                            typeof event.payload?.from === 'string'
                                ? event.payload.from as MarketplaceContactStage
                                : null;
                        const stageTo =
                            typeof event.payload?.to === 'string'
                                ? event.payload.to as MarketplaceContactStage
                                : null;
                        return {
                            key: event.id,
                            title: timelineLabel(event.type),
                            when: formatWhen(event.occurredAt),
                            dateTime: event.occurredAt,
                            detail: [
                                eventTitle ?? listingTitle,
                                startsAt ? formatWhen(startsAt) : null,
                                dueAt ? `Para el ${formatWhen(dueAt)}` : null,
                                stageFrom && stageTo ? `De ${STAGE_LABELS[stageFrom] ?? stageFrom} a ${STAGE_LABELS[stageTo] ?? stageTo}` : null,
                            ].filter(Boolean).join(', ') || undefined,
                        };
                    })}
                />
            )}
        </div>
    );
}

export type MarketplaceContactsViewProps = {
    vertical: MarketplaceContactsVertical;
};

export function MarketplaceContactsView({ vertical }: MarketplaceContactsViewProps) {
    const router = useRouter();
    const searchParams = useSearchParams();
    const selectedId = searchParams.get('contacto');

    const [items, setItems] = useState<MarketplaceContact[]>([]);
    const [loading, setLoading] = useState(true);
    const [query, setQuery] = useState('');

    useEffect(() => {
        let cancelled = false;
        void (async () => {
            setLoading(true);
            const next = await fetchMarketplaceContacts(vertical);
            if (!cancelled) {
                setItems(next);
                setLoading(false);
            }
        })();
        return () => {
            cancelled = true;
        };
    }, [vertical]);

    const filtered = useMemo(() => {
        const needle = query.trim().toLowerCase();
        if (!needle) return items;
        return items.filter((item) => {
            const hay = [item.displayName, item.email ?? '', item.lastListingTitle ?? ''].join(' ').toLowerCase();
            return hay.includes(needle);
        });
    }, [items, query]);

    const openContact = (id: string) => {
        router.push(`/panel/contactos?contacto=${encodeURIComponent(id)}`);
    };

    const clearContact = () => {
        router.push('/panel/contactos');
    };

    if (selectedId) return <ContactDetail vertical={vertical} buyerUserId={selectedId} onBack={clearContact} />;

    return (
        <PanelSectionPage title={countTitle(items.length, 'cliente', 'clientes')}>
            {loading ? (
                <div className="flex items-center justify-center gap-2 py-16 text-sm text-fg-muted">
                    <IconLoader2 size={18} className="animate-spin" />
                    Cargando clientes…
                </div>
            ) : items.length === 0 ? (
                <PanelCard><PanelEmptyState title="Aún no hay nadie" description={EMPTY_TEXT} /></PanelCard>
            ) : (
                <div className="space-y-4">
                    <PanelSearchField className="sm:w-80" label="Buscar clientes" placeholder="Nombre, correo o publicación" value={query} onChange={setQuery} />
                    {filtered.length === 0 ? (
                        <PanelCard><PanelEmptyState title="Sin resultados" description={`Nadie coincide con «${query}».`} /></PanelCard>
                    ) : (
                        <PanelPeopleList
                            label="Clientes"
                            people={filtered.map((contact) => ({
                                key: contact.id,
                                name: contact.displayName,
                                detail: [
                                    sourceLabel(contact.sources) ?? `${contact.threadCount} ${contact.threadCount === 1 ? 'conversación' : 'conversaciones'}`,
                                    contact.lastListingTitle,
                                ].filter(Boolean).join(', '),
                                tag: contact.unreadCount > 0 ? `${contact.unreadCount} sin leer` : undefined,
                                value: contact.lastMessageAt ? formatWhen(contact.lastMessageAt) : undefined,
                                onOpen: () => openContact(contact.id),
                            }))}
                        />
                    )}
                </div>
            )}
        </PanelSectionPage>
    );
}
