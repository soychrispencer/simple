'use client';

import { useEffect, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { PanelButton, PanelSwitch } from '@simple/ui/panel';
import { amountText, MoneyInput, parseAmount } from '@/components/till/money-input';
import { SettingsRow, SettingsSection } from '@/components/ui/settings-section';
import type { RestoLocation } from '@/lib/resto-api';
import { useLocationPatch } from '@/lib/use-location-patch';

type Props = { location: RestoLocation; canManage: boolean; onUpdated: (location: RestoLocation) => void };

function NumberField({ label, value, suffix, onChange, disabled }: { label: string; value: string; suffix?: string; onChange: (value: string) => void; disabled: boolean }) {
    return <label className="grid min-w-0 content-start gap-2 text-sm font-medium">{label}<span className="flex min-w-0 items-center gap-2"><input className="form-input w-20 shrink-0 tabular-nums" inputMode="numeric" maxLength={5} value={value} disabled={disabled} onChange={(event) => onChange(event.target.value.replace(/\D/g, ''))} />{suffix ? <span className="font-normal text-fg-muted">{suffix}</span> : null}</span></label>;
}

export function LoyaltySettingsCard({ location, canManage, onUpdated }: Props) {
    const { saving, patch } = useLocationPatch(location, onUpdated);
    const { loyalty } = location.settings;
    const [draft, setDraft] = useState({ kind: loyalty.kind, goal: String(loyalty.goal), earn: amountText(loyalty.earnMinor, location.currency), reward: amountText(loyalty.rewardMinor, location.currency) });
    useEffect(() => setDraft({ kind: loyalty.kind, goal: String(loyalty.goal), earn: amountText(loyalty.earnMinor, location.currency), reward: amountText(loyalty.rewardMinor, location.currency) }), [location.currency, loyalty.earnMinor, loyalty.goal, loyalty.kind, loyalty.rewardMinor]);
    const disabled = !canManage || saving;
    const next = { enabled: loyalty.enabled, kind: draft.kind, goal: Number(draft.goal), earnMinor: parseAmount(draft.earn, location.currency) ?? 0, rewardMinor: parseAmount(draft.reward, location.currency) ?? 0 };
    const valid = next.goal >= 2 && next.earnMinor > 0 && next.rewardMinor > 0;
    const dirty = JSON.stringify(next) !== JSON.stringify({ enabled: loyalty.enabled, kind: loyalty.kind, goal: loyalty.goal, earnMinor: loyalty.earnMinor, rewardMinor: loyalty.rewardMinor });
    /** Lo que devuelve el programa, para no regalar de más sin darse cuenta. */
    const spend = next.kind === 'points' ? next.goal * next.earnMinor : null;
    return (
        <SettingsSection id="fidelidad" title="Programa de fidelidad" description="Tus clientes se suman con su teléfono, sin tarjetas ni app. El premio es un descuento en su cuenta.">
            <SettingsRow title="Activar el programa" description="Aparece en el seguimiento del pedido y al cobrar." control={<PanelSwitch checked={loyalty.enabled} disabled={disabled} onChange={(enabled) => void patch({ loyalty: { ...loyalty, enabled } })} ariaLabel="Activar el programa de fidelidad" />} />
            {loyalty.enabled ? (
                <form className="mt-4 grid grid-cols-1 gap-5 rounded-2xl border border-border p-4" onSubmit={(event: FormEvent) => { event.preventDefault(); if (valid && dirty) void patch({ loyalty: next }, 'Programa guardado.'); }}>
                    <div className="ro-segment" role="tablist" aria-label="Cómo suma">
                        <button type="button" role="tab" aria-selected={draft.kind === 'visits'} disabled={disabled} onClick={() => setDraft({ ...draft, kind: 'visits' })}>Por visita</button>
                        <button type="button" role="tab" aria-selected={draft.kind === 'points'} disabled={disabled} onClick={() => setDraft({ ...draft, kind: 'points' })}>Por gasto</button>
                    </div>
                    {draft.kind === 'points' ? <div><p className="mb-2 text-sm font-medium">Un punto por cada</p><MoneyInput value={draft.earn} currency={location.currency} label="Gasto por punto" disabled={disabled} onChange={(earn) => setDraft({ ...draft, earn })} /></div> : null}
                    <NumberField label="Premio al llegar a" suffix={draft.kind === 'visits' ? 'visitas' : 'puntos'} value={draft.goal} disabled={disabled} onChange={(goal) => setDraft({ ...draft, goal })} />
                    <div><p className="mb-2 text-sm font-medium">Descuento del premio</p><MoneyInput value={draft.reward} currency={location.currency} label="Descuento del premio" disabled={disabled} onChange={(reward) => setDraft({ ...draft, reward })} /></div>
                    <p className="text-[13px] text-fg-muted">{spend && valid ? `Devuelves cerca del ${((next.rewardMinor / spend) * 100).toLocaleString('es-CL', { maximumFractionDigits: 1 })}% de lo que gastan. ` : ''}{draft.kind !== loyalty.kind ? 'Al cambiar la forma de sumar, los saldos actuales se conservan como están.' : draft.kind === 'visits' ? 'Cuenta una visita por día con compra.' : 'El despacho no suma.'}</p>
                    {dirty ? <PanelButton type="submit" variant="secondary" className="h-11 justify-self-start px-5" loading={saving} disabled={!valid || !canManage}>Guardar</PanelButton> : null}
                </form>
            ) : null}
        </SettingsSection>
    );
}

export function ReservationSettingsCard({ location, canManage, onUpdated }: Props) {
    const { saving, patch } = useLocationPatch(location, onUpdated);
    const { reservations, openingHours } = location.settings;
    const initial = { maxCovers: String(reservations.maxCovers), maxParty: String(reservations.maxParty), durationMinutes: String(reservations.durationMinutes), noticeMinutes: String(reservations.noticeMinutes), daysAhead: String(reservations.daysAhead) };
    const [draft, setDraft] = useState(initial);
    const signature = JSON.stringify(initial);
    useEffect(() => setDraft(JSON.parse(signature) as typeof initial), [signature]);
    const disabled = !canManage || saving;
    const numbers = { maxCovers: Number(draft.maxCovers), maxParty: Number(draft.maxParty), durationMinutes: Number(draft.durationMinutes), noticeMinutes: Number(draft.noticeMinutes), daysAhead: Number(draft.daysAhead) };
    const field = (key: keyof typeof draft, label: string, suffix: string) => <NumberField label={label} suffix={suffix} value={draft[key]} disabled={disabled} onChange={(value) => setDraft({ ...draft, [key]: value })} />;
    return (
        <SettingsSection id="reservas" title="Reservas y lista de espera" description={<>Tus clientes reservan sin llamar. <Link href="/panel/reservas" className="underline underline-offset-4">Ver reservas</Link></>}>
            <ul className="rp-settings-list grid">
                <li className="grid gap-4">
                    <SettingsRow title="Reservas en línea" description={openingHours ? `Tu enlace: /${location.slug}/reservar` : 'Publica primero tu horario de atención: de ahí salen las horas.'} control={<PanelSwitch checked={reservations.enabled} disabled={disabled || (!openingHours && !reservations.enabled)} onChange={(enabled) => void patch({ reservations: { ...reservations, enabled } })} ariaLabel="Reservas en línea" />} />
                    {reservations.enabled ? (
                        <form className="grid grid-cols-1 gap-5 rounded-2xl border border-border p-4 min-[1360px]:grid-cols-2" onSubmit={(event: FormEvent) => { event.preventDefault(); void patch({ reservations: { ...reservations, ...numbers } }, 'Reservas guardadas.'); }}>
                            {field('maxCovers', 'Cupo a la vez', 'personas')}
                            {field('maxParty', 'Grupo más grande', 'personas')}
                            {field('durationMinutes', 'Duración de la mesa', 'minutos')}
                            {field('noticeMinutes', 'Anticipación mínima', 'minutos')}
                            {field('daysAhead', 'Reservar hasta', 'días antes')}
                            {JSON.stringify(draft) !== signature ? <PanelButton type="submit" variant="secondary" className="h-11 self-end justify-self-start px-5" loading={saving} disabled={!canManage || Object.values(draft).includes('')}>Guardar</PanelButton> : null}
                            <div className="min-[1360px]:col-span-2"><SettingsRow title="Confirmar automáticamente" description="Si hay cupo, queda confirmada. Si lo apagas, la confirmas tú." control={<PanelSwitch checked={reservations.autoConfirm} disabled={disabled} onChange={(autoConfirm) => void patch({ reservations: { ...reservations, autoConfirm } })} ariaLabel="Confirmar automáticamente" />} /></div>
                        </form>
                    ) : null}
                </li>
                <li><SettingsRow title="Lista de espera desde el teléfono" description="Quien llega y no hay mesa se anota solo y ve cuántos van antes." control={<PanelSwitch checked={reservations.waitlist} disabled={disabled} onChange={(waitlist) => void patch({ reservations: { ...reservations, waitlist } })} ariaLabel="Lista de espera desde el teléfono" />} /></li>
            </ul>
        </SettingsSection>
    );
}

export function FeedbackSettingsCard({ location, canManage, onUpdated }: Props) {
    const { saving, patch } = useLocationPatch(location, onUpdated);
    const { feedback } = location.settings;
    const [url, setUrl] = useState(feedback.googleUrl ?? '');
    useEffect(() => setUrl(feedback.googleUrl ?? ''), [feedback.googleUrl]);
    const disabled = !canManage || saving;
    return (
        <SettingsSection id="opiniones" title="Opiniones" description="Cada cliente puede opinar una vez por pedido. Lo que escribe es privado para tu local.">
            <SettingsRow title="Pedir opinión después de comer" description="Aparece en el seguimiento cuando el pedido está entregado." control={<PanelSwitch checked={feedback.enabled} disabled={disabled} onChange={(enabled) => void patch({ feedback: { ...feedback, enabled } })} ariaLabel="Pedir opinión después de comer" />} />
            {feedback.enabled ? (
                <form className="mt-4 flex flex-wrap items-end gap-3" onSubmit={(event) => { event.preventDefault(); if (url.trim() !== (feedback.googleUrl ?? '')) void patch({ feedback: { ...feedback, googleUrl: url.trim() || null } }, 'Enlace guardado.'); }}>
                    <label className="grid min-w-0 flex-1 basis-60 gap-2 text-sm font-medium">Enlace para reseñas en Google (opcional)<input className="form-input" type="url" value={url} maxLength={500} disabled={disabled} placeholder="https://g.page/r/…/review" onChange={(event) => setUrl(event.target.value)} /></label>
                    <PanelButton type="submit" variant="secondary" className="h-11 px-5" loading={saving} disabled={disabled || url.trim() === (feedback.googleUrl ?? '')}>Guardar</PanelButton>
                    <p className="w-full text-[13px] text-fg-muted">Lo ven todos, con cualquier nota: mostrarlo solo a los contentos va contra las reglas de Google.</p>
                </form>
            ) : null}
        </SettingsSection>
    );
}
