'use client';

import { useEffect, useState } from 'react';
import { IconCopy, IconDownload } from '@tabler/icons-react';
import type { TicketEventView, TicketFunnelResponse } from '@simple/types';
import { PanelCard, useToast, PanelStatCard, PanelSelectField } from '@simple/ui/panel';
import { qrDataUrl } from '@/lib/dynamic-qr';
import { formatClp, formatEventDate } from '@/lib/format';
import { fetchFunnel } from '@/lib/tickets-panel-api';
import { Empty } from '../fields';

const SOURCES: Record<string, string> = { directo: 'Directo', promotor: 'Promotores', referido: 'Invitación de un amigo', correo: 'Correo' };

export function EventSummary({ event }: { event: TicketEventView }) {
    const [funnel, setFunnel] = useState<TicketFunnelResponse | null>(null);
    const [error, setError] = useState(false);
    useEffect(() => { void fetchFunnel(event.id).then(setFunnel).catch(() => setError(true)); }, [event.id]);
    const capacity = event.capacity ?? event.ticketTypes.reduce((sum, t) => sum + t.quantity * (t.admitsPerUnit ?? 1), 0);
    const steps = funnel ? [{ label: 'Visitas', value: funnel.views }, { label: 'Empezaron a comprar', value: funnel.checkoutStarts }, { label: 'Compraron', value: funnel.paidOrders }] : [];
    const top = Math.max(1, ...steps.map((s) => s.value));

    return (
        <div className="space-y-5">
            <div className="grid grid-cols-2 gap-3 max-sm:[&>:last-child]:col-span-2 sm:grid-cols-3">
                <PanelStatCard label="Entradas emitidas" value={event.ticketsSold} meta={<>de {capacity} disponibles</>} />
                <PanelStatCard label="Recaudado" value={formatClp(event.grossSales)} meta="Sin comisión de SimpleTickets" />
                <PanelStatCard label="A este ritmo" value={funnel?.forecast ? `${funnel.forecast.projectedTotal} entradas` : 'Sin datos aún'} meta={<>{funnel?.forecast ? (funnel.forecast.sellOutDate ? `Se agotaría cerca del ${formatEventDate(funnel.forecast.sellOutDate)}` : `${String(funnel.forecast.perDay).replace('.', ',')} al día en la última semana`) : 'Aparece con las primeras ventas.'}</>} />
            </div>
            <PanelCard className="space-y-4">
                <h2 className="text-xl font-semibold tracking-tight">De la visita a la compra</h2>
                {error ? <Empty>No pudimos cargar este informe.</Empty> : !funnel ? <p className="text-sm text-(--fg-muted)">Cargando…</p> : (
                    <>
                        <ul className="space-y-3">
                            {steps.map((s) => (
                                <li key={s.label}>
                                    <div className="flex justify-between text-sm"><span className="text-(--fg-secondary)">{s.label}</span><strong className="tabular-nums text-(--fg)">{s.value}</strong></div>
                                    <progress aria-label={s.label} className="simple-progress mt-1.5" value={s.value} max={top} />
                                </li>
                            ))}
                        </ul>
                        <p className="mt-1 text-sm text-(--fg-muted)">Compra {String(funnel.conversionRate).replace('.', ',')}% de quienes visitan la página.</p>
                        {funnel.bySource.length ? (
                            <div className="simple-table">
                                <table><thead><tr><th>De dónde llegan</th><th>Visitas</th><th>Compras</th><th>Recaudado</th></tr></thead>
                                    <tbody>{funnel.bySource.map((s) => <tr key={s.source}><td>{SOURCES[s.source] ?? s.source}</td><td>{s.views}</td><td>{s.paidOrders}</td><td>{formatClp(s.revenue)}</td></tr>)}</tbody></table>
                            </div>
                        ) : null}
                    </>
                )}
            </PanelCard>
            <ShareEvent event={event} />
        </div>
    );
}

function ShareEvent({ event }: { event: TicketEventView }) {
    const { toast } = useToast();
    const [origin, setOrigin] = useState('');
    const [typeId, setTypeId] = useState('');
    const [mode, setMode] = useState('completo');
    const [qr, setQr] = useState('');
    useEffect(() => setOrigin(window.location.origin), []);
    const page = `${origin}/evento/${encodeURIComponent(event.slug)}`;
    const direct = typeId ? `${page}?carrito=${typeId}:1` : page;
    const widget = `<script async src="${origin}/widget.js" data-evento="${event.slug}"${mode === 'boton' ? ' data-modo="boton" data-texto="Comprar entradas"' : ''}></script>`;
    useEffect(() => { if (origin) void qrDataUrl(direct).then(setQr); }, [origin, direct]);
    const copy = (text: string) => void navigator.clipboard.writeText(text).then(() => toast('Copiado', 'success')).catch(() => toast('No pudimos copiar. Selecciona el texto y cópialo.', 'error'));

    return (
        <PanelCard className="space-y-4">
            <h2 className="text-xl font-semibold tracking-tight">Compartir</h2>
            <div className="grid grid-cols-1 gap-5 sm:grid-cols-[1fr_auto]">
                <div className="space-y-4">
                    <PanelSelectField label="Abrir con" value={typeId} onChange={setTypeId} options={[{ value: '', label: 'La página del evento' }, ...event.ticketTypes.map((t) => ({ value: t.id, label: `${t.name} ya elegida` }))]} />
                    <CopyLine label="Enlace" value={direct} onCopy={copy} />
                    <PanelSelectField label="Vender en tu propio sitio" value={mode} onChange={setMode} options={[{ value: 'completo', label: 'Mostrar la compra completa' }, { value: 'boton', label: 'Mostrar solo un botón' }]} />
                    <CopyLine label="Código para pegar en tu sitio" value={widget} onCopy={copy} />
                </div>
                {qr ? <div className="flex flex-col items-center"><img src={qr} alt="Código QR del evento para afiches" className="h-40 w-40 rounded-xl border border-(--border) bg-white" /><a href={qr} download={`qr-${event.slug}.png`} className="simple-chip simple-chip--soft mt-2"><IconDownload size={14} />QR para afiches</a></div> : null}
            </div>
        </PanelCard>
    );
}

function CopyLine({ label, value, onCopy }: { label: string; value: string; onCopy: (value: string) => void }) {
    return (
        <div><p className="mb-1.5 block text-sm text-(--fg-muted)">{label}</p><div className="flex gap-2"><input readOnly aria-label={label} value={value} onFocus={(e) => e.target.select()} className="form-input min-w-0 font-mono" /><button type="button" aria-label={`Copiar ${label.toLowerCase()}`} className="simple-round simple-round--muted" onClick={() => onCopy(value)}><IconCopy size={15} /></button></div></div>
    );
}
