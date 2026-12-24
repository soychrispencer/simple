'use client';

import { useEffect, useMemo, useState, useRef } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { IconPlus, IconSearch, IconLoader2, IconDownload, IconEdit, IconTrash, IconAlertCircle, IconCheck, IconPhone, IconMail, IconBrandWhatsapp, IconChevronDown, IconTag, IconSparkles, IconUpload, IconDots, IconCalendarPlus, IconId } from '@tabler/icons-react';
import Link from 'next/link';
import { SimpleAction, SimpleLoading } from '@simple/ui/layout';
import { dateKey, isPlatformLaunchActive } from '@simple/utils';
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

/** «Hoy, 10:00», «Mañana, 9:30» o «jue 7, 10:00». */
function formatNextAppointment(iso: string, timezone = 'America/Santiago'): string {
    const date = new Date(iso);
    const key = dateKey(date, timezone);
    const time = date.toLocaleTimeString('es-CL', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: timezone });
    if (key === dateKey(new Date(), timezone)) return `Hoy, ${time}`;
    if (key === dateKey(new Date(Date.now() + DAY_MS), timezone)) return `Mañana, ${time}`;
    const isNear = date.getTime() - Date.now() < 7 * DAY_MS;
    return isNear
        ? `${date.toLocaleDateString('es-CL', { weekday: 'short', timeZone: timezone }).replace('.', '')}, ${time}`
        : date.toLocaleDateString('es-CL', { day: 'numeric', month: 'short', timeZone: timezone }).replace('.', '');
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
    const [searchOpen, setSearchOpen] = useState(false);
    const searchRef = useRef<HTMLInputElement>(null);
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

    const openCreate = () => {
        setShowForm(true);
        setForm(emptyClientForm());
        setError('');
    };

    useEffect(() => {
        if (searchOpen) searchRef.current?.focus();
    }, [searchOpen]);

    /** Al cerrar el buscador se borra lo escrito, para no dejar la lista filtrada sin que se note. */
    const toggleSearch = () => {
        if (searchOpen) setQuery('');
        setSearchOpen(!searchOpen);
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
        { key: 'upcoming', label: 'Con cita' },
        { key: 'inactive', label: 'Sin volver' },
        { key: 'pending', label: 'Por pagar' },
        { key: 'pack', label: 'Con pack' },
    ];

    /** Lo más útil de cada persona, a la derecha: su próxima cita, lo que debe o cuándo vino. */
    const rowSide = (client: AgendaClient): { value: string; label: string } | null => {
        const pendingCount = client.pendingPayments ?? 0;
        const packs = client.activePacks ?? 0;
        const pendingSide = { value: `${pendingCount} ${pendingCount === 1 ? 'pago' : 'pagos'}`, label: 'por cobrar' };
        if (quickFilter === 'pending' && pendingCount > 0) return pendingSide;
        if (quickFilter === 'pack' && packs > 0) return { value: String(packs), label: packs === 1 ? 'pack activo' : 'packs activos' };
        if (client.nextAppointmentAt) return { value: formatNextAppointment(client.nextAppointmentAt, profile?.timezone), label: 'próxima' };
        if (pendingCount > 0) return pendingSide;
        const days = daysSince(client.lastVisitAt);
        if (days === null) return null;
        return days === 0 ? { value: 'Hoy', label: 'última visita' } : { value: `${days} ${days === 1 ? 'día' : 'días'}`, label: 'sin volver' };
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
            <div className="mb-5 flex items-center justify-between gap-3 lg:mb-6">
                <h1 className="type-page-title min-w-0">
                    {loading || clients.length === 0 ? vocab.Clients : `${clients.length.toLocaleString('es-CL')} ${clients.length === 1 ? vocab.client : vocab.clients}`}
                </h1>
                <div className="flex shrink-0 items-center gap-2">
                    <button type="button" onClick={toggleSearch} className="simple-round lg:hidden" aria-pressed={searchOpen} aria-label={`Buscar ${vocab.clients}`}>
                        <IconSearch size={20} aria-hidden />
                    </button>
                    <button type="button" onClick={() => setShowImport(true)} className="simple-chip hidden lg:inline-flex">
                        <IconUpload size={18} aria-hidden /> Importar
                    </button>
                    {clients.length > 0 && (
                        <button type="button" onClick={exportCSV} className="simple-chip hidden lg:inline-flex">
                            <IconDownload size={18} aria-hidden /> Exportar
                        </button>
                    )}
                    <button type="button" onClick={openCreate} className="simple-round lg:hidden" aria-label={vocab.newClient}>
                        <IconPlus size={20} aria-hidden />
                    </button>
                    <button type="button" onClick={openCreate} className="simple-chip simple-chip--ink hidden lg:inline-flex">
                        <IconPlus size={18} aria-hidden /> {vocab.newClient}
                    </button>
                </div>
            </div>

            {/* En el celular el buscador se abre con la lupa. */}
            <div className={`relative mb-3 ${searchOpen ? '' : 'hidden lg:block'}`}>
                <IconSearch size={18} className="absolute left-4 top-1/2 -translate-y-1/2 agenda-panel-muted" aria-hidden />
                <input
                    ref={searchRef}
                    type="search"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder="Nombre, correo o teléfono"
                    aria-label={`Buscar ${vocab.clients}`}
                    className="field-input field-input-with-leading-icon"
                />
            </div>

            {/* Filtros rápidos y etiquetas */}
            {clients.length > 0 && (
                <div className="simple-scroll-row -mx-4 mb-4 px-4 lg:mx-0 lg:flex-wrap lg:px-0" role="group" aria-label={`Filtrar ${vocab.clients}`}>
                    {quickFilters.filter(({ key }) => key === 'all' || key === quickFilter || filterCounts[key] > 0).map(({ key, label }) => (
                        <button key={key} type="button" aria-pressed={quickFilter === key} onClick={() => chooseQuickFilter(key)} className="simple-chip">
                            {label}
                            {key === 'all' ? null : <span className="simple-chip__count">{filterCounts[key]}</span>}
                        </button>
                    ))}
                    {tags.map((tag) => (
                        <button key={tag.id} type="button" aria-pressed={selectedTagId === tag.id} onClick={() => setSelectedTagId(selectedTagId === tag.id ? null : tag.id)} className="simple-chip">
                            <IconTag size={16} aria-hidden />
                            {tag.name}
                            <span className="simple-chip__count">{clients.filter((client) => client.tagIds?.includes(tag.id)).length}</span>
                        </button>
                    ))}
                </div>
            )}

            {quickFilter === 'inactive' && filtered.length > 0 && (
                <div className="simple-notice mb-4">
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
                        <div className="modal-actions">
                            <button
                                type="button"
                                onClick={() => setShowForm(false)}
                                className="inline-flex items-center justify-center gap-2 border transition-colors hover:bg-(--bg-subtle) disabled:opacity-60 agenda-panel-btn-outline h-10 rounded-button px-4 text-sm font-medium"
                            >
                                Cancelar
                            </button>
                            <button
                                type="button"
                                onClick={() => void handleSave()}
                                disabled={saving}
                                className="inline-flex items-center justify-center gap-2 disabled:opacity-60 agenda-panel-btn-accent h-10 rounded-button px-4 text-sm font-medium"
                            >
                                {saving && <IconLoader2 size={14} className="animate-spin" />}
                                {saving ? 'Guardando…' : `Crear ${vocab.client}`}
                            </button>
                        </div>
                    )}
                >
                    <div className="flex flex-col gap-4">
                        <ClientFormFields values={form} onChange={setForm} vocab={vocab} clients={clients} idPrefix="client-create" />
                        {error && <p className="text-sm text-(--color-error)">{error}</p>}
                    </div>
                </AgendaScrollModal>
            )}

            {showImport && (
                <ClientImportDialog vocab={vocab} onClose={() => setShowImport(false)} onImported={() => void load()} />
            )}

            {/* List */}
            {loadError ? (
                <div role="alert" className="rounded-xl border border-error-border bg-error-subtle px-4 py-3 text-sm text-error">
                    <p>No se pudieron cargar los {vocab.clients}: {loadError}</p>
                    <button type="button" className="mt-2 font-semibold underline" onClick={() => void load()}>Reintentar</button>
                </div>
            ) : loading ? (
                <div className="simple-card flex justify-center py-16"><SimpleLoading label={`Cargando ${vocab.clients}`} /></div>
            ) : filtered.length === 0 ? (
                <div className="simple-card p-6">
                    <h2 className="type-section-title">{isFiltering ? 'Sin resultados' : vocab.noClients}</h2>
                    <p className="mt-2 text-(--fg-muted)">
                        {query
                            ? `No encontramos ${vocab.clients} con «${query}».`
                            : selectedTagId
                                ? `No hay ${vocab.clients} con esa etiqueta.`
                                : quickFilter !== 'all' ? emptyFilterText[quickFilter] : vocab.addFirstClient}
                    </p>
                    {isFiltering ? null : <SimpleAction onClick={openCreate} className="mt-6">{vocab.newClient}</SimpleAction>}
                </div>
            ) : (
                <ul className="simple-card px-5 py-2">
                    {filtered.map((client) => {
                        const side = rowSide(client);
                        const clientTags = tags.filter((tag) => client.tagIds?.includes(tag.id));
                        const reactivationPhone = quickFilter === 'inactive' && canMessageInactive
                            ? resolveClientWhatsAppPhone(client.whatsapp, client.phone)
                            : null;
                        return (
                            <li key={client.id} className="simple-row">
                                <Link href={`/panel/clientes/${client.id}`} aria-label={`Abrir ficha de ${fullName(client)}`} className="simple-row__main">
                                    <span aria-hidden className="simple-row__icon">{initials(client)}</span>
                                    <span className="min-w-0 flex-1">
                                        <span className="simple-row__title">{fullName(client)}</span>
                                        <span className="simple-row__detail">
                                            {clientTags.length > 0 ? clientTags.map((tag) => tag.name).join(', ') : client.phone || client.email || 'Sin contacto'}
                                        </span>
                                    </span>
                                    {side && !reactivationPhone ? (
                                        <span className="simple-row__end">
                                            <span className="block">{side.value}</span>
                                            <span className="simple-row__detail">{side.label}</span>
                                        </span>
                                    ) : null}
                                </Link>
                                {reactivationPhone ? (
                                    <a
                                        href={buildWhatsAppClickUrl(reactivationPhone, makeReactivationMessage(client, bookingUrl))}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className="simple-round simple-round--muted"
                                        aria-label={`Escribir a ${fullName(client)} por WhatsApp`}
                                    >
                                        <IconBrandWhatsapp size={20} aria-hidden />
                                    </a>
                                ) : null}
                                {/* En el celular, contactar, editar y eliminar están en la ficha. */}
                                <div className="hidden shrink-0 items-center gap-1.5 lg:flex">
                                    {reactivationPhone ? null : <ContactMenu client={client} />}
                                    <ClientRowMenu
                                        client={client}
                                        clientLabel={vocab.client}
                                        onEdit={(e) => openEdit(client, e)}
                                        onDelete={() => setDeleteClient(client)}
                                    />
                                </div>
                            </li>
                        );
                    })}
                </ul>
            )}

            <div className="mt-4 flex flex-wrap gap-2">
                <Link href="/panel/clientes/referidos" className="simple-chip">Recomendaciones</Link>
                <button type="button" onClick={() => setShowImport(true)} className="simple-chip lg:hidden">
                    <IconUpload size={18} aria-hidden /> Importar
                </button>
                {clients.length > 0 && (
                    <button type="button" onClick={exportCSV} className="simple-chip lg:hidden">
                        <IconDownload size={18} aria-hidden /> Exportar
                    </button>
                )}
            </div>

            {/* ── Edit modal ──────────────────────────────────────────── */}
            {editClient && (
                <AgendaScrollModal
                    title={`Editar ${vocab.client}`}
                    titleId="clientes-edit-title"
                    size="lg"
                    onClose={() => setEditClient(null)}
                    bodyClassName="agenda-panel-popover"
                    footer={(
                        <div className="modal-actions">
                            <button type="button" onClick={() => setEditClient(null)} className="inline-flex items-center justify-center gap-2 border transition-colors hover:bg-(--bg-subtle) disabled:opacity-60 agenda-panel-btn-outline h-10 rounded-button px-4 text-sm font-medium">Cancelar</button>
                            <button type="button" onClick={() => void handleEditSave()} disabled={editSaving} className="inline-flex items-center justify-center gap-2 disabled:opacity-60 agenda-panel-btn-accent h-10 rounded-button px-4 text-sm font-medium">
                                {editSaving ? <IconLoader2 size={14} className="animate-spin" /> : <IconCheck size={14} />}
                                {editSaving ? 'Guardando…' : 'Guardar cambios'}
                            </button>
                        </div>
                    )}
                >
                    <div className="flex flex-col gap-4">
                        <ClientFormFields values={editForm} onChange={setEditForm} vocab={vocab} clients={clients} excludeClientId={editClient.id} defaultExpanded idPrefix="client-edit" />
                        {editError && <p className="flex items-center gap-1.5 text-sm text-(--color-error)"><IconAlertCircle size={13} />{editError}</p>}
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
                className="inline-flex items-center gap-1 w-9 h-9 sm:w-auto sm:h-auto sm:px-2.5 sm:py-1.5 justify-center rounded-button text-xs font-medium border transition-colors hover:bg-(--bg-subtle) text-(--fg-muted) border-(--border)"
            >
                <IconPhone size={14} className="sm:hidden" />
                <span className="hidden sm:inline">Contactar</span>
                <IconChevronDown size={11} className={`hidden sm:inline transition-transform ${open ? 'rotate-180' : ''}`} />
            </button>
            {open && (
                <div
                    className="absolute right-0 top-full mt-1 z-50 min-w-[160px] rounded-xl border py-1 shadow-lg bg-(--surface) border-(--border)"
                >
                    {client.phone && (
                        <a
                            href={`tel:${client.phone}`}
                            onClick={() => setOpen(false)}
                            className="flex items-center gap-2.5 px-3 py-2 text-xs hover:bg-(--bg-subtle) transition-colors text-(--fg-secondary)"
                        >
                            <IconPhone size={13} className="text-(--fg-muted)" />
                            Llamar
                        </a>
                    )}
                    {client.email && (
                        <a
                            href={`mailto:${client.email}`}
                            onClick={() => setOpen(false)}
                            className="flex items-center gap-2.5 px-3 py-2 text-xs hover:bg-(--bg-subtle) transition-colors text-(--fg-secondary)"
                        >
                            <IconMail size={13} className="text-(--fg-muted)" />
                            Correo
                        </a>
                    )}
                    {waHref && (
                        <a
                            href={waHref}
                            target="_blank"
                            rel="noopener noreferrer"
                            onClick={() => setOpen(false)}
                            className="flex items-center gap-2.5 px-3 py-2 text-xs hover:bg-(--bg-subtle) transition-colors text-(--fg-secondary)"
                        >
                            <IconBrandWhatsapp size={13} className="text-(--whatsapp-ink)" />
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
    const [upwards, setUpwards] = useState(false);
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
                onClick={(e) => {
                    e.preventDefault();
                    // Cerca del borde inferior abre hacia arriba: abajo lo taparía la barra de navegación.
                    setUpwards(window.innerHeight - e.currentTarget.getBoundingClientRect().bottom < 260);
                    setOpen((v) => !v);
                }}
                aria-label={`Más opciones de ${client.firstName}`}
                aria-haspopup="menu"
                aria-expanded={open}
                className="w-9 h-9 sm:w-8 sm:h-8 rounded-button flex items-center justify-center border transition-colors hover:bg-(--bg-subtle) text-(--fg-muted) border-(--border) bg-(--surface)"
            >
                <IconDots size={15} />
            </button>
            {open && (
                <div
                    role="menu"
                    className={`absolute right-0 z-50 min-w-[180px] rounded-xl border border-(--border) bg-(--surface) py-1 shadow-lg ${upwards ? 'bottom-full mb-1' : 'top-full mt-1'}`}
                >
                    <Link role="menuitem" href={`/panel/clientes/${client.id}`} className={`${itemClass} text-(--fg-secondary)`}>
                        <IconId size={13} className="text-(--fg-muted)" />
                        Ver ficha
                    </Link>
                    <Link role="menuitem" href={`/panel/agenda?nueva=1&cliente=${client.id}`} className={`${itemClass} text-(--fg-secondary)`}>
                        <IconCalendarPlus size={13} className="text-(--fg-muted)" />
                        Agendar cita
                    </Link>
                    <button role="menuitem" type="button" onClick={(e) => { setOpen(false); onEdit(e); }} className={`${itemClass} text-(--fg-secondary)`}>
                        <IconEdit size={13} className="text-(--fg-muted)" />
                        Editar datos
                    </button>
                    <div className="my-1 border-t border-(--border)" />
                    <button role="menuitem" type="button" onClick={(e) => { e.preventDefault(); setOpen(false); onDelete(); }} className={`${itemClass} text-(--color-error)`}>
                        <IconTrash size={13} />
                        Eliminar {clientLabel}
                    </button>
                </div>
            )}
        </div>
    );
}
