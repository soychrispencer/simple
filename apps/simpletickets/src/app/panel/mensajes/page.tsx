'use client';

import { useCallback, useEffect, useState } from 'react';
import { IconPlus } from '@tabler/icons-react';
import type { CreateTicketCampaignInput, TicketCampaignView, TicketEventView } from '@simple/types';
import {
    PanelButton,
    PanelCard,
    PanelEmptyState,
    PanelPageHeader,
    PanelScrollModal,
    usePanelConfirm,
    useToast,
    PanelTextField,
    PanelAreaField,
    PanelSelectField,
} from '@simple/ui/panel';
import { messageOf } from '@/components/panel/fields';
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
    const [writing, setWriting] = useState(false);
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
            setWriting(false);
            await load();
        } catch (err) {
            toast(messageOf(err), 'error');
        } finally {
            setBusy(false);
        }
    }
    if (!events || !campaigns) return <SimpleLoading />;
    if (events.length === 0 && !campaigns.length) return <NoEvents title="Mensajes" detail="Publica un evento y podrás escribirles a quienes van." />;

    const canWrite = events.length > 0;

    return (
        <div>
            <PanelPageHeader title="Mensajes" actions={canWrite && campaigns.length > 0 ? <button type="button" className="simple-chip simple-chip--ink" onClick={() => setWriting(true)}><IconPlus size={18} aria-hidden /> Nuevo mensaje</button> : undefined} />
            {campaigns.length === 0 ? (
                <PanelCard><PanelEmptyState title="Aún no envías mensajes" description="Avisa un cambio a quienes van o invita a quienes ya te compraron." action={<button type="button" className="simple-chip simple-chip--ink" onClick={() => setWriting(true)}>Escribir mensaje</button>} /></PanelCard>
            ) : (
                <ul className="simple-card px-5 py-2" aria-label="Mensajes enviados">
                    {campaigns.map((c) => (
                        <li key={c.id} className="simple-row">
                            <span className="min-w-0 flex-1">
                                <span className="simple-row__title">{c.subject}</span>
                                <span className="simple-row__detail">{AUDIENCE[c.audience]}, {c.eventTitle}</span>
                                {c.failed || c.skipped ? <span className="simple-row__detail">{[c.failed ? `${c.failed} con error` : null, c.skipped ? `${c.skipped} sin enviar` : null].filter(Boolean).join(', ')}</span> : null}
                            </span>
                            <span className="shrink-0 text-right">
                                <span className="block font-semibold tabular-nums">{c.sent} de {c.recipients}</span>
                                <span className="block text-sm text-(--fg-muted)">{formatShortDate(c.createdAt)}</span>
                            </span>
                        </li>
                    ))}
                </ul>
            )}
            {writing ? (
                <PanelScrollModal title="Nuevo mensaje" onClose={() => setWriting(false)}>
                    <form onSubmit={send} className="grid gap-4">
                        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                            <PanelSelectField label="Evento" value={form.eventId} onChange={(eventId) => set({ eventId })} options={events.map((e) => ({ value: e.id, label: e.title }))} />
                            <PanelSelectField label="Para quién" value={form.audience} onChange={(v) => set({ audience: v as CreateTicketCampaignInput['audience'] })} options={(['all', 'not_admitted', 'admitted', 'subscribers'] as const).map((value) => ({ value, label: AUDIENCE[value] }))} hint={form.audience === 'subscribers' ? 'Personas de todos tus eventos que aceptaron recibir novedades. Pueden darse de baja en cada correo.' : undefined} />
                        </div>
                        <PanelTextField label="Asunto" required minLength={3} maxLength={160} value={form.subject} onChange={(subject) => set({ subject })} />
                        <PanelAreaField label="Mensaje" rows={7} value={form.body} onChange={(body) => set({ body })} />
                        <PanelButton type="submit" variant="primary" loading={busy} disabled={form.body.trim().length < 10}>Enviar mensaje</PanelButton>
                    </form>
                </PanelScrollModal>
            ) : null}
        </div>
    );
}
