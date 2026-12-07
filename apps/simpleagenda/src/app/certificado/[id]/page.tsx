'use client';

import { useEffect, useMemo, useState } from 'react';
import { useParams } from 'next/navigation';
import { IconAlertCircle, IconLoader2, IconPrinter } from '@tabler/icons-react';
import { fetchAppointmentCertificate, saveAgendaProfile, type AgendaCertificate } from '@/lib/agenda-api';
import { formatRut, validateRut } from '@simple/utils';

function formatInZone(iso: string, timezone: string, options: Intl.DateTimeFormatOptions): string {
    try {
        return new Intl.DateTimeFormat('es-CL', { timeZone: timezone, ...options }).format(new Date(iso));
    } catch {
        return new Intl.DateTimeFormat('es-CL', options).format(new Date(iso));
    }
}

function todayInput(): string {
    const now = new Date();
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

function formatIssueDate(value: string): string {
    const [y, m, d] = value.split('-').map(Number);
    if (!y || !m || !d) return '';
    return new Intl.DateTimeFormat('es-CL', { day: 'numeric', month: 'long', year: 'numeric' }).format(new Date(y, m - 1, d));
}

/** Certificado de atención imprimible (o guardable como PDF desde el navegador). */
export default function CertificatePage() {
    const params = useParams<{ id: string }>();
    const appointmentId = params?.id ?? '';
    const [data, setData] = useState<AgendaCertificate | null>(null);
    const [error, setError] = useState('');
    const [loading, setLoading] = useState(true);

    const [clientRut, setClientRut] = useState('');
    const [professionalRut, setProfessionalRut] = useState('');
    const [notes, setNotes] = useState('');
    const [issueDate, setIssueDate] = useState(todayInput);
    const [savedRut, setSavedRut] = useState('');
    const [rutNotice, setRutNotice] = useState('');

    /** Tu RUT se guarda para los próximos certificados y comprobantes. */
    const saveProfessionalRut = async () => {
        const value = professionalRut.trim();
        if (!value || value === savedRut) return;
        if (!validateRut(formatRut(value))) {
            setRutNotice('Revisa tu RUT: no parece válido.');
            return;
        }
        const result = await saveAgendaProfile({ professionalRut: value })
            .catch((err: unknown) => ({ ok: false as const, profile: undefined, error: err instanceof Error ? err.message : undefined }));
        if (result.ok) {
            const stored = result.profile?.professionalRut ?? formatRut(value).toUpperCase();
            setSavedRut(stored);
            setProfessionalRut(stored);
            setRutNotice('Guardamos tu RUT para los próximos documentos.');
        } else {
            setRutNotice(result.error ?? 'No se pudo guardar tu RUT.');
        }
    };

    useEffect(() => {
        if (!appointmentId) return;
        let active = true;
        void fetchAppointmentCertificate(appointmentId).then((certificate) => {
            if (!active) return;
            setData(certificate);
            setClientRut(certificate.clientRut ?? '');
            setProfessionalRut(certificate.professional.rut ?? '');
            setSavedRut(certificate.professional.rut ?? '');
            setLoading(false);
        }).catch((err: unknown) => {
            if (!active) return;
            const message = err instanceof Error ? err.message : '';
            setError(/autenticado|401/i.test(message)
                ? 'Inicia sesión en SimpleAgenda para ver este certificado.'
                : message || 'No pudimos cargar el certificado.');
            setLoading(false);
        });
        return () => { active = false; };
    }, [appointmentId]);

    const text = useMemo(() => {
        if (!data) return null;
        const tz = data.professional.timezone || 'America/Santiago';
        const day = formatInZone(data.startsAt, tz, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
        const from = formatInZone(data.startsAt, tz, { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
        const to = formatInZone(data.endsAt, tz, { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
        const modality = data.modality === 'presential'
            ? `de forma presencial${data.location ? ` en ${data.location}` : ''}`
            : 'por videollamada';
        return { day, from, to, modality };
    }, [data]);

    if (loading) {
        return (
            <div className="min-h-screen flex items-center justify-center p-6" style={{ background: 'var(--bg)' }}>
                <IconLoader2 size={28} className="animate-spin" style={{ color: 'var(--fg-muted)' }} />
            </div>
        );
    }

    if (!data || !text) {
        return (
            <div className="min-h-screen flex items-center justify-center p-6" style={{ background: 'var(--bg)' }}>
                <div className="text-center max-w-sm">
                    <IconAlertCircle size={44} className="mx-auto mb-4" style={{ color: 'var(--color-error)' }} />
                    <h1 className="text-xl font-semibold mb-2" style={{ color: 'var(--fg)' }}>No se pudo abrir el certificado</h1>
                    <p className="text-sm" style={{ color: 'var(--fg-muted)' }}>{error}</p>
                    {/Inicia sesión/.test(error) && (
                        <a href="/panel" className="mt-5 inline-block rounded-xl px-4 py-2 text-sm font-semibold" style={{ background: 'var(--accent)', color: 'var(--accent-contrast)' }}>
                            Iniciar sesión
                        </a>
                    )}
                </div>
            </div>
        );
    }

    const prof = data.professional;
    const isFuture = new Date(data.startsAt).getTime() > Date.now();
    const signatureLines = [
        prof.displayName,
        prof.profession,
        professionalRut.trim() ? `RUT ${professionalRut.trim()}` : null,
        prof.registryNumber ? `Registro Superintendencia de Salud N° ${prof.registryNumber}` : null,
    ].filter(Boolean) as string[];
    const contactLine = [prof.address, prof.city, prof.publicPhone, prof.publicEmail].filter(Boolean).join(' · ');

    return (
        <div className="certificate-root min-h-screen py-6 md:py-10" style={{ background: 'var(--bg-subtle)' }}>
            <style>{`
                @page { size: A4; margin: 18mm; }
                @media print {
                    body > *:not(:has(.certificate-root)) { display: none !important; }
                    :has(> main > .certificate-root) > :not(main) { display: none !important; }
                    main:has(> .certificate-root) { padding: 0 !important; margin: 0 !important; }
                    .certificate-root { background: #fff !important; padding: 0 !important; min-height: 0 !important; }
                    .certificate-tools { display: none !important; }
                    .certificate-sheet { box-shadow: none !important; border: 0 !important; margin: 0 !important; max-width: none !important; padding: 0 !important; }
                }
            `}</style>

            <div className="certificate-tools mx-auto mb-5 max-w-3xl rounded-2xl border p-4 md:p-5" style={{ borderColor: 'var(--border)', background: 'var(--surface)' }}>
                <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                        <p className="text-sm font-semibold" style={{ color: 'var(--fg)' }}>Certificado de atención</p>
                        <p className="text-xs" style={{ color: 'var(--fg-muted)' }}>Completa lo que falte y usa «Imprimir» para imprimirlo o guardarlo como PDF.</p>
                    </div>
                    <button
                        type="button"
                        onClick={() => window.print()}
                        className="inline-flex items-center gap-2 rounded-button px-4 h-10 text-sm font-medium"
                        style={{ background: 'var(--accent)', color: 'var(--accent-contrast)' }}
                    >
                        <IconPrinter size={16} /> Imprimir o guardar PDF
                    </button>
                </div>
                {isFuture && (
                    <p className="mt-3 rounded-lg px-3 py-2 text-xs" style={{ background: 'var(--color-warning-bg, #fef3c7)', color: 'var(--color-warning, #b45309)' }}>
                        Esta cita todavía no ocurre. Revisa la fecha antes de entregar el certificado.
                    </p>
                )}
                <div className="mt-4 grid gap-3 sm:grid-cols-3">
                    <label className="text-xs font-medium" style={{ color: 'var(--fg-muted)' }}>
                        RUT de quien se atendió
                        <input value={clientRut} onChange={(e) => setClientRut(e.target.value)} placeholder="12.345.678-9" maxLength={14} className="field-input mt-1" />
                    </label>
                    <label className="text-xs font-medium" style={{ color: 'var(--fg-muted)' }}>
                        Tu RUT (opcional)
                        <input
                            value={professionalRut}
                            onChange={(e) => { setProfessionalRut(e.target.value); setRutNotice(''); }}
                            onBlur={() => void saveProfessionalRut()}
                            placeholder="12.345.678-9"
                            maxLength={14}
                            className="field-input mt-1"
                        />
                        {rutNotice ? <span className="mt-1 block font-normal">{rutNotice}</span> : null}
                    </label>
                    <label className="text-xs font-medium" style={{ color: 'var(--fg-muted)' }}>
                        Fecha de emisión
                        <input type="date" value={issueDate} onChange={(e) => setIssueDate(e.target.value)} className="field-input mt-1" />
                    </label>
                </div>
                <label className="mt-3 block text-xs font-medium" style={{ color: 'var(--fg-muted)' }}>
                    Observaciones o indicaciones (opcional)
                    <textarea
                        value={notes}
                        onChange={(e) => setNotes(e.target.value)}
                        rows={3}
                        maxLength={1500}
                        placeholder="Por ejemplo: reposo por 2 días, se indica control en un mes…"
                        className="field-input mt-1"
                    />
                </label>
            </div>

            <article
                className="certificate-sheet mx-auto max-w-3xl rounded-2xl border bg-white p-10 text-[15px] leading-relaxed text-neutral-900 shadow-sm md:p-14"
                style={{ borderColor: 'var(--border)' }}
            >
                <header className="flex items-start justify-between gap-6 border-b border-neutral-200 pb-6">
                    <div>
                        <p className="text-lg font-semibold">{prof.displayName || 'Profesional'}</p>
                        {prof.profession && <p className="text-sm text-neutral-600">{prof.profession}</p>}
                        {prof.registryNumber && <p className="text-sm text-neutral-600">Registro Superintendencia de Salud N° {prof.registryNumber}</p>}
                        {contactLine && <p className="mt-1 text-xs text-neutral-500">{contactLine}</p>}
                    </div>
                    {prof.avatarUrl && (
                        <img src={prof.avatarUrl} alt="" className="size-16 shrink-0 rounded-full object-cover" />
                    )}
                </header>

                <h1 className="mt-10 text-center text-xl font-bold uppercase tracking-wide">Certificado de atención</h1>

                <p className="mt-8">
                    {prof.displayName || 'El profesional que suscribe'}{prof.profession ? `, ${prof.profession.toLowerCase()},` : ''} certifica que{' '}
                    <strong>{data.clientName}</strong>
                    {clientRut.trim() ? <>, RUT <strong>{clientRut.trim()}</strong>,</> : null}{' '}
                    recibió atención el <strong>{text.day}</strong>, entre las {text.from} y las {text.to} horas, {text.modality}
                    {data.serviceName ? <>, en el contexto de <strong>{data.serviceName}</strong></> : null}.
                </p>

                {notes.trim() && (
                    <div className="mt-6">
                        <p className="text-sm font-semibold">Observaciones</p>
                        <p className="mt-1 whitespace-pre-wrap">{notes.trim()}</p>
                    </div>
                )}

                <p className="mt-6">Se extiende el presente certificado a petición de la persona interesada, para los fines que estime convenientes.</p>

                <p className="mt-8 text-sm text-neutral-600">{[prof.city, formatIssueDate(issueDate)].filter(Boolean).join(', ')}</p>

                <div className="mt-20 flex justify-center">
                    <div className="w-72 border-t border-neutral-500 pt-2 text-center text-sm">
                        {signatureLines.map((line, index) => (
                            <p key={index} className={index === 0 ? 'font-semibold' : 'text-neutral-600'}>{line}</p>
                        ))}
                    </div>
                </div>
            </article>
        </div>
    );
}
