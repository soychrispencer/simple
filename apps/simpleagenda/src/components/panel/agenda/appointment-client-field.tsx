import { useEffect, useRef, useState } from 'react';
import { IconMail, IconSearch, IconX } from '@tabler/icons-react';
import { useAgendaVocab } from '@/components/panel/agenda-vocab-context';
import type { AgendaClient, AgendaProfile } from '@/lib/agenda-api';
import type { AppointmentForm, SetAppointmentForm } from './appointment-form';

type AppointmentClientFieldProps = {
    form: AppointmentForm;
    setForm: SetAppointmentForm;
    clients: AgendaClient[];
    profile: AgendaProfile | null;
    mode: 'existing' | 'new';
    onModeChange: (mode: 'existing' | 'new') => void;
    onClientChange: (clientId: string) => void;
};

function modeButtonClass(active: boolean): string {
    return `rounded-md px-2.5 py-1 font-medium transition-colors ${active ? 'bg-(--surface) text-(--fg) shadow-(--shadow-sm)' : 'text-(--fg-muted)'}`;
}

/** Elegir un cliente existente o escribir los datos de uno nuevo. */
export function AppointmentClientField({ form, setForm, clients, profile, mode, onModeChange, onClientChange }: AppointmentClientFieldProps) {
    const vocab = useAgendaVocab();
    const [search, setSearch] = useState('');
    const [dropOpen, setDropOpen] = useState(false);
    const dropRef = useRef<HTMLDivElement>(null);
    const selected = form.clientId ? clients.find((client) => client.id === form.clientId) : null;

    useEffect(() => {
        if (!dropOpen) return;
        const handler = (event: MouseEvent) => {
            if (!dropRef.current?.contains(event.target as Node)) setDropOpen(false);
        };
        document.addEventListener('mousedown', handler);
        return () => document.removeEventListener('mousedown', handler);
    }, [dropOpen]);

    const query = search.toLowerCase();
    const filteredClients = clients.filter((client) => !query
        || `${client.firstName} ${client.lastName ?? ''}`.toLowerCase().includes(query)
        || (client.email ?? '').toLowerCase().includes(query)
        || (client.phone ?? '').includes(query));

    return (
        <div className="flex flex-col gap-2">
            <div className="flex items-center justify-between gap-2">
                <label className="text-xs font-medium">{vocab.Client}</label>
                {clients.length > 0 && (
                    <div className="inline-flex rounded-lg border p-0.5 text-xs bg-(--bg-subtle) border-(--border)">
                        <button
                            type="button"
                            onClick={() => {
                                onModeChange('existing');
                                setDropOpen(false);
                            }}
                            className={modeButtonClass(mode === 'existing')}
                        >
                            Existente
                        </button>
                        <button
                            type="button"
                            onClick={() => {
                                onClientChange('');
                                onModeChange('new');
                                setDropOpen(false);
                                if (search.trim()) {
                                    setForm((p) => ({ ...p, clientName: search.trim() }));
                                }
                                setSearch('');
                            }}
                            className={modeButtonClass(mode === 'new')}
                        >
                            + Nuevo
                        </button>
                    </div>
                )}
            </div>

            {mode === 'existing' && clients.length > 0 ? (
                <div ref={dropRef} className="relative flex flex-col gap-2">
                    {selected ? (
                        <div className="rounded-xl border px-3 py-2.5 flex items-center justify-between gap-2 bg-(--bg-subtle) border-(--border)">
                            <div className="min-w-0">
                                <p className="text-sm font-medium truncate agenda-panel-fg">
                                    {selected.firstName} {selected.lastName ?? ''}
                                </p>
                                <p className="text-xs truncate agenda-panel-muted">
                                    {[selected.email, selected.whatsapp || selected.phone].filter(Boolean).join(' · ') || 'Sin datos de contacto'}
                                </p>
                            </div>
                            <button
                                type="button"
                                aria-label={`Cambiar ${vocab.client}`}
                                onClick={() => { onClientChange(''); setSearch(''); setDropOpen(true); }}
                                className="shrink-0 rounded-lg p-1 text-xs hover:bg-(--surface) transition-colors"
                            >
                                <IconX size={14} />
                            </button>
                        </div>
                    ) : (
                        <div className="relative">
                            <IconSearch size={13} className="absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                            <input
                                type="text"
                                value={search}
                                onChange={(e) => { setSearch(e.target.value); setDropOpen(true); }}
                                onFocus={() => setDropOpen(true)}
                                placeholder={`Buscar ${vocab.client} por nombre, correo o teléfono…`}
                                className="field-input field-input-with-leading-icon"
                                autoComplete="off"
                            />
                        </div>
                    )}

                    {dropOpen && !form.clientId && (
                        <div
                            className="absolute top-full left-0 right-0 z-50 mt-1 rounded-xl border max-h-52 overflow-y-auto bg-(--surface) shadow-md border-(--border)"
                        >
                            <button
                                type="button"
                                onClick={() => {
                                    const typed = search.trim();
                                    onClientChange('');
                                    onModeChange('new');
                                    setDropOpen(false);
                                    setSearch('');
                                    if (typed) setForm((p) => ({ ...p, clientName: typed }));
                                }}
                                className="w-full text-left px-3 py-2 text-xs font-medium hover:bg-(--bg-subtle) transition-colors border-b border-(--border) text-(--accent-ink)"
                            >
                                {search.trim() ? `+ Crear "${search.trim()}" como ${vocab.client} nuevo` : `+ Crear ${vocab.client} nuevo`}
                            </button>
                            {filteredClients.length === 0 ? (
                                <p className="px-3 py-2 text-xs agenda-panel-muted">Sin resultados</p>
                            ) : filteredClients.map((c) => (
                                <button
                                    key={c.id}
                                    type="button"
                                    onClick={() => { onClientChange(c.id); setDropOpen(false); setSearch(''); }}
                                    className="w-full text-left px-3 py-2 text-xs hover:bg-(--bg-subtle) transition-colors flex items-center justify-between gap-2"
                                >
                                    <span className="font-medium truncate">{c.firstName} {c.lastName ?? ''}</span>
                                    {(c.email || c.phone) && (
                                        <span className="truncate agenda-panel-muted">{c.email ?? c.phone}</span>
                                    )}
                                </button>
                            ))}
                        </div>
                    )}

                    {selected && (
                        selected.email ? (
                            <p className="flex items-center gap-1.5 text-xs agenda-panel-muted">
                                <IconMail size={13} className="shrink-0" />
                                Confirmación y recordatorios gratis a <span className="font-medium agenda-panel-fg">{selected.email}</span>
                            </p>
                        ) : (
                            <div className="flex flex-col gap-1.5">
                                <input
                                    type="email"
                                    placeholder="Correo electrónico (para aviso gratis)"
                                    value={form.clientEmail}
                                    onChange={(e) => setForm((p) => ({ ...p, clientEmail: e.target.value }))}
                                    className="field-input"
                                    autoComplete="off"
                                />
                                <p className="text-xs agenda-panel-muted">
                                    Este {vocab.client} no tiene correo guardado. Agrégalo para enviarle confirmación y recordatorios gratis.
                                </p>
                            </div>
                        )
                    )}
                </div>
            ) : (
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    <input
                        type="text"
                        placeholder={`Nombre del ${vocab.client} *`}
                        value={form.clientName}
                        onChange={(e) => setForm((p) => ({ ...p, clientName: e.target.value }))}
                        className="field-input sm:col-span-2"
                        autoComplete="off"
                    />
                    <input
                        type="email"
                        placeholder="Correo electrónico (aviso gratis)"
                        value={form.clientEmail}
                        onChange={(e) => setForm((p) => ({ ...p, clientEmail: e.target.value }))}
                        className="field-input"
                        autoComplete="off"
                    />
                    <input
                        type="tel"
                        placeholder="Teléfono / WhatsApp (opcional)"
                        value={form.clientPhone}
                        onChange={(e) => setForm((p) => ({ ...p, clientPhone: e.target.value }))}
                        className="field-input"
                        autoComplete="off"
                    />
                    <p className="text-xs agenda-panel-muted sm:col-span-2">
                        {form.clientEmail.trim()
                            ? 'Le enviaremos confirmación y recordatorios gratis a este correo. Creamos su ficha automáticamente.'
                            : 'Agrega su correo para enviarle confirmación y recordatorios gratis (opcional: suma teléfono/WhatsApp).'}
                    </p>
                </div>
            )}
            {Boolean(form.clientPhone.trim() || selected?.whatsapp || selected?.phone) && profile?.whatsappRemindersEnabled !== false && (() => {
                const hasWaCredits = (profile?.whatsappQuota?.remaining ?? 0) > 0;
                return (
                    <label className="flex items-start gap-2 rounded-xl border px-3 py-2 text-xs cursor-pointer bg-(--bg-subtle) border-(--border)">
                        <input
                            type="checkbox"
                            checked={hasWaCredits ? form.whatsappReminderOptIn : false}
                            disabled={!hasWaCredits}
                            onChange={(e) => setForm((p) => ({ ...p, whatsappReminderOptIn: e.target.checked }))}
                            className="mt-0.5 rounded"
                        />
                        <span className="leading-snug agenda-panel-fg">
                            Enviar recordatorio automático por WhatsApp 24 h antes
                            {!hasWaCredits && (
                                <span className="block agenda-panel-muted">Sin créditos de WhatsApp disponibles este mes.</span>
                            )}
                        </span>
                    </label>
                );
            })()}
        </div>
    );
}
