'use client';

import { useCallback, useEffect, useState } from 'react';
import { IconTrash } from '@tabler/icons-react';
import { SimpleLoading, SimpleMenu } from '@simple/ui/layout';
import { PanelMiNegocioShell, PanelSelectField, PanelTextField, usePanelConfirm, useToast } from '@simple/ui/panel';
import {
    TICKET_STAFF_ROLE_OPTIONS,
    type TicketEventView,
    type TicketStaffMemberView,
    type TicketStaffRole,
} from '@simple/types';
import { businessTabs } from '@/components/panel/panel-section-tabs';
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
        <PanelMiNegocioShell tabs={businessTabs} activeKey="equipo" description="Cada persona entra con su cuenta Simple y ve solo lo que le corresponde.">
            <div className="grid grid-cols-[minmax(0,1fr)] gap-4">
                {loading && !members.length ? <SimpleLoading label="Cargando tu equipo" /> : (
                    <ul className="simple-card px-5 py-2">
                        {members.map((m) => (
                            <li key={m.id} className="simple-row">
                                <span className="simple-row__icon" aria-hidden>{m.name.charAt(0)}</span>
                                <div className="min-w-0 flex-1">
                                    <p className="simple-row__title">{m.name}</p>
                                    <p className="simple-row__detail">{m.email}</p>
                                    <p className="simple-row__detail">{m.source === 'workspace_owner' ? 'Titular' : ROLE_LABEL[m.ticketRole] ?? m.ticketRole}, {m.eventTitle ?? 'todos los eventos'}</p>
                                </div>
                                {m.source === 'workspace_owner' ? null : <SimpleMenu label={`Opciones de ${m.name}`} items={[{ label: 'Quitar del equipo', icon: <IconTrash size={20} />, onSelect: () => void handleRemove(m) }]} />}
                            </li>
                        ))}
                    </ul>
                )}
                <form onSubmit={handleAssign} className="simple-card grid gap-5 p-6">
                    <h2 className="text-xl font-semibold tracking-tight">Sumar a alguien</h2>
                    <div className="grid gap-4 sm:grid-cols-3">
                        <PanelTextField label="Correo de su cuenta Simple" type="email" required value={email} onChange={setEmail} placeholder="nombre@correo.cl" />
                        <PanelSelectField label="Qué hace" value={role} onChange={(v) => setRole(v as TicketStaffRole)} options={TICKET_STAFF_ROLE_OPTIONS} />
                        <PanelSelectField label="En qué eventos" value={eventId} onChange={setEventId} options={[{ value: '', label: 'Todos' }, ...events.map((ev) => ({ value: ev.id, label: ev.title }))]} />
                    </div>
                    <p className="text-(--fg-muted)">{TICKET_STAFF_ROLE_OPTIONS.find((o) => o.value === role)?.description}</p>
                    <div><button type="submit" className="simple-chip simple-chip--ink" disabled={saving}>{saving ? 'Guardando' : 'Sumar al equipo'}</button></div>
                </form>
            </div>
        </PanelMiNegocioShell>
    );
}
