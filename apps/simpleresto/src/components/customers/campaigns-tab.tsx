'use client';

import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { IconBan, IconMail, IconPlus } from '@tabler/icons-react';
import { FormError, PanelButton, PanelField, PanelNotice, PanelScrollModal, usePanelConfirm, useToast } from '@simple/ui/panel';
import { Empty, Loading, useLoad } from '@/components/customers/promotions-tabs';
import { FieldControl } from '@/components/ui/field-control';
import { RowMenu } from '@/components/ui/row-menu';
import { customersApi, type CampaignBoard, type CampaignSegment, type RestoCampaign, type RestoCoupon } from '@/lib/customers-api';
import type { RestoLocation } from '@/lib/resto-api';
import { useIdempotentKey } from '@/lib/use-idempotent-key';

type Props = { location: RestoLocation; money: (amountMinor: number) => string };

const SEGMENTS: Array<{ id: CampaignSegment; label: string; hint: string }> = [
    { id: 'all', label: 'Todos', hint: 'Quienes aceptan promociones' },
    { id: 'inactive', label: 'Hace tiempo que no vienen', hint: 'Más de 30 días sin pedir' },
    { id: 'once', label: 'Vinieron una vez', hint: 'Para que vuelvan' },
    { id: 'frequent', label: 'Frecuentes', hint: '3 o más pedidos en 90 días' },
];
const STATUS: Record<RestoCampaign['status'], { label: string; tone?: string }> = {
    scheduled: { label: 'Programada', tone: 'info' }, sending: { label: 'Enviando', tone: 'accent' }, sent: { label: 'Enviada', tone: 'success' }, cancelled: { label: 'Cancelada' },
};
const people = (count: number) => `${count} ${count === 1 ? 'persona' : 'personas'}`;

export function CampaignsTab({ location, money }: Props) {
    const { toast } = useToast();
    const { confirm } = usePanelConfirm();
    const fetcher = useCallback(() => customersApi.campaigns(location.id), [location.id]);
    const { data, error, load } = useLoad<CampaignBoard>(fetcher);
    const [creating, setCreating] = useState(false);
    const sending = data?.items.some((item) => item.status === 'sending') ?? false;
    useEffect(() => {
        if (!sending) return;
        const timer = window.setInterval(() => { if (!document.hidden) void load(); }, 10_000);
        return () => window.clearInterval(timer);
    }, [load, sending]);

    async function cancel(item: RestoCampaign) {
        const pending = item.recipients - item.sent - item.failed;
        if (!await confirm({ title: '¿Cancelar esta campaña?', message: item.sent > 0 ? `Ya salieron ${item.sent} correos. Los ${pending} que faltan no se envían.` : 'No se envía a nadie.', confirmLabel: 'Cancelar campaña', cancelLabel: 'Volver', tone: 'danger' })) return;
        const result = await customersApi.cancelCampaign(location.id, item.id);
        toast(result.ok ? 'Campaña cancelada.' : result.error.message, result.ok ? 'success' : 'error');
        void load();
    }

    if (!data) return <Loading error={error} onRetry={() => void load()} />;
    const { audiences } = data;
    const modal = creating ? <CampaignModal location={location} audiences={audiences} onClose={() => setCreating(false)} onSaved={(item) => { setCreating(false); void load(); toast(item.status === 'scheduled' ? 'Campaña programada.' : `Enviando a ${people(item.recipients)}.`, 'success'); }} /> : null;
    const missing = audiences.withoutEmail > 0 ? <p className="text-[13px] text-fg-muted">{people(audiences.withoutEmail)} {audiences.withoutEmail === 1 ? 'acepta' : 'aceptan'} promociones, pero no {audiences.withoutEmail === 1 ? 'tiene' : 'tienen'} correo. Agrégalo en su ficha.</p> : null;
    if (data.items.length === 0) return <><Empty icon={IconMail} title="Recuérdales que existes" text="Escribe a quienes aceptaron promociones, con un cupón si quieres, y mira cuántos volvieron." action="Crear campaña" onAction={() => setCreating(true)} /><div className="mt-4 text-center">{missing}</div>{modal}</>;
    const when = new Intl.DateTimeFormat('es-CL', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: location.timezone });
    return (
        <div className="mt-6 grid grid-cols-1 gap-4">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                <PanelButton variant="primary" className="h-11 px-4" onClick={() => setCreating(true)}><IconPlus size={18} /> Crear campaña</PanelButton>
                {missing}
            </div>
            <ul className="rp-surface rp-list">
                {data.items.map((item) => (
                    <li key={item.id} className="rp-row flex-row! items-center gap-4 px-4 py-4">
                        <div className="min-w-0 flex-1">
                            <p className="flex items-center gap-2"><span className="truncate text-sm font-semibold">{item.subject}</span><span className="ro-status shrink-0" data-tone={STATUS[item.status].tone}>{STATUS[item.status].label}</span></p>
                            <p className="mt-0.5 text-[13px] text-fg-muted">{[SEGMENTS.find((segment) => segment.id === item.segment)!.label, when.format(new Date(item.sendAt)), item.couponCode ? `cupón ${item.couponCode}` : null].filter(Boolean).join(' · ')}</p>
                            <p className="mt-1 text-[13px] text-fg-secondary">{summary(item, money)}</p>
                        </div>
                        <RowMenu label={`Más acciones de ${item.subject}`} disabled={item.status !== 'scheduled' && item.status !== 'sending'} items={[{ label: 'Cancelar campaña', icon: <IconBan size={16} stroke={1.8} />, tone: 'danger', onSelect: () => void cancel(item) }]} />
                    </li>
                ))}
            </ul>
            <p className="text-[13px] text-fg-muted">“Volvieron” cuenta a quienes pidieron en los 14 días siguientes al correo.</p>
            {modal}
        </div>
    );
}

function summary(item: RestoCampaign, money: Props['money']): string {
    if (item.status === 'scheduled') return `Para ${people(item.recipients)}`;
    if (item.sent === 0) return item.status === 'cancelled' ? 'No se envió a nadie' : item.failed > 0 ? `No se pudo enviar a ${people(item.failed)}` : `Para ${people(item.recipients)}`;
    return [
        item.status === 'sending' ? `${item.sent} de ${item.recipients} enviados` : `${item.sent} ${item.sent === 1 ? 'enviado' : 'enviados'}`,
        item.returned > 0 ? `${item.returned} ${item.returned === 1 ? 'volvió' : 'volvieron'} y ${item.returned === 1 ? 'pagó' : 'pagaron'} ${money(item.returnedMinor)}` : null,
        item.unsubscribed > 0 ? `${item.unsubscribed} ${item.unsubscribed === 1 ? 'se dio' : 'se dieron'} de baja` : null,
        item.failed > 0 ? `${item.failed} sin entregar` : null,
    ].filter(Boolean).join(' · ');
}

function CampaignModal({ location, audiences, onClose, onSaved }: { location: RestoLocation; audiences: CampaignBoard['audiences']; onClose: () => void; onSaved: (item: RestoCampaign) => void }) {
    const { toast } = useToast();
    const { confirm } = usePanelConfirm();
    const { keyFor } = useIdempotentKey('campaign');
    const [segment, setSegment] = useState<CampaignSegment>('all');
    const [subject, setSubject] = useState('');
    const [body, setBody] = useState('');
    const [couponId, setCouponId] = useState('');
    const [coupons, setCoupons] = useState<RestoCoupon[]>([]);
    const [later, setLater] = useState(false);
    const [sendAt, setSendAt] = useState('');
    const [busy, setBusy] = useState<'send' | 'test' | null>(null);
    const [errors, setErrors] = useState<Record<string, string>>({});
    useEffect(() => {
        void customersApi.coupons(location.id).then((result) => { if (result.ok) setCoupons(result.data.filter((coupon) => coupon.active && (coupon.maxUses === null || coupon.usedCount < coupon.maxUses))); });
    }, [location.id]);
    const count = audiences.segments[segment];
    const coupon = coupons.find((item) => item.id === couponId);
    const content = { subject: subject.trim(), body: body.trim(), couponId: couponId || null };

    function valid(): boolean {
        const next: Record<string, string> = {};
        if (content.subject.length < 3) next.subject = 'Escribe el asunto.';
        if (content.body.length < 10) next.body = 'Escribe el mensaje.';
        setErrors(next);
        return Object.keys(next).length === 0;
    }
    async function test() {
        if (busy || !valid()) return;
        setBusy('test');
        const result = await customersApi.testCampaign(location.id, content);
        setBusy(null);
        if (result.ok) toast('Te enviamos la prueba a tu correo.', 'success');
        else setErrors(result.error.details?.fieldErrors ?? { form: result.error.message });
    }
    async function submit(event: FormEvent) {
        event.preventDefault();
        if (busy || !valid()) return;
        if (later && !sendAt) return setErrors({ sendAt: 'Elige cuándo se envía.' });
        if (!later && !await confirm({ title: `¿Enviar a ${people(count)}?`, message: 'El correo sale ahora y no se puede deshacer.', confirmLabel: 'Enviar' })) return;
        setBusy('send');
        const input = { ...content, segment, sendAt: later ? sendAt : null };
        const result = await customersApi.createCampaign(location.id, input, keyFor(input));
        setBusy(null);
        if (result.ok) onSaved(result.data);
        else setErrors(result.error.details?.fieldErrors ?? { form: result.error.message });
    }
    return (
        <PanelScrollModal open onClose={() => (busy ? undefined : onClose())} title="Nueva campaña" size="lg">
            <form onSubmit={submit} noValidate className="grid grid-cols-1 gap-6">
                <div>
                    <p className="mb-2 text-sm font-medium" id="campaign-segment">Para quién</p>
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2" role="radiogroup" aria-labelledby="campaign-segment">
                        {SEGMENTS.map((item) => (
                            <button key={item.id} type="button" role="radio" aria-checked={segment === item.id} data-active={segment === item.id} disabled={Boolean(busy)} className="rp-stat rp-stat-interactive flex! items-center gap-3 text-left" onClick={() => setSegment(item.id)}>
                                <span className="min-w-0 flex-1"><span className="block text-sm font-semibold">{item.label}</span><span className="block text-[13px] text-fg-muted">{item.hint}</span></span>
                                <span className="font-display text-xl font-semibold tabular-nums">{audiences.segments[item.id]}</span>
                            </button>
                        ))}
                    </div>
                    {audiences.resting > 0 ? <p className="mt-2 text-[13px] text-fg-muted">No contamos a {people(audiences.resting)} con otra campaña en camino o de los últimos 3 días.</p> : null}
                </div>
                <PanelField label="Asunto" required><FieldControl error={errors.subject}><input className="form-input" value={subject} maxLength={90} placeholder="Este viernes, el postre va por nosotros" onChange={(event) => setSubject(event.target.value)} aria-invalid={Boolean(errors.subject)} /></FieldControl></PanelField>
                <PanelField label="Mensaje" required><FieldControl error={errors.body}><textarea className="form-input min-h-36 py-3" value={body} maxLength={1500} placeholder="El correo empieza con “Hola” y el nombre de cada persona. Tú escribe el resto." onChange={(event) => setBody(event.target.value)} aria-invalid={Boolean(errors.body)} /></FieldControl></PanelField>
                <PanelField label="Cupón (opcional)"><FieldControl error={errors.couponId}><select className="form-input" value={couponId} onChange={(event) => setCouponId(event.target.value)}>
                    <option value="">Sin cupón</option>
                    {coupons.map((item) => <option key={item.id} value={item.id}>{item.code}{item.endsOn ? ` · hasta el ${item.endsOn.split('-').reverse().join('/')}` : ''}</option>)}
                </select></FieldControl></PanelField>
                <div>
                    <div className="ro-segment" role="tablist" aria-label="Cuándo se envía">
                        <button type="button" role="tab" aria-selected={!later} onClick={() => setLater(false)}>Enviar ahora</button>
                        <button type="button" role="tab" aria-selected={later} onClick={() => setLater(true)}>Programar</button>
                    </div>
                    {later ? <input type="datetime-local" className="form-input mt-3 max-w-xs" value={sendAt} aria-label="Fecha y hora de envío" aria-invalid={Boolean(errors.sendAt)} onChange={(event) => setSendAt(event.target.value)} /> : null}
                    {errors.sendAt ? <FormError className="mt-1.5">{errors.sendAt}</FormError> : null}
                </div>
                <section aria-label="Vista previa del correo" className="rp-surface px-5 py-5">
                    <p className="text-[13px] font-semibold text-fg-secondary">{location.name}</p>
                    <p className="mt-2 font-display text-xl font-semibold tracking-tight break-words">{subject.trim() || 'Tu asunto'}</p>
                    <p className="mt-3 text-[15px]">Hola Ana,</p>
                    <p className="mt-2 whitespace-pre-line break-words text-[15px] text-fg-secondary">{body.trim() || 'Tu mensaje aparece aquí.'}</p>
                    {coupon ? <p className="mt-4 rounded-xl border-2 border-dashed border-(--accent) py-3 text-center font-mono text-lg font-semibold tracking-wide">{coupon.code}</p> : null}
                    <p className="mt-4 text-xs text-fg-muted">Incluye un botón a tu carta y un enlace para darse de baja.</p>
                </section>
                {errors.form ? <PanelNotice tone="error">{errors.form}</PanelNotice> : null}
                {count === 0 ? <PanelNotice tone="neutral">No hay nadie en este grupo con correo y promociones aceptadas.</PanelNotice> : count > audiences.remaining ? <PanelNotice tone="warning">Te quedan {audiences.remaining} correos este mes. Elige un grupo más pequeño.</PanelNotice> : null}
                <div className="grid gap-2 sm:grid-cols-[auto_1fr]">
                    <PanelButton type="button" variant="secondary" className="h-12 px-5" loading={busy === 'test'} disabled={Boolean(busy)} onClick={() => void test()}>Enviarme una prueba</PanelButton>
                    <PanelButton type="submit" variant="primary" className="h-12" loading={busy === 'send'} disabled={Boolean(busy) || count === 0 || count > audiences.remaining}>{later ? `Programar para ${people(count)}` : `Enviar a ${people(count)}`}</PanelButton>
                </div>
            </form>
        </PanelScrollModal>
    );
}
