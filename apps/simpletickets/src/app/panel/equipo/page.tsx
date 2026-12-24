'use client';

import { useCallback, useEffect, useState } from 'react';
import { IconShieldCheck, IconTrash, IconUserPlus } from '@tabler/icons-react';
import {
    TICKET_STAFF_ROLE_OPTIONS,
    type TicketEventView,
    type TicketStaffMemberView,
    type TicketStaffRole,
} from '@simple/types';
import { PanelButton, PanelCard, PanelSelect, usePanelConfirm, useToast } from '@simple/ui/panel';
import { TicketsSettingsShell } from '@/components/panel/tickets-settings-shell';
import {
    assignTicketStaff,
    fetchOrganizerEvents,
    fetchTicketStaff,
    removeTicketStaff,
} from '@/lib/tickets-api';

const ROLE_LABEL = Object.fromEntries(TICKET_STAFF_ROLE_OPTIONS.map((o) => [o.value, o.label])) as Record<TicketStaffRole, string>;

export default function OrganizerTeamPage() {
    const { toast } = useToast();
    const { confirm } = usePanelConfirm();
    const [members, setMembers] = useState<TicketStaffMemberView[]>([]);
    const [events, setEvents] = useState<TicketEventView[]>([]);
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);

    const [email, setEmail] = useState('');
    const [role, setRole] = useState<TicketStaffRole>('access');
    const [eventId, setEventId] = useState('');

    const load = useCallback(async () => {
        setLoading(true);
        try {
            const [memberList, eventList] = await Promise.all([
                fetchTicketStaff(),
                fetchOrganizerEvents(),
            ]);
            setMembers(memberList);
            setEvents(eventList);
        } catch (err) {
            toast(err instanceof Error ? err.message : 'Error cargando equipo', 'error');
        } finally {
            setLoading(false);
        }
    }, [toast]);

    useEffect(() => {
        void load();
    }, [load]);

    async function handleAssign(e: React.FormEvent) {
        e.preventDefault();
        if (!email.trim()) return;
        setSaving(true);
        try {
            await assignTicketStaff({
                email: email.trim(),
                role,
                eventId: eventId || null,
            });
            setEmail('');
            toast('Integrante asignado al equipo', 'success');
            await load();
        } catch (err) {
            toast(err instanceof Error ? err.message : 'No se pudo asignar el integrante', 'error');
        } finally {
            setSaving(false);
        }
    }

    async function handleRemove(member: TicketStaffMemberView) {
        const ok = await confirm({
            title: `Quitar a ${member.name}`,
            message: 'Perderá el acceso a este rol dentro de SimpleTickets.',
            confirmLabel: 'Quitar acceso',
            tone: 'danger',
        });
        if (!ok) return;
        try {
            await removeTicketStaff(member.id);
            toast('Permiso removido', 'success');
            await load();
        } catch (err) {
            toast(err instanceof Error ? err.message : 'No pudimos quitar el permiso', 'error');
        }
    }

    return (
        <TicketsSettingsShell
            activeKey="equipo"
            description="Asigna roles específicos para producción, finanzas, marketing o validación QR en puerta."
        >
            <div className="space-y-6">

            <PanelCard className="p-5">
                <form onSubmit={handleAssign} className="space-y-4">
                    <div className="flex items-center gap-2 text-sm font-semibold text-(--fg)">
                        <IconUserPlus size={16} className="text-(--accent)" />
                        <span>Asignar colaborador</span>
                    </div>
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                        <div>
                            <label htmlFor="tickets-equipo-correo-de-cuenta-simple" className="mb-1 block text-xs font-medium text-(--fg-secondary)">Correo de cuenta Simple *</label>
                            <input id="tickets-equipo-correo-de-cuenta-simple"
                                type="email"
                                required
                                value={email}
                                onChange={(e) => setEmail(e.target.value)}
                                placeholder="puerta@productora.cl"
                                className="form-input h-10 w-full rounded-button border border-(--border) bg-(--bg-subtle) px-3 text-sm"
                            />
                        </div>
                        <div>
                            <label className="mb-1 block text-xs font-medium text-(--fg-secondary)">Rol en SimpleTickets</label>
                            <PanelSelect
                                value={role}
                                onChange={(e) => setRole(e.target.value as TicketStaffRole)}
                            >
                                {TICKET_STAFF_ROLE_OPTIONS.map((opt) => (
                                    <option key={opt.value} value={opt.value}>{opt.label}</option>
                                ))}
                            </PanelSelect>
                        </div>
                        <div>
                            <label className="mb-1 block text-xs font-medium text-(--fg-secondary)">Alcance de eventos</label>
                            <PanelSelect
                                value={eventId}
                                onChange={(e) => setEventId(e.target.value)}
                            >
                                <option value="">Todos los eventos del espacio</option>
                                {events.map((ev) => (
                                    <option key={ev.id} value={ev.id}>{ev.title}</option>
                                ))}
                            </PanelSelect>
                        </div>
                    </div>
                    <p className="text-xs text-(--fg-muted)">
                        {TICKET_STAFF_ROLE_OPTIONS.find((o) => o.value === role)?.description}
                    </p>
                    <div>
                        <PanelButton type="submit" disabled={saving}>
                            {saving ? 'Guardando…' : 'Asignar permiso'}
                        </PanelButton>
                    </div>
                </form>
            </PanelCard>

            <PanelCard className="overflow-hidden">
                {loading ? (
                    <div className="p-8 text-center text-sm text-(--fg-muted)">Cargando equipo…</div>
                ) : (
                    <div className="overflow-x-auto">
                        <table className="table-stack w-full text-left text-sm">
                            <thead className="border-b border-(--border) bg-(--bg-subtle) text-xs font-semibold text-(--fg-muted)">
                                <tr>
                                    <th className="px-4 py-3">Persona</th>
                                    <th className="px-4 py-3">Rol</th>
                                    <th className="px-4 py-3">Alcance</th>
                                    <th className="px-4 py-3 text-right">Acciones</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-(--border)">
                                {members.map((m) => (
                                    <tr key={m.id}>
                                        <td data-label="Persona" className="px-4 py-3">
                                            <p className="font-medium text-(--fg)">{m.name}</p>
                                            <p className="text-xs text-(--fg-muted)">{m.email}</p>
                                        </td>
                                        <td data-label="Rol" className="px-4 py-3">
                                            <span className="inline-flex items-center gap-1 rounded-full border border-(--accent-border) bg-(--accent-soft) px-2.5 py-0.5 text-xs font-semibold text-(--accent)">
                                                <IconShieldCheck size={12} />
                                                {ROLE_LABEL[m.ticketRole] ?? m.ticketRole}
                                            </span>
                                        </td>
                                        <td data-label="Alcance" className="px-4 py-3 text-xs text-(--fg-secondary)">
                                            {m.eventTitle ?? 'Todos los eventos'}
                                        </td>
                                        <td data-label="Acciones" className="px-4 py-3 text-right">
                                            {m.source === 'workspace_owner' ? (
                                                <span className="text-xs text-(--fg-muted)">Titular del espacio</span>
                                            ) : (
                                                <PanelButton ariaLabel="Quitar del equipo" variant="danger" size="sm" onClick={() => void handleRemove(m)}>
                                                    <IconTrash size={14} />
                                                </PanelButton>
                                            )}
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                )}
            </PanelCard>
            </div>
        </TicketsSettingsShell>
    );
}
