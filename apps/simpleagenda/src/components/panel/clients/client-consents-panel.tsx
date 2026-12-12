'use client';

import { useEffect, useMemo, useState } from 'react';
import {
    IconBrandWhatsapp,
    IconCheck,
    IconChevronDown,
    IconCopy,
    IconFileCertificate,
    IconLoader2,
    IconPlus,
    IconTrash,
} from '@tabler/icons-react';
import { usePanelFormatters } from '@simple/auth';
import {
    consentSignUrl,
    deleteClientConsent,
    fetchAgendaProfile,
    fetchAgendaServices,
    fetchClientConsents,
    requestClientConsent,
    type AgendaConsent,
    type AgendaService,
} from '@/lib/agenda-api';
import { buildWhatsAppClickUrl } from '@/lib/whatsapp-click';

const STATUS_LABEL: Record<AgendaConsent['status'], string> = {
    pending: 'Falta firmar',
    signed: 'Firmado',
    revoked: 'Revocado',
};

/** Consentimientos informados de un cliente: firmados al reservar o pedidos por enlace. */
export function ClientConsentsPanel({
    clientId,
    clientFirstName,
    clientPhone,
}: {
    clientId: string;
    clientFirstName: string;
    clientPhone: string | null;
}) {
    const fmt = usePanelFormatters();
    const [consents, setConsents] = useState<AgendaConsent[] | null>(null);
    const [services, setServices] = useState<AgendaService[]>([]);
    const [error, setError] = useState('');
    const [picking, setPicking] = useState(false);
    const [busyId, setBusyId] = useState<string | null>(null);
    const [expandedId, setExpandedId] = useState<string | null>(null);
    const [copiedId, setCopiedId] = useState<string | null>(null);
    const [confirmId, setConfirmId] = useState<string | null>(null);
    const [professionalName, setProfessionalName] = useState('');

    useEffect(() => {
        let active = true;
        void Promise.all([
            fetchClientConsents(clientId),
            fetchAgendaServices().catch(() => [] as AgendaService[]),
            fetchAgendaProfile().catch(() => null),
        ])
            .then(([rows, svc, profile]) => {
                if (!active) return;
                setConsents(rows);
                setServices(svc);
                setProfessionalName(profile?.displayName ?? '');
            })
            .catch(() => {
                if (active) {
                    setConsents([]);
                    setError('No pudimos cargar los consentimientos.');
                }
            });
        return () => { active = false; };
    }, [clientId]);

    const consentServices = useMemo(
        () => services.filter((service) => service.consentText?.trim() && (service.kind ?? 'appointment') === 'appointment'),
        [services],
    );

    const whatsappMessage = (consent: AgendaConsent) => {
        const link = consent.token ? consentSignUrl(consent.token) : '';
        const greeting = clientFirstName ? `Hola ${clientFirstName}` : 'Hola';
        return `${greeting}, te comparto el consentimiento informado de ${professionalName || 'tu atención'}. Puedes leerlo y firmarlo aquí: ${link}`;
    };

    const handleRequest = async (serviceId: string) => {
        setBusyId('new');
        setError('');
        const result = await requestClientConsent(clientId, { serviceId });
        setBusyId(null);
        if (!result.ok || !result.consent) {
            setError(result.error ?? 'No pudimos crear el enlace.');
            return;
        }
        setConsents((current) => [result.consent!, ...(current ?? [])]);
        setPicking(false);
        setExpandedId(result.consent.id);
    };

    const handleCopy = async (consent: AgendaConsent) => {
        if (!consent.token) return;
        try {
            await navigator.clipboard.writeText(consentSignUrl(consent.token));
            setCopiedId(consent.id);
            setTimeout(() => setCopiedId(null), 2000);
        } catch {
            setError('No pudimos copiar el enlace.');
        }
    };

    const handleDelete = async (consent: AgendaConsent) => {
        setBusyId(consent.id);
        setError('');
        const result = await deleteClientConsent(consent.id);
        setBusyId(null);
        setConfirmId(null);
        if (!result.ok) {
            setError(result.error ?? 'No pudimos actualizar el consentimiento.');
            return;
        }
        setConsents((current) => (current ?? []).flatMap((item) => {
            if (item.id !== consent.id) return [item];
            if (result.deleted) return [];
            return result.consent ? [result.consent] : [item];
        }));
    };

    return (
        <div className="mt-4 rounded-2xl border p-5" style={{ borderColor: 'var(--border)', background: 'var(--surface)' }}>
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <h2 className="flex items-center gap-1.5 text-sm font-semibold" style={{ color: 'var(--fg)' }}>
                    <IconFileCertificate size={14} /> Consentimiento informado
                </h2>
                {consentServices.length > 0 && (
                    <button
                        type="button"
                        onClick={() => setPicking((value) => !value)}
                        className="inline-flex items-center gap-1.5 border px-3 transition-colors hover:bg-(--bg-subtle) agenda-panel-btn-outline justify-center h-9 rounded-button text-sm font-medium"
                        style={{ borderColor: 'var(--border)', color: 'var(--fg-secondary)' }}
                        aria-expanded={picking}
                    >
                        <IconPlus size={12} /> Pedir firma
                    </button>
                )}
            </div>

            {picking && (
                <div className="mb-3 rounded-xl border p-3" style={{ borderColor: 'var(--border)', background: 'var(--bg-subtle)' }}>
                    <p className="mb-2 text-xs" style={{ color: 'var(--fg-muted)' }}>¿De qué servicio es el consentimiento?</p>
                    <div className="flex flex-wrap gap-2">
                        {consentServices.map((service) => (
                            <button
                                key={service.id}
                                type="button"
                                onClick={() => void handleRequest(service.id)}
                                disabled={busyId === 'new'}
                                className="rounded-full border px-3 py-1.5 text-xs font-medium transition-colors hover:bg-(--surface) disabled:opacity-60"
                                style={{ borderColor: 'var(--border)', color: 'var(--fg)' }}
                            >
                                {service.name}
                            </button>
                        ))}
                        {busyId === 'new' && <IconLoader2 size={14} className="animate-spin self-center" />}
                    </div>
                </div>
            )}

            {error && <p role="alert" className="mb-3 text-xs" style={{ color: 'var(--color-error)' }}>{error}</p>}

            {consents === null ? (
                <p className="flex items-center gap-2 text-sm" style={{ color: 'var(--fg-muted)' }}>
                    <IconLoader2 size={14} className="animate-spin" /> Cargando…
                </p>
            ) : consents.length === 0 ? (
                <p className="text-sm" style={{ color: 'var(--fg-muted)' }}>
                    {consentServices.length > 0
                        ? 'Todavía no hay consentimientos. Se firman al reservar o con «Pedir firma».'
                        : 'Para usarlo, activa «Pedir consentimiento informado» en las opciones de un servicio.'}
                </p>
            ) : (
                <ul className="flex flex-col gap-2">
                    {consents.map((consent) => {
                        const expanded = expandedId === consent.id;
                        const tone = consent.status === 'signed'
                            ? { color: 'var(--accent-ink)', background: 'var(--accent-soft)' }
                            : consent.status === 'pending'
                                ? { color: 'var(--color-warning, #b45309)', background: 'var(--color-warning-bg, #fef3c7)' }
                                : { color: 'var(--fg-muted)', background: 'var(--bg-subtle)' };
                        return (
                            <li key={consent.id} className="rounded-xl border" style={{ borderColor: 'var(--border)' }}>
                                <button
                                    type="button"
                                    onClick={() => setExpandedId(expanded ? null : consent.id)}
                                    className="flex w-full items-center gap-3 px-3 py-2.5 text-left"
                                    aria-expanded={expanded}
                                >
                                    <div className="min-w-0 flex-1">
                                        <p className="truncate text-sm font-medium" style={{ color: 'var(--fg)' }}>{consent.title}</p>
                                        <p className="text-xs" style={{ color: 'var(--fg-muted)' }}>
                                            {consent.status === 'signed' && consent.signedAt
                                                ? `Firmó ${consent.signerName ?? ''}${consent.signerRut ? ` (RUT ${consent.signerRut})` : ''} · ${fmt.dateTimeShort(consent.signedAt)}`
                                                : `Creado ${fmt.dateTimeShort(consent.createdAt)}`}
                                        </p>
                                    </div>
                                    <span className="shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold" style={tone}>
                                        {STATUS_LABEL[consent.status]}
                                    </span>
                                    <IconChevronDown size={14} className={`shrink-0 transition-transform ${expanded ? 'rotate-180' : ''}`} style={{ color: 'var(--fg-muted)' }} />
                                </button>
                                {expanded && (
                                    <div className="border-t px-3 pb-3 pt-3" style={{ borderColor: 'var(--border)' }}>
                                        {consent.status === 'pending' && consent.token && (
                                            <div className="mb-3 flex flex-wrap gap-2">
                                                <a
                                                    href={buildWhatsAppClickUrl(clientPhone, whatsappMessage(consent))}
                                                    target="_blank"
                                                    rel="noreferrer"
                                                    className="inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold"
                                                    style={{ background: 'var(--brand-whatsapp, #25d366)', color: '#fff' }}
                                                >
                                                    <IconBrandWhatsapp size={14} /> Enviar por WhatsApp
                                                </a>
                                                <button
                                                    type="button"
                                                    onClick={() => void handleCopy(consent)}
                                                    className="inline-flex items-center gap-1.5 rounded-button border px-3 py-1.5 text-xs font-medium"
                                                    style={{ borderColor: 'var(--border)', color: 'var(--fg-secondary)' }}
                                                >
                                                    {copiedId === consent.id ? <IconCheck size={13} /> : <IconCopy size={13} />}
                                                    {copiedId === consent.id ? 'Copiado' : 'Copiar enlace'}
                                                </button>
                                            </div>
                                        )}
                                        <div className="max-h-56 overflow-y-auto whitespace-pre-wrap rounded-lg p-3 text-xs leading-relaxed" style={{ background: 'var(--bg-subtle)', color: 'var(--fg-secondary)' }}>
                                            {consent.body}
                                        </div>
                                        {consent.status !== 'revoked' && (
                                            <div className="mt-3 flex items-center justify-end gap-2">
                                                {confirmId === consent.id ? (
                                                    <>
                                                        <span className="text-xs" style={{ color: 'var(--fg-muted)' }}>
                                                            {consent.status === 'pending' ? '¿Borrar el pedido? El enlace dejará de funcionar.' : '¿Marcar como revocado? Queda registrado.'}
                                                        </span>
                                                        <button
                                                            type="button"
                                                            onClick={() => void handleDelete(consent)}
                                                            disabled={busyId === consent.id}
                                                            className="rounded-button px-2.5 py-1 text-xs font-semibold"
                                                            style={{ background: 'var(--color-error-solid)', color: '#fff' }}
                                                        >
                                                            {busyId === consent.id ? <IconLoader2 size={12} className="animate-spin" /> : 'Sí'}
                                                        </button>
                                                        <button type="button" onClick={() => setConfirmId(null)} className="rounded-button px-2.5 py-1 text-xs" style={{ color: 'var(--fg-secondary)' }}>
                                                            No
                                                        </button>
                                                    </>
                                                ) : (
                                                    <button
                                                        type="button"
                                                        onClick={() => setConfirmId(consent.id)}
                                                        className="inline-flex items-center gap-1 text-xs"
                                                        style={{ color: 'var(--fg-muted)' }}
                                                    >
                                                        <IconTrash size={12} /> {consent.status === 'pending' ? 'Borrar pedido' : 'Revocar'}
                                                    </button>
                                                )}
                                            </div>
                                        )}
                                    </div>
                                )}
                            </li>
                        );
                    })}
                </ul>
            )}
        </div>
    );
}
