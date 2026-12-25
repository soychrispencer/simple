'use client';

import { useCallback, useEffect, useState } from 'react';
import type { TicketGiftCardView } from '@simple/types';
import { PanelButton, PanelCard, PanelPageHeader, PanelSectionTabs, useToast, PanelTextField, PanelSwitchRow } from '@simple/ui/panel';
import { Empty, messageOf } from '@/components/panel/fields';
import { financeTabs } from '@/components/panel/panel-section-tabs';
import { formatClp } from '@/lib/format';
import { createGiftCard, fetchGiftCards, setGiftCardActive } from '@/lib/tickets-panel-api';

const SOURCE = { manual: 'Creada por ti', refund: 'Devolución', reward: 'Premio' } as const;
const BLANK = { amount: '10000', recipientName: '', recipientEmail: '', note: '', expires: '', sendEmail: true };

export default function GiftCardsPage() {
    const { toast } = useToast();
    const [cards, setCards] = useState<TicketGiftCardView[] | null>(null);
    const [form, setForm] = useState(BLANK);
    const [busy, setBusy] = useState(false);
    const set = (patch: Partial<typeof BLANK>) => setForm((prev) => ({ ...prev, ...patch }));
    const load = useCallback(() => fetchGiftCards().then(setCards).catch((err) => { setCards([]); toast(messageOf(err), 'error'); }), [toast]);
    useEffect(() => { void load(); }, [load]);
    async function create(e: React.FormEvent) {
        e.preventDefault();
        setBusy(true);
        try {
            const card = await createGiftCard({ amount: Math.round(Number(form.amount) || 0), recipientName: form.recipientName.trim() || null, recipientEmail: form.recipientEmail.trim() || null, note: form.note.trim() || null, expiresAt: form.expires ? new Date(`${form.expires}T23:59:59`).toISOString() : null, sendEmail: Boolean(form.recipientEmail.trim()) && form.sendEmail });
            setForm(BLANK);
            await load();
            toast(`Tarjeta ${card.code} creada`, 'success');
        } catch (err) {
            toast(messageOf(err), 'error');
        } finally {
            setBusy(false);
        }
    }
    async function toggle(card: TicketGiftCardView) {
        await setGiftCardActive(card.id, !card.isActive).then(load).catch((err) => toast(messageOf(err), 'error'));
    }
    return (
        <div className="space-y-5">
            <PanelPageHeader title="Finanzas" description="Saldo para comprar en cualquiera de tus eventos." />
            <PanelSectionTabs items={financeTabs} activeKey="tarjetas" ariaLabel="Secciones de finanzas" />
            <PanelCard>
                <form onSubmit={create} className="space-y-4">
                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                        <PanelTextField label="Monto" type="number" min={500} required value={form.amount} onChange={(amount) => set({ amount })} hint="Cobra tú el monto si la estás vendiendo." />
                        <PanelTextField label="Para (opcional)" value={form.recipientName} onChange={(recipientName) => set({ recipientName })} />
                        <PanelTextField label="Correo (opcional)" type="email" value={form.recipientEmail} onChange={(recipientEmail) => set({ recipientEmail })} />
                        <PanelTextField label="Mensaje (opcional)" className="sm:col-span-2" value={form.note} onChange={(note) => set({ note })} />
                        <PanelTextField label="Vence (opcional)" type="date" value={form.expires} onChange={(expires) => set({ expires })} />
                    </div>
                    {form.recipientEmail ? <PanelSwitchRow title="Enviarla por correo" checked={form.sendEmail} onChange={(sendEmail) => set({ sendEmail })} /> : null}
                    <PanelButton type="submit" variant="accent" disabled={busy}>{busy ? 'Creando…' : 'Crear tarjeta'}</PanelButton>
                </form>
            </PanelCard>
            <PanelCard>
                {!cards ? <p className="text-sm text-(--fg-muted)">Cargando…</p> : !cards.length ? <Empty>Todavía no hay tarjetas.</Empty> : (
                    <div className="simple-table"><table><thead><tr><th>Código</th><th>Para</th><th>Saldo</th><th>Origen</th><th /></tr></thead><tbody>{cards.map((c) => <tr key={c.id}><td className="font-mono font-semibold text-(--fg)">{c.code}</td><td>{c.recipientName || c.recipientEmail || 'Al portador'}</td><td className="tabular-nums">{formatClp(c.balance)} de {formatClp(c.initialAmount)}</td><td>{SOURCE[c.source]}</td><td className="text-right"><button type="button" className="simple-chip simple-chip--soft" onClick={() => void toggle(c)}>{c.isActive ? 'Pausar' : 'Activar'}</button></td></tr>)}</tbody></table></div>
                )}
            </PanelCard>
        </div>
    );
}
