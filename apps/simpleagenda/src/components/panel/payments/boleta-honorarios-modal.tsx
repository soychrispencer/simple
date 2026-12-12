'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { IconAlertTriangle, IconCheck, IconCopy, IconExternalLink, IconLoader2 } from '@tabler/icons-react';
import { formatRut } from '@simple/utils';
import { AgendaScrollModal } from '@/components/panel/agenda-scroll-modal';
import { PanelHelpTip } from '@simple/ui/panel';
import { fetchAgendaPaymentBoleta, setAgendaPaymentBoleta, type AgendaBoletaData, type AgendaPayment } from '@/lib/agenda-api';
import { boletaAmounts, formatRetentionRate, honorariosRetentionRate } from '@/lib/boleta-honorarios';
import { fmtDateMedium } from '@/lib/format';

type Props = {
    paymentId: string;
    /** «paciente», «cliente»… */
    clientLabel: string;
    onClose: () => void;
    onSaved: (payment: AgendaPayment) => void;
};

const SII_URL = 'https://www.sii.cl';

/** Monto exacto en pesos (una boleta no puede ir redondeada a miles). */
const clp = (amount: number) => new Intl.NumberFormat('es-CL', { style: 'currency', currency: 'CLP', maximumFractionDigits: 0 }).format(amount);

function CopyRow({ label, value, hint }: { label: string; value: string | null; hint?: string }) {
    const [copied, setCopied] = useState(false);
    const copy = async () => {
        if (!value) return;
        try {
            await navigator.clipboard.writeText(value);
            setCopied(true);
            window.setTimeout(() => setCopied(false), 1500);
        } catch {
            // El navegador no deja copiar: el dato igual se ve en pantalla.
        }
    };
    return (
        <div className="flex items-center gap-3 py-2.5" style={{ borderBottom: '1px solid var(--border)' }}>
            <div className="min-w-0 flex-1">
                <p className="text-[11px] font-medium uppercase tracking-wide" style={{ color: 'var(--fg-muted)' }}>{label}</p>
                <p className="text-sm break-words" style={{ color: value ? 'var(--fg)' : 'var(--fg-muted)' }}>{value || '—'}</p>
                {hint ? <p className="text-xs mt-0.5" style={{ color: 'var(--fg-muted)' }}>{hint}</p> : null}
            </div>
            {value ? (
                <button
                    type="button"
                    onClick={() => void copy()}
                    aria-label={`Copiar ${label.toLowerCase()}`}
                    title={`Copiar ${label.toLowerCase()}`}
                    className="inline-flex shrink-0 items-center gap-1 border px-2.5 transition-colors hover:bg-(--bg-subtle) agenda-panel-btn-outline justify-center h-9 rounded-button text-sm font-medium"
                    style={{ borderColor: 'var(--border)', color: copied ? 'var(--color-success, #16a34a)' : 'var(--fg-secondary)' }}
                >
                    {copied ? <IconCheck size={13} /> : <IconCopy size={13} />}
                    {copied ? 'Copiado' : 'Copiar'}
                </button>
            ) : null}
        </div>
    );
}

/**
 * Boleta de honorarios v1: los datos listos para emitirla en el SII y la marca
 * de «emitida». La conexión directa con el SII viene más adelante.
 */
export function BoletaHonorariosModal({ paymentId, clientLabel, onClose, onSaved }: Props) {
    const [data, setData] = useState<AgendaBoletaData | null>(null);
    const [loadError, setLoadError] = useState('');
    const [chargedIsNet, setChargedIsNet] = useState(false);
    const [folio, setFolio] = useState('');
    const [saving, setSaving] = useState(false);
    const [saveError, setSaveError] = useState('');

    useEffect(() => {
        let active = true;
        fetchAgendaPaymentBoleta(paymentId)
            .then((boleta) => {
                if (!active) return;
                setData(boleta);
                setFolio(boleta.number ?? '');
            })
            .catch((err) => {
                if (active) setLoadError(err instanceof Error ? err.message : 'No pudimos cargar el cobro.');
            });
        return () => { active = false; };
    }, [paymentId]);

    const rate = useMemo(() => {
        const year = new Date(data?.paidAt ?? Date.now()).getFullYear();
        return honorariosRetentionRate(year);
    }, [data?.paidAt]);
    const amounts = useMemo(() => boletaAmounts(Number(data?.amount ?? 0), rate, chargedIsNet), [data?.amount, rate, chargedIsNet]);

    const description = useMemo(() => {
        if (!data) return '';
        const service = data.serviceName ?? 'Atención profesional';
        const date = data.appointmentStartsAt ?? data.paidAt;
        return date ? `${service} del ${fmtDateMedium(date)}` : service;
    }, [data]);

    const clientRut = data?.client.rut ? formatRut(data.client.rut) : null;
    const address = data ? [data.client.address, data.client.city].filter(Boolean).join(', ') || null : null;
    const issued = Boolean(data?.issuedAt);

    const save = async (nextIssued: boolean) => {
        setSaving(true);
        setSaveError('');
        try {
            const result = await setAgendaPaymentBoleta(paymentId, { issued: nextIssued, number: nextIssued ? folio.trim() : undefined });
            if (!result.ok || !result.payment) {
                setSaveError(result.error ?? 'No pudimos guardar.');
                return;
            }
            onSaved(result.payment);
            setData((prev) => (prev ? { ...prev, issuedAt: result.payment!.boletaIssuedAt ?? null, number: result.payment!.boletaNumber ?? null } : prev));
            if (nextIssued) onClose();
        } catch (err) {
            setSaveError(err instanceof Error ? err.message : 'No pudimos guardar.');
        } finally {
            setSaving(false);
        }
    };

    const footer = data ? (
        issued ? (
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                <p className="text-sm" style={{ color: 'var(--fg-secondary)' }}>
                    Emitida el {fmtDateMedium(data.issuedAt!)}{data.number ? ` · folio ${data.number}` : ''}
                </p>
                <button
                    type="button"
                    onClick={() => void save(false)}
                    disabled={saving}
                    className="inline-flex items-center justify-center gap-2 border px-4 transition-colors hover:bg-(--bg-subtle) disabled:opacity-60 agenda-panel-btn-outline h-10 rounded-button text-sm font-medium"
                    style={{ borderColor: 'var(--border)', color: 'var(--fg-secondary)' }}
                >
                    {saving ? <IconLoader2 size={14} className="animate-spin" /> : null}
                    Marcar como no emitida
                </button>
            </div>
        ) : (
            <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
                <label className="flex-1 text-xs font-medium" style={{ color: 'var(--fg-secondary)' }}>
                    Folio de la boleta (opcional)
                    <input
                        value={folio}
                        onChange={(e) => setFolio(e.target.value)}
                        inputMode="numeric"
                        maxLength={30}
                        className="form-input mt-1"
                        placeholder="Ej: 125"
                    />
                </label>
                <button
                    type="button"
                    onClick={() => void save(true)}
                    disabled={saving || data.status !== 'paid'}
                    className="inline-flex items-center justify-center gap-2 rounded-button px-4 h-10 text-sm font-medium transition-opacity hover:opacity-90 disabled:opacity-60"
                    style={{ background: 'var(--accent)', color: 'var(--accent-contrast)' }}
                >
                    {saving ? <IconLoader2 size={14} className="animate-spin" /> : <IconCheck size={14} />}
                    Marcar como emitida
                </button>
            </div>
        )
    ) : null;

    return (
        <AgendaScrollModal
            title="Boleta de honorarios"
            titleId="boleta-honorarios-title"
            size="md"
            onClose={onClose}
            footer={footer ? <div>{saveError ? <p role="alert" className="mb-2 text-sm" style={{ color: 'var(--color-error)' }}>{saveError}</p> : null}{footer}</div> : undefined}
        >
            {loadError ? (
                <p className="text-sm" style={{ color: 'var(--color-error)' }}>{loadError}</p>
            ) : !data ? (
                <div className="flex items-center gap-2 py-8 text-sm justify-center" style={{ color: 'var(--fg-muted)' }}>
                    <IconLoader2 size={16} className="animate-spin" /> Cargando…
                </div>
            ) : (
                <div className="flex flex-col gap-4">
                    <p className="text-sm" style={{ color: 'var(--fg-secondary)' }}>
                        Emítela en el SII con tu clave tributaria{data.professionalRut ? ` (RUT ${formatRut(data.professionalRut)})` : ''}: entra a{' '}
                        <a href={SII_URL} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-0.5 font-medium underline" style={{ color: 'var(--accent-ink, var(--fg))' }}>
                            sii.cl <IconExternalLink size={12} />
                        </a>
                        {' '}› Servicios online › Boletas de honorarios electrónicas › Emitir boleta. Copia estos datos:
                    </p>

                    {!clientRut ? (
                        <div className="flex items-start gap-2 rounded-xl border p-3 text-sm" style={{ borderColor: 'var(--color-warning-border, var(--border))', background: 'var(--color-warning-subtle, var(--bg-subtle))', color: 'var(--fg)' }}>
                            <IconAlertTriangle size={16} className="mt-0.5 shrink-0" style={{ color: 'var(--color-warning, #b45309)' }} />
                            <p>
                                Falta el RUT del {clientLabel}; el SII lo pide.{' '}
                                {data.client.id ? (
                                    <Link href={`/panel/clientes/${data.client.id}`} className="font-medium underline">Agrégalo en su ficha</Link>
                                ) : 'Pídeselo y escríbelo directo en el SII.'}
                            </p>
                        </div>
                    ) : null}

                    <div>
                        <CopyRow label={`RUT del ${clientLabel}`} value={clientRut} />
                        <CopyRow label="Nombre" value={data.client.name} />
                        <CopyRow label="Domicilio" value={address} hint={address ? undefined : 'Si el SII lo pide y no lo tienes, pídeselo.'} />
                        <CopyRow label="Detalle de la prestación" value={description} />
                        <CopyRow label="Monto bruto (honorarios)" value={String(amounts.gross)} hint={clp(amounts.gross)} />
                    </div>

                    <div className="rounded-xl border p-3" style={{ borderColor: 'var(--border)', background: 'var(--bg-subtle)' }}>
                        <div className="grid grid-cols-3 gap-2 text-center">
                            <div>
                                <p className="text-[11px] uppercase tracking-wide" style={{ color: 'var(--fg-muted)' }}>Bruto</p>
                                <p className="text-sm font-semibold" style={{ color: 'var(--fg)' }}>{clp(amounts.gross)}</p>
                            </div>
                            <div>
                                <p className="text-[11px] uppercase tracking-wide" style={{ color: 'var(--fg-muted)' }}>Retención {formatRetentionRate(rate)}</p>
                                <p className="text-sm font-semibold" style={{ color: 'var(--fg)' }}>{clp(amounts.retention)}</p>
                            </div>
                            <div>
                                <p className="text-[11px] uppercase tracking-wide" style={{ color: 'var(--fg-muted)' }}>Líquido</p>
                                <p className="text-sm font-semibold" style={{ color: 'var(--fg)' }}>{clp(amounts.net)}</p>
                            </div>
                        </div>
                        <label className="mt-3 flex items-start gap-2 text-xs" style={{ color: 'var(--fg-secondary)' }}>
                            <input type="checkbox" checked={chargedIsNet} onChange={(e) => setChargedIsNet(e.target.checked)} className="mt-0.5" />
                            Lo que cobré ({clp(Number(data.amount))}) es lo que quiero recibir líquido: calcula el bruto.
                            <PanelHelpTip label="Bruto y líquido" align="end">
                                El <strong>bruto</strong> es el monto de la boleta; el <strong>líquido</strong> es lo que te queda después de la retención.
                                Si cobraste {clp(Number(data.amount))} y la boleta va por ese monto, tú pagas la retención.
                                Si marcas esta opción, la boleta sube a {clp(boletaAmounts(Number(data.amount), rate, true).gross)} para que te queden {clp(Number(data.amount))}.
                            </PanelHelpTip>
                        </label>
                        <p className="mt-2 text-xs" style={{ color: 'var(--fg-muted)' }}>
                            Si tu {clientLabel} es una persona, en el SII elige «Retención del contribuyente»: la retención la pagas tú al SII. Si es una empresa, normalmente retiene ella.
                        </p>
                    </div>
                </div>
            )}
        </AgendaScrollModal>
    );
}
