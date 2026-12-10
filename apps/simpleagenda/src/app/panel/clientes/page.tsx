'use client';

import { useEffect, useMemo, useState, useRef } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { IconPlus, IconSearch, IconLoader2, IconUsers, IconDownload, IconEdit, IconTrash, IconAlertCircle, IconCheck, IconPhone, IconMail, IconBrandWhatsapp, IconChevronDown, IconTag, IconSparkles, IconUpload, IconDots, IconChevronRight, IconCalendarPlus, IconId } from '@tabler/icons-react';
import Link from 'next/link';
import { isPlatformLaunchActive } from '@simple/utils';
import {
    AGENDA_ACQUISITION_SOURCE_LABELS,
    AGENDA_HEALTH_INSURANCE_LABELS,
    createAgendaClient,
    fetchAgendaClients,
    fetchAgendaProfile,
    fetchClientTags,
    hasAgendaProPlusAccess,
    updateAgendaClient,
    type AgendaClient,
    type AgendaClientTag,
    type AgendaProfile,
} from '@/lib/agenda-api';
import { useAgendaVocab } from '@/components/panel/agenda-vocab-context';
import { ClientEraseDialog } from '@/components/panel/client-erase-dialog';
import { AgendaScrollModal } from '@/components/panel/agenda-scroll-modal';
import { ClientImportDialog } from '@/components/panel/clients/client-import-dialog';
import {
    ClientFormFields,
    clientToFormValues,
    emptyClientForm,
    formValuesToClientBody,
    type ClientFormValues,
} from '@/components/panel/clients/client-form-fields';
import { buildWhatsAppClickUrl, resolveClientWhatsAppPhone } from '@/lib/whatsapp-click';

type QuickFilter = 'all' | 'upcoming' | 'inactive' | 'pending' | 'pack';

/** Valor de `?filtro=` para enlazar directo a un filtro (por ejemplo, desde Inicio). */
const FILTER_PARAM: Record<Exclude<QuickFilter, 'all'>, string> = {
    upcoming: 'proxima-cita',
    inactive: 'sin-volver',
    pending: 'pago-pendiente',
    pack: 'pack-activo',
};

const INACTIVE_DAYS = 60;
const DAY_MS = 86_400_000;

function daysSince(iso: string | null | undefined): number | null {
    if (!iso) return null;
    const time = new Date(iso).getTime();
    if (Number.isNaN(time)) return null;
    return Math.floor((Date.now() - time) / DAY_MS);
}

function isInactiveClient(client: AgendaClient): boolean {
    if (client.status !== 'active' || client.nextAppointmentAt) return false;
    const days = daysSince(client.lastVisitAt);
    return days !== null && days >= INACTIVE_DAYS;
}

function matchesQuickFilter(client: AgendaClient, filter: QuickFilter): boolean {
    switch (filter) {
        case 'upcoming': return Boolean(client.nextAppointmentAt);
        case 'inactive': return isInactiveClient(client);
        case 'pending': return (client.pendingPayments ?? 0) > 0;
        case 'pack': return (client.activePacks ?? 0) > 0;
        default: return true;
    }
}

function formatNextAppointment(iso: string): string {
    return new Date(iso).toLocaleString('es-CL', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
}

function makeReactivationMessage(client: AgendaClient, bookingUrl: string): string {
    return [
        `Hola ${client.firstName}, ¿cómo has estado?`,
        '',
        'Hace un tiempo que no nos vemos. Si quieres agendar una nueva atención, puedes elegir el horario que te acomode aquí:',
        bookingUrl,
        '',
        '¡Un saludo!',
    ].join('\n');
}

export default function ClientesPage() {
    const vocab = useAgendaVocab();
    const router = useRouter();
    const searchParams = useSearchParams();
    const [clients, setClients] = useState<AgendaClient[]>([]);
    const [profile, setProfile] = useState<AgendaProfile | null>(null);
    const [loading, setLoading] = useState(true);
    const [loadError, setLoadError] = useState('');
    const [query, setQuery] = useState('');
    const [tags, setTags] = useState<AgendaClientTag[]>([]);
    const [selectedTagId, setSelectedTagId] = useState<string | null>(null);
    const [quickFilter, setQuickFilter] = useState<QuickFilter>(() => {
        const param = searchParams?.get('filtro');
        const match = (Object.entries(FILTER_PARAM) as [Exclude<QuickFilter, 'all'>, string][]).find(([, value]) => value === param);
        return match ? match[0] : 'all';
    });

    // Create
    const [showForm, setShowForm] = useState(false);
    const [showImport, setShowImport] = useState(false);
    const [form, setForm] = useState<ClientFormValues>(emptyClientForm());
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState('');

    // Edit
    const [editClient, setEditClient] = useState<AgendaClient | null>(null);
    const [editForm, setEditForm] = useState<ClientFormValues>(emptyClientForm());
    const [editSaving, setEditSaving] = useState(false);
    const [editError, setEditError] = useState('');

    // Delete
    const [deleteClient, setDeleteClient] = useState<AgendaClient | null>(null);

    useEffect(() => {
        void load();
    }, []);

    // ?nuevo=1 (desde el buscador rápido) abre el formulario de alta.
    useEffect(() => {
        if (searchParams?.get('nuevo') !== '1') return;
        setShowForm(true);
        setForm(emptyClientForm());
        setError('');
        router.replace('/panel/clientes', { scroll: false });
    }, [searchParams, router]);

    // Open edit modal automatically if arriving with ?edit=<id> from the detail page.
    useEffect(() => {
        const editId = searchParams?.get('edit');
        if (!editId || clients.length === 0) return;
        const target = clients.find((c) => c.id === editId);
        if (target) {
            setEditForm(clientToFormValues(target));
            setEditClient(target);
            setEditError('');
            // Strip the query param so reload doesn't re-open
            router.replace('/panel/clientes', { scroll: false });
        }
    }, [searchParams, clients, router]);

    const filterCounts = useMemo(() => ({
        all: clients.length,
        upcoming: clients.filter((c) => matchesQuickFilter(c, 'upcoming')).length,
        inactive: clients.filter((c) => matchesQuickFilter(c, 'inactive')).length,
        pending: clients.filter((c) => matchesQuickFilter(c, 'pending')).length,
        pack: clients.filter((c) => matchesQuickFilter(c, 'pack')).length,
    }), [clients]);

    const filtered = useMemo(() => {
        const q = query.toLowerCase().trim();
        let result = clients.filter((c) => matchesQuickFilter(c, quickFilter));
        if (selectedTagId) {
            result = result.filter((c) => c.tagIds?.includes(selectedTagId));
        }
        if (q) {
            result = result.filter((c) =>
                `${c.firstName} ${c.lastName ?? ''}`.toLowerCase().includes(q) ||
                (c.email ?? '').toLowerCase().includes(q) ||
                (c.phone ?? '').includes(q) ||
                (c.whatsapp ?? '').includes(q) ||
                (c.rut ?? '').toLowerCase().includes(q)
            );
        }
        if (quickFilter === 'upcoming') {
            result = [...result].sort((a, b) => (a.nextAppointmentAt ?? '').localeCompare(b.nextAppointmentAt ?? ''));
        } else if (quickFilter === 'inactive') {
            result = [...result].sort((a, b) => (a.lastVisitAt ?? '').localeCompare(b.lastVisitAt ?? ''));
        }
        return result;
    }, [query, clients, selectedTagId, quickFilter]);

    const chooseQuickFilter = (next: QuickFilter) => {
        setQuickFilter(next);
        router.replace(next === 'all' ? '/panel/clientes' : `/panel/clientes?filtro=${FILTER_PARAM[next]}`, { scroll: false });
    };

    const load = async () => {
        setLoading(true);
        setLoadError('');
        try {
            const [data, tagData, profileData] = await Promise.all([
                fetchAgendaClients(),
                fetchClientTags(),
                fetchAgendaProfile().catch(() => null),
            ]);
            setClients(data);
            setTags(tagData);
            setProfile(profileData);
        } catch {
            setLoadError('Revisa tu conexión e inténtalo de nuevo.');
        } finally {
            setLoading(false);
        }
    };

    const openEdit = (c: AgendaClient, e: React.MouseEvent) => {
        e.preventDefault();
        setEditForm(clientToFormValues(c));
        setEditError('');
        setEditClient(c);
    };

    const handleEditSave = async () => {
        if (!editClient || !editForm.firstName.trim()) { setEditError('El nombre es requerido.'); return; }
        setEditSaving(true); setEditError('');
        try {
            const result = await updateAgendaClient(editClient.id, formValuesToClientBody(editForm));
            if (!result.ok) { setEditError(result.error ?? 'Error al guardar.'); return; }
            if (result.client) {
                setClients((prev) => prev.map((c) => c.id === result.client!.id ? { ...c, ...result.client! } : c));
            }
            setEditClient(null);
        } catch (err) {
            setEditError(err instanceof Error ? err.message : 'Error al guardar.');
        } finally {
            setEditSaving(false);
        }
    };

    const handleSave = async () => {
        if (!form.firstName.trim()) { setError('El nombre es requerido.'); return; }
        setSaving(true);
        setError('');
        try {
            const result = await createAgendaClient(formValuesToClientBody(form));
            if (!result.ok) { setError(result.error ?? 'Error al guardar.'); return; }
            setShowForm(false);
            setForm(emptyClientForm());
            await load();
        } catch (err) {
            setError(err instanceof Error ? err.message : 'Error al guardar.');
        } finally {
            setSaving(false);
        }
    };

    const fullName = (c: AgendaClient) => `${c.firstName} ${c.lastName ?? ''}`.trim();
    const initials = (c: AgendaClient) => `${c.firstName.charAt(0)}${(c.lastName ?? '').charAt(0)}`.toUpperCase();

    const exportCSV = () => {
        const headers = ['Nombre', 'Apellido', 'Email', 'Teléfono', 'WhatsApp', 'RUT', 'Fecha nacimiento', 'Género', 'Ocupación', 'Ciudad', 'Cómo llegó', 'Referido por', 'Previsión', 'Notas'];
        const rows = clients.map((c) => {
            const referrer = c.referredByClientId ? clients.find((x) => x.id === c.referredByClientId) : null;
            return [
                c.firstName, c.lastName ?? '', c.email ?? '', c.phone ?? '', c.whatsapp ?? '',
                c.rut ?? '', c.dateOfBirth ?? '', c.gender ?? '', c.occupation ?? '',
                c.city ?? '',
                c.acquisitionSource ? AGENDA_ACQUISITION_SOURCE_LABELS[c.acquisitionSource] : '',
                referrer ? fullName(referrer) : c.referredBy ?? '',
                c.healthInsurance ? AGENDA_HEALTH_INSURANCE_LABELS[c.healthInsurance] : '',
                (c.internalNotes ?? '').replace(/\n/g, ' '),
            ];
        });
        const csv = [headers, ...rows].map((r) => r.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(',')).join('\n');
        const blob = new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8;' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url; a.download = vocab.exportFilename; a.click();
        URL.revokeObjectURL(url);
    };

    // Escribir a quienes no vuelven: mensaje listo por WhatsApp (incluido en Pro).
    const canMessageInactive = Boolean(profile && (isPlatformLaunchActive('agenda') || hasAgendaProPlusAccess(profile)));
    const bookingUrl = (() => {
        const origin = typeof window !== 'undefined' ? window.location.origin : (process.env.NEXT_PUBLIC_APP_URL ?? 'https://simpleagenda.app');
        return profile?.slug ? `${origin.replace(/\/$/, '')}/${profile.slug}` : origin;
    })();

    const quickFilters: { key: QuickFilter; label: string }[] = [
        { key: 'all', label: 'Todos' },
        { key: 'upcoming', label: 'Con próxima cita' },
        { key: 'inactive', label: `Sin volver +${INACTIVE_DAYS} días` },
        { key: 'pending', label: 'Con pago pendiente' },
        { key: 'pack', label: 'Con pack activo' },
    ];

    const rowMeta = (client: AgendaClient): string | null => {
        if (quickFilter === 'upcoming' && client.nextAppointmentAt) return `Próxima cita: ${formatNextAppointment(client.nextAppointmentAt)}`;
        if (quickFilter === 'inactive') {
            const days = daysSince(client.lastVisitAt);
            return days !== null ? `Última atención hace ${days} días` : null;
        }
        if (quickFilter === 'pending') {
            const count = client.pendingPayments ?? 0;
            return `${count} ${count === 1 ? 'pago pendiente' : 'pagos pendientes'}`;
        }
        if (quickFilter === 'pack') return (client.activePacks ?? 0) > 1 ? `${client.activePacks} packs activos` : 'Pack activo';
        return null;
    };

    const emptyFilterText: Record<QuickFilter, string> = {
        all: '',
        upcoming: `Ningún ${vocab.client} tiene una cita agendada.`,
        inactive: `Nadie lleva más de ${INACTIVE_DAYS} días sin volver. ¡Bien!`,
        pending: 'No hay pagos pendientes.',
        pack: `Ningún ${vocab.client} tiene un pack con sesiones disponibles.`,
    };

    const isFiltering = Boolean(query || selectedTagId || quickFilter !== 'all');

    return (
        <div className="container-app panel-page py-4 lg:py-8">
            <div className="flex items-center justify-between gap-3 mb-5 lg:mb-6">
                <div className="min-w-0">
                    <h1 className="text-2xl font-bold agenda-panel-fg">{vocab.Clients}</h1>
                    <p className="text-sm mt-0.5 agenda-panel-muted">
                        {clients.length} {clients.length !== 1 ? vocab.clients : vocab.client}
                    </p>
                    <Link
                        href="/panel/clientes/referidos"
                        className="mt-1 inline-flex items-center gap-1 text-xs font-semibold text-(--accent-ink) hover:underline"
                    >
                        Recomendaciones · Pro
                    </Link>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                    <button
                        onClick={() => setShowImport(true)}
                        aria-label={`Importar ${vocab.clients}`}
                        className="inline-flex items-center gap-2 px-3 border transition-colors hover:bg-(--bg-subtle) agenda-panel-btn-outline justify-center h-10 rounded-button text-sm font-medium"
                    >
                        <IconUpload size={14} />
                        <span className="hidden sm:inline">Importar</span>
                    </button>
                    {clients.length > 0 && (
                        <button
                            onClick={exportCSV}
                            aria-label="Exportar a CSV"
                            className="inline-flex items-center gap-2 px-3 border transition-colors hover:bg-(--bg-subtle) agenda-panel-btn-outline justify-center h-10 rounded-button text-sm font-medium"
                        >
                            <IconDownload size={14} />
                            <span className="hidden sm:inline">Exportar CSV</span>
                        </button>
                    )}
                    <button
                        onClick={() => { setShowForm(true); setForm(emptyClientForm()); setError(''); }}
                        aria-label={vocab.newClient}
                        className="inline-flex items-center gap-2 px-3 sm:px-4 agenda-panel-btn-accent justify-center h-10 rounded-button text-sm font-medium"
                    >
                        <IconPlus size={15} />
                        <span className="hidden sm:inline">{vocab.newClient}</span>
                    </button>
                </div>
            </div>

            {/* Search */}
            <div className="relative mb-3">
                <IconSearch size={15} className="absolute left-3 top-1/2 -translate-y-1/2 agenda-panel-muted" />
                <input
                    type="text"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder="Buscar por nombre, correo o teléfono..."
                    className="field-input field-input-with-leading-icon"
                />
            </div>

            {/* Filtros rápidos y etiquetas */}
            {clients.length > 0 && (
                <div className="agenda-chip-scroll flex items-center gap-1.5 mb-5 overflow-x-auto -mx-2 px-2 sm:mx-0 sm:px-0 sm:flex-wrap" role="group" aria-label={`Filtrar ${vocab.clients}`}>
                    {quickFilters.map(({ key, label }) => {
                        const active = quickFilter === key;
                        return (
                            <button
                                key={key}
                                type="button"
                                aria-pressed={active}
                                onClick={() => chooseQuickFilter(key)}
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-medium whitespace-nowrap transition-colors"
                                style={{
                                    background: active ? 'var(--accent-soft)' : 'var(--bg-muted)',
                                    color: active ? 'var(--accent-ink)' : 'var(--fg-muted)',
                                    border: `1px solid ${active ? 'var(--accent-border, var(--border))' : 'var(--border)'}`,
                                }}
                            >
                                {label}
                                <span className="text-[10px] opacity-70">{filterCounts[key]}</span>
                            </button>
                        );
                    })}
                    {tags.length > 0 && <span className="mx-1 h-4 w-px shrink-0 bg-(--border)" aria-hidden />}
                    {tags.map((t) => {
                        const count = clients.filter((c) => c.tagIds?.includes(t.id)).length;
                        const active = selectedTagId === t.id;
                        return (
                            <button
                                key={t.id}
                                type="button"
                                aria-pressed={active}
                                onClick={() => setSelectedTagId(active ? null : t.id)}
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-medium whitespace-nowrap transition-colors"
                                style={{
                                    background: active ? (t.color ? `${t.color}22` : 'var(--accent-soft)') : 'var(--bg-muted)',
                                    color: active ? (t.color ?? 'var(--accent-ink)') : 'var(--fg-muted)',
                                    border: `1px solid ${active ? (t.color ?? 'var(--accent-border, var(--border))') : 'var(--border)'}`,
                                }}
                            >
                                <IconTag size={10} />
                                {t.name}
                                <span className="text-[10px] opacity-70">{count}</span>
                            </button>
                        );
                    })}
                </div>
            )}

            {quickFilter === 'inactive' && filtered.length > 0 && (
                <div className="mb-4 flex flex-col gap-2 rounded-xl border border-(--accent-border) bg-(--accent-soft) p-3.5 text-sm text-(--accent-ink) sm:flex-row sm:items-center sm:justify-between">
                    <p>
                        {canMessageInactive
                            ? 'Escríbeles para invitarlos a volver: el mensaje se abre listo en WhatsApp y tú decides si enviarlo.'
                            : 'Escribirles con un mensaje listo para volver a agendar está incluido en Pro.'}
                    </p>
                    {!canMessageInactive && (
                        <Link href="/panel/configuracion/plan" className="inline-flex shrink-0 items-center gap-1 font-semibold underline">
                            <IconSparkles size={14} aria-hidden /> Ver Pro
                        </Link>
                    )}
                </div>
            )}

            {/* Create form modal */}
            {showForm && (
                <AgendaScrollModal
                    title={vocab.newClient}
                    titleId="clientes-create-title"
                    size="lg"
                    onClose={() => setShowForm(false)}
                    bodyClassName="agenda-panel-popover"
                    footer={(
                        <div className="flex gap-3">
                            <button
                                onClick={() => void handleSave()}
                                disabled={saving}
                                className="flex-1 inline-flex items-center justify-center gap-2 disabled:opacity-60 agenda-panel-btn-accent h-10 rounded-button text-sm font-medium"
                            >
                                {saving && <IconLoader2 size={14} className="animate-spin" />}
                                {saving ? 'Guardando...' : `Crear ${vocab.client}`}
                            </button>
                            <button
                                onClick={() => setShowForm(false)}
                                className="px-4 border transition-colors hover:bg-(--bg-subtle) agenda-panel-btn-outline inline-flex items-center justify-center h-10 rounded-button text-sm font-medium"
                            >
                                Cancelar
                            </button>
                        </div>
                    )}
                >
                    <div className="flex flex-col gap-4">
                        <ClientFormFields values={form} onChange={setForm} vocab={vocab} clients={clients} idPrefix="client-create" />
                        {error && <p className="text-sm" style={{ color: 'var(--color-error)' }}>{error}</p>}
                    </div>
                </AgendaScrollModal>
            )}

            {showImport && (
                <ClientImportDialog vocab={vocab} onClose={() => setShowImport(false)} onImported={() => void load()} />
            )}

            {/* List */}
            {loadError ? (
                <div role="alert" className="rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-800 dark:text-red-100">
                    <p>No se pudieron cargar los {vocab.clients}: {loadError}</p>
                    <button type="button" className="mt-2 font-semibold underline" onClick={() => void load()}>Reintentar</button>
                </div>
            ) : loading ? (
                <div className="flex items-center justify-center py-16 text-sm text-(--fg-muted)" role="status">
                    Cargando {vocab.clients}…
                </div>
            ) : filtered.length === 0 ? (
                <div className="rounded-2xl border flex flex-col items-center justify-center py-20 text-center agenda-panel-surface">
                    <div className="w-12 h-12 rounded-2xl flex items-center justify-center mb-3 agenda-panel-accent-soft">
                        <IconUsers size={20} />
                    </div>
                    <p className="text-sm font-medium mb-1 agenda-panel-fg">
                        {isFiltering ? 'Sin resultados' : vocab.noClients}
                    </p>
                    <p className="text-sm" style={{ color: 'var(--fg-muted)' }}>
                        {query
                            ? `No encontramos ${vocab.clients} con "${query}"`
                            : selectedTagId
                                ? `No hay ${vocab.clients} con esa etiqueta.`
                                : quickFilter !== 'all' ? emptyFilterText[quickFilter] : vocab.addFirstClient}
                    </p>
                </div>
            ) : (
                <div className="flex flex-col gap-2">
                    {filtered.map((client) => {
                        const meta = rowMeta(client);
                        const reactivationPhone = quickFilter === 'inactive' && canMessageInactive
                            ? resolveClientWhatsAppPhone(client.whatsapp, client.phone)
                            : null;
                        return (
                            <div
                                key={client.id}
                                className="group relative flex items-center gap-4 p-4 rounded-2xl border transition-colors hover:border-[--accent-border] hover:bg-(--bg-subtle)"
                                style={{ borderColor: 'var(--border)', background: 'var(--surface)' }}
                            >
                                {/* Avatar */}
                                <span aria-hidden className="w-10 h-10 rounded-full flex items-center justify-center text-sm font-semibold shrink-0" style={{ background: 'var(--accent-subtle)', color: 'var(--accent-ink)' }}>
                                    {initials(client)}
                                </span>

                                {/* Toda la fila abre la ficha (el enlace se estira sobre la tarjeta). */}
                                <Link
                                    href={`/panel/clientes/${client.id}`}
                                    aria-label={`Abrir ficha de ${fullName(client)}`}
                                    className="flex-1 min-w-0 after:absolute after:inset-0 after:rounded-2xl after:content-[''] focus-visible:outline-none focus-visible:after:ring-2 focus-visible:after:ring-(--accent)"
                                >
                                    <div className="flex items-center gap-2 flex-wrap">
                                        <p className="text-sm font-semibold agenda-panel-fg">{fullName(client)}</p>
                                        {(client.tagIds ?? []).slice(0, 2).map((tid) => {
                                            const t = tags.find((x) => x.id === tid);
                                            if (!t) return null;
                                            return (
                                                <span
                                                    key={tid}
                                                    className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full text-[10px] font-medium"
                                                    style={{
                                                        background: t.color ? `${t.color}22` : 'var(--accent-soft)',
                                                        color: t.color ?? 'var(--accent-ink)',
                                                    }}
                                                >
                                                    {t.name}
                                                </span>
                                            );
                                        })}
                                        {(client.tagIds?.length ?? 0) > 2 && (
                                            <span className="text-[10px]" style={{ color: 'var(--fg-muted)' }}>
                                                +{(client.tagIds!.length) - 2}
                                            </span>
                                        )}
                                    </div>
                                    <p className="text-xs mt-0.5" style={{ color: 'var(--fg-muted)' }}>
                                        {meta ?? ([client.email, client.phone].filter(Boolean).join(' · ') || 'Sin contacto registrado')}
                                    </p>
                                </Link>

                                {/* Acciones: quedan por encima del enlace de la fila. */}
                                <div className="relative z-10 flex items-center gap-1.5 shrink-0">
                                    {reactivationPhone ? (
                                        <a
                                            href={buildWhatsAppClickUrl(reactivationPhone, makeReactivationMessage(client, bookingUrl))}
                                            target="_blank"
                                            rel="noopener noreferrer"
                                            className="inline-flex items-center gap-1.5 border px-2.5 transition-colors hover:bg-(--bg-subtle) agenda-panel-btn-outline justify-center h-9 rounded-button text-sm font-medium"
                                            style={{ borderColor: 'var(--border)', color: 'var(--fg-secondary)' }}
                                        >
                                            <IconBrandWhatsapp size={14} style={{ color: 'var(--brand-whatsapp)' }} aria-hidden />
                                            Escribir
                                        </a>
                                    ) : (
                                        <ContactMenu client={client} />
                                    )}
                                    <ClientRowMenu
                                        client={client}
                                        clientLabel={vocab.client}
                                        onEdit={(e) => openEdit(client, e)}
                                        onDelete={() => setDeleteClient(client)}
                                    />
                                </div>
                                <IconChevronRight size={16} aria-hidden className="pointer-events-none hidden sm:block shrink-0 text-(--fg-muted) transition-transform group-hover:translate-x-0.5" />
                            </div>
                        );
                    })}
                </div>
            )}

            {/* ── Edit modal ──────────────────────────────────────────── */}
            {editClient && (
                <AgendaScrollModal
                    title={`Editar ${vocab.client}`}
                    titleId="clientes-edit-title"
                    size="lg"
                    onClose={() => setEditClient(null)}
                    bodyClassName="agenda-panel-popover"
                    footer={(
                        <div className="flex gap-3">
                            <button onClick={() => void handleEditSave()} disabled={editSaving} className="flex-1 inline-flex items-center justify-center gap-2 disabled:opacity-60 agenda-panel-btn-accent h-10 rounded-button text-sm font-medium">
                                {editSaving ? <IconLoader2 size={14} className="animate-spin" /> : <IconCheck size={14} />}
                                {editSaving ? 'Guardando...' : 'Guardar cambios'}
                            </button>
                            <button onClick={() => setEditClient(null)} className="px-4 border transition-colors hover:bg-(--bg-subtle) agenda-panel-btn-outline inline-flex items-center justify-center h-10 rounded-button text-sm font-medium">Cancelar</button>
                        </div>
                    )}
                >
                    <div className="flex flex-col gap-4">
                        <ClientFormFields values={editForm} onChange={setEditForm} vocab={vocab} clients={clients} excludeClientId={editClient.id} defaultExpanded idPrefix="client-edit" />
                        {editError && <p className="flex items-center gap-1.5 text-sm" style={{ color: 'var(--color-error)' }}><IconAlertCircle size={13} />{editError}</p>}
                    </div>
                </AgendaScrollModal>
            )}

            {/* ── Borrar datos del cliente ─────────────────────────────── */}
            {deleteClient && (
                <ClientEraseDialog
                    clientId={deleteClient.id}
                    clientName={fullName(deleteClient)}
                    clientLabel={vocab.client}
                    onClose={() => setDeleteClient(null)}
                    onErased={() => {
                        const erasedId = deleteClient.id;
                        setClients((prev) => prev.filter((c) => c.id !== erasedId));
                        setDeleteClient(null);
                    }}
                />
            )}
        </div>
    );
}

function ContactMenu({ client }: { client: AgendaClient }) {
    const [open, setOpen] = useState(false);
    const ref = useRef<HTMLDivElement>(null);

    const waNumber = resolveClientWhatsAppPhone(client.whatsapp, client.phone);
    const waHref = waNumber
        ? buildWhatsAppClickUrl(waNumber, `Hola ${client.firstName}, te escribo desde mi agenda.`)
        : null;

    // Close on outside click
    useEffect(() => {
        const handler = (e: MouseEvent) => {
            if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
        };
        if (open) document.addEventListener('mousedown', handler);
        return () => document.removeEventListener('mousedown', handler);
    }, [open]);

    if (!client.phone && !client.email && !client.whatsapp) return null;

    return (
        <div ref={ref} className="relative">
            <button
                onClick={(e) => { e.preventDefault(); setOpen((v) => !v); }}
                aria-label="Contactar"
                className="inline-flex items-center gap-1 w-9 h-9 sm:w-auto sm:h-auto sm:px-2.5 sm:py-1.5 justify-center rounded-button text-xs font-medium border transition-colors hover:bg-(--bg-subtle)"
                style={{ borderColor: 'var(--border)', color: 'var(--fg-muted)' }}
            >
                <IconPhone size={14} className="sm:hidden" />
                <span className="hidden sm:inline">Contactar</span>
                <IconChevronDown size={11} className={`hidden sm:inline transition-transform ${open ? 'rotate-180' : ''}`} />
            </button>
            {open && (
                <div
                    className="absolute right-0 top-full mt-1 z-50 min-w-[160px] rounded-xl border py-1 shadow-lg"
                    style={{ background: 'var(--surface)', borderColor: 'var(--border)' }}
                >
                    {client.phone && (
                        <a
                            href={`tel:${client.phone}`}
                            onClick={() => setOpen(false)}
                            className="flex items-center gap-2.5 px-3 py-2 text-xs hover:bg-(--bg-subtle) transition-colors"
                            style={{ color: 'var(--fg-secondary)' }}
                        >
                            <IconPhone size={13} style={{ color: 'var(--fg-muted)' }} />
                            Llamar
                        </a>
                    )}
                    {client.email && (
                        <a
                            href={`mailto:${client.email}`}
                            onClick={() => setOpen(false)}
                            className="flex items-center gap-2.5 px-3 py-2 text-xs hover:bg-(--bg-subtle) transition-colors"
                            style={{ color: 'var(--fg-secondary)' }}
                        >
                            <IconMail size={13} style={{ color: 'var(--fg-muted)' }} />
                            Correo
                        </a>
                    )}
                    {waHref && (
                        <a
                            href={waHref}
                            target="_blank"
                            rel="noopener noreferrer"
                            onClick={() => setOpen(false)}
                            className="flex items-center gap-2.5 px-3 py-2 text-xs hover:bg-(--bg-subtle) transition-colors"
                            style={{ color: 'var(--fg-secondary)' }}
                        >
                            <IconBrandWhatsapp size={13} style={{ color: 'var(--brand-whatsapp)' }} />
                            WhatsApp
                        </a>
                    )}
                </div>
            )}
        </div>
    );
}

/** Menú «⋯» de cada fila: ver ficha, agendar, editar y (al final) eliminar. */
function ClientRowMenu({ client, clientLabel, onEdit, onDelete }: {
    client: AgendaClient;
    clientLabel: string;
    onEdit: (e: React.MouseEvent) => void;
    onDelete: () => void;
}) {
    const [open, setOpen] = useState(false);
    const ref = useRef<HTMLDivElement>(null);

    useEffect(() => {
        if (!open) return;
        const onPointer = (e: MouseEvent) => {
            if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
        };
        const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
        document.addEventListener('mousedown', onPointer);
        document.addEventListener('keydown', onKey);
        return () => {
            document.removeEventListener('mousedown', onPointer);
            document.removeEventListener('keydown', onKey);
        };
    }, [open]);

    const itemClass = 'flex w-full items-center gap-2.5 px-3 py-2 text-left text-xs transition-colors hover:bg-(--bg-subtle)';

    return (
        <div ref={ref} className="relative">
            <button
                type="button"
                onClick={(e) => { e.preventDefault(); setOpen((v) => !v); }}
                aria-label={`Más opciones de ${client.firstName}`}
                aria-haspopup="menu"
                aria-expanded={open}
                className="w-9 h-9 sm:w-8 sm:h-8 rounded-button flex items-center justify-center border transition-colors hover:bg-(--bg-subtle)"
                style={{ borderColor: 'var(--border)', color: 'var(--fg-muted)', background: 'var(--surface)' }}
            >
                <IconDots size={15} />
            </button>
            {open && (
                <div
                    role="menu"
                    className="absolute right-0 top-full mt-1 z-50 min-w-[180px] rounded-xl border py-1 shadow-lg"
                    style={{ background: 'var(--surface)', borderColor: 'var(--border)' }}
                >
                    <Link role="menuitem" href={`/panel/clientes/${client.id}`} className={itemClass} style={{ color: 'var(--fg-secondary)' }}>
                        <IconId size={13} style={{ color: 'var(--fg-muted)' }} />
                        Ver ficha
                    </Link>
                    <Link role="menuitem" href={`/panel/agenda?nueva=1&cliente=${client.id}`} className={itemClass} style={{ color: 'var(--fg-secondary)' }}>
                        <IconCalendarPlus size={13} style={{ color: 'var(--fg-muted)' }} />
                        Agendar cita
                    </Link>
                    <button role="menuitem" type="button" onClick={(e) => { setOpen(false); onEdit(e); }} className={itemClass} style={{ color: 'var(--fg-secondary)' }}>
                        <IconEdit size={13} style={{ color: 'var(--fg-muted)' }} />
                        Editar datos
                    </button>
                    <div className="my-1 border-t" style={{ borderColor: 'var(--border)' }} />
                    <button role="menuitem" type="button" onClick={(e) => { e.preventDefault(); setOpen(false); onDelete(); }} className={itemClass} style={{ color: 'var(--color-error)' }}>
                        <IconTrash size={13} />
                        Eliminar {clientLabel}
                    </button>
                </div>
            )}
        </div>
    );
}
