'use client';

import { useCallback, useEffect, useState } from 'react';
import type { CreateTicketCampaignInput, TicketCampaignView, TicketEventView } from '@simple/types';
import {
    PanelButton,
    PanelCard,
    PanelPageHeader,
    usePanelConfirm,
    useToast,
    PanelTextField,
    PanelAreaField,
    PanelSelectField,
} from '@simple/ui/panel';
import { Empty, messageOf } from '@/components/panel/fields';
import { NoEvents } from '@/components/panel/no-events';
import { SimpleLoading } from '@simple/ui/layout';
import { formatShortDate, plural } from '@/lib/format';
import { fetchOrganizerEvents } from '@/lib/tickets-api';
import { createCampaign, fetchCampaigns } from '@/lib/tickets-panel-api';

const AUDIENCE: Record<TicketCampaignView['audience'], string> = { all: 'Todos los asistentes', admitted: 'Quienes entraron', not_admitted: 'Quienes no han entrado', subscribers: 'Clientes que aceptaron novedades', followers: 'Tus seguidores' };

export default function CampaignsPage() {
    const { toast } = useToast();
    const { confirm } = usePanelConfirm();
    const [events, setEvents] = useState<TicketEventView[] | null>(null);
    const [campaigns, setCampaigns] = useState<TicketCampaignView[] | null>(null);
    const [form, setForm] = useState<CreateTicketCampaignInput>({ eventId: '', audience: 'all', subject: '', body: '' });
    const [busy, setBusy] = useState(false);
    const set = (patch: Partial<CreateTicketCampaignInput>) => setForm((prev) => ({ ...prev, ...patch }));
    const load = useCallback(() => fetchCampaigns().then(setCampaigns).catch((err) => { setCampaigns([]); toast(messageOf(err), 'error'); }), [toast]);
    useEffect(() => {
        void load();
        void fetchOrganizerEvents().then((list) => { const usable = list.filter((e) => e.status !== 'draft'); setEvents(usable); setForm((prev) => ({ ...prev, eventId: prev.eventId || usable[0]?.id || '' })); }).catch((err) => { setEvents([]); toast(messageOf(err), 'error'); });
    }, [load, toast]);
    async function send(e: React.FormEvent) {
        e.preventDefault();
        if (!await confirm({ title: 'Enviar mensaje', message: `Se enviará por correo a: ${AUDIENCE[form.audience].toLowerCase()}. No se puede deshacer.`, confirmLabel: 'Enviar' })) return;
        setBusy(true);
        try {
            const res = await createCampaign(form);
            toast(`Enviando a ${plural(res.recipients, 'persona')}`, 'success');
            set({ subject: '', body: '' });
            await load();
        } catch (err) {
            toast(messageOf(err), 'error');
        } finally {
            setBusy(false);
        }
    }
    if (!events) return <SimpleLoading />;
    if (events.length === 0 && !campaigns?.length) return <NoEvents title="Mensajes" detail="Publica un evento y podrás escribirles a quienes van." />;

    return (
        <div className="space-y-5">
            <PanelPageHeader title="Mensajes" description="Avisos para quienes van e invitaciones para quienes ya te compraron." />
            <PanelCard>
                {!events.length ? <Empty>Publica un evento para enviar mensajes.</Empty> : (
                    <form onSubmit={send} className="space-y-4">
                        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                            <PanelSelectField label="Evento" value={form.eventId} onChange={(eventId) => set({ eventId })} options={events.map((e) => ({ value: e.id, label: e.title }))} />
                            <PanelSelectField label="Para quién" value={form.audience} onChange={(v) => set({ audience: v as CreateTicketCampaignInput['audience'] })} options={(['all', 'not_admitted', 'admitted', 'subscribers'] as const).map((value) => ({ value, label: AUDIENCE[value] }))} hint={form.audience === 'subscribers' ? 'Personas de todos tus eventos que aceptaron recibir novedades. Pueden darse de baja en cada correo.' : undefined} />
                        </div>
                        <PanelTextField label="Asunto" required minLength={3} maxLength={160} value={form.subject} onChange={(subject) => set({ subject })} />
                        <PanelAreaField label="Mensaje" rows={7} value={form.body} onChange={(body) => set({ body })} />
                        <PanelButton type="submit" variant="accent" disabled={busy || form.body.trim().length < 10}>{busy ? 'Enviando…' : 'Enviar mensaje'}</PanelButton>
                    </form>
                )}
            </PanelCard>
            <PanelCard>
                <h2 className="mb-2 text-xl font-semibold tracking-tight">Enviados</h2>
                {!campaigns ? <p className="text-sm text-(--fg-muted)">Cargando…</p> : !campaigns.length ? <Empty>Aquí verás los mensajes y cuántas personas los recibieron.</Empty> : (
                    <div className="simple-table"><table><thead><tr><th>Mensaje</th><th>Para</th><th>Enviados</th><th>Fecha</th></tr></thead><tbody>{campaigns.map((c) => <tr key={c.id}><td><span className="font-medium text-(--fg)">{c.subject}</span><br />{c.eventTitle}</td><td>{AUDIENCE[c.audience]}</td><td>{c.sent} de {c.recipients}{c.failed ? `, ${c.failed} con error` : ''}{c.skipped ? `, ${c.skipped} omitidos` : ''}</td><td>{formatShortDate(c.createdAt)}</td></tr>)}</tbody></table></div>
                )}
            </PanelCard>
        </div>
    );
}
