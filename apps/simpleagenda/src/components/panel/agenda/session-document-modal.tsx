'use client';

import { useEffect, useState } from 'react';
import { IconCheck, IconCopy, IconFileText, IconNotes, IconPrinter } from '@tabler/icons-react';
import { AgendaScrollModal } from '@/components/panel/agenda-scroll-modal';
import type { AgendaAppointment, AgendaProfile } from '@/lib/agenda-api';

type DocumentKind = 'indicaciones' | 'certificado' | 'resumen';

const DOCUMENT_KIND_META: Record<DocumentKind, { label: string; defaultTitle: string; placeholder: string }> = {
    indicaciones: {
        label: 'Indicaciones',
        defaultTitle: 'Indicaciones de sesión',
        placeholder: 'Escribe las indicaciones, ejercicios, recomendaciones o próximos pasos para el paciente...',
    },
    certificado: {
        label: 'Certificado de asistencia',
        defaultTitle: 'Certificado de asistencia',
        placeholder: 'Texto del certificado de asistencia...',
    },
    resumen: {
        label: 'Resumen de atención',
        defaultTitle: 'Resumen de atención',
        placeholder: 'Resumen clínico o de avances para compartir con el paciente o derivación...',
    },
};

function escapeHtml(value: string): string {
    return value
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

function formatSessionDate(iso: string, timeZone: string): { dateLong: string; timeRange: string } {
    const start = new Date(iso);
    const dateLong = new Intl.DateTimeFormat('es-CL', {
        weekday: 'long',
        day: 'numeric',
        month: 'long',
        year: 'numeric',
        timeZone,
    }).format(start);
    const timeRange = new Intl.DateTimeFormat('es-CL', {
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
        timeZone,
    }).format(start);
    return { dateLong, timeRange };
}

function buildDefaultBody(
    kind: DocumentKind,
    clientName: string,
    serviceName: string,
    dateLong: string,
    timeStr: string,
    modality: string,
): string {
    if (kind === 'certificado') {
        const modText = modality === 'online' ? 'en modalidad online' : 'en modalidad presencial';
        return [
            `Por medio del presente documento, certifico que ${clientName || 'el/la paciente'} asistió a su atención de ${serviceName || 'consulta profesional'} ${modText}, realizada el día ${dateLong} a las ${timeStr} hrs.`,
            '',
            'Se extiende el presente certificado a solicitud del/de la interesado/a para los fines que estime convenientes.',
        ].join('\n');
    }
    return '';
}

type Props = {
    open: boolean;
    onClose: () => void;
    appointment: AgendaAppointment;
    profile: AgendaProfile | null;
    noteContent: string;
    serviceName?: string | null;
};

export function SessionDocumentModal({
    open,
    onClose,
    appointment,
    profile,
    noteContent,
    serviceName,
}: Props) {
    const timeZone = profile?.timezone ?? 'America/Santiago';
    const { dateLong, timeRange } = formatSessionDate(appointment.startsAt, timeZone);
    const resolvedService = serviceName?.trim() || 'Sesión de atención';
    const resolvedClient = appointment.clientName?.trim() || 'Paciente';

    const [kind, setKind] = useState<DocumentKind>('indicaciones');
    const [title, setTitle] = useState(DOCUMENT_KIND_META.indicaciones.defaultTitle);
    const [patientName, setPatientName] = useState(resolvedClient);
    const [patientRut, setPatientRut] = useState('');
    const [body, setBody] = useState('');
    const [copied, setCopied] = useState(false);
    const [printError, setPrintError] = useState('');

    useEffect(() => {
        if (!open) return;
        setKind('indicaciones');
        setTitle(DOCUMENT_KIND_META.indicaciones.defaultTitle);
        setPatientName(resolvedClient);
        setPatientRut('');
        setBody('');
        setCopied(false);
        setPrintError('');
    }, [open, resolvedClient, appointment.id]);

    const handleSelectKind = (next: DocumentKind) => {
        setKind(next);
        setTitle(DOCUMENT_KIND_META[next].defaultTitle);
        if (next === 'certificado') {
            setBody(buildDefaultBody('certificado', patientName, resolvedService, dateLong, timeRange, appointment.modality));
        } else if (kind === 'certificado') {
            setBody('');
        }
    };

    const handleCopyText = async () => {
        const proName = profile?.displayName?.trim() || '';
        const proSpec = profile?.profession?.trim() || '';
        const lines = [
            title.trim() || DOCUMENT_KIND_META[kind].defaultTitle,
            `Paciente: ${patientName}${patientRut.trim() ? ` (${patientRut.trim()})` : ''}`,
            `Fecha: ${dateLong} · ${timeRange} hrs`,
            '',
            body.trim(),
            '',
            proName ? `${proName}${proSpec ? ` — ${proSpec}` : ''}` : '',
        ].filter((line, idx, arr) => line !== '' || (idx > 0 && arr[idx - 1] !== ''));
        try {
            await navigator.clipboard.writeText(lines.join('\n').trim());
            setCopied(true);
            window.setTimeout(() => setCopied(false), 2000);
        } catch {
            // ignore clipboard errors
        }
    };

    const handlePrintPdf = () => {
        setPrintError('');
        const win = window.open('', '_blank', 'width=860,height=920');
        if (!win) {
            setPrintError('Tu navegador bloqueó la ventana de impresión. Permite ventanas emergentes para guardar el PDF.');
            return;
        }
        const proName = profile?.displayName?.trim() || 'Profesional';
        const proSpec = profile?.profession?.trim() || '';
        const proContact = [profile?.publicEmail, profile?.publicPhone].filter(Boolean).join(' · ');
        const docTitle = title.trim() || DOCUMENT_KIND_META[kind].defaultTitle;
        const issuedToday = new Intl.DateTimeFormat('es-CL', {
            day: 'numeric',
            month: 'long',
            year: 'numeric',
            timeZone,
        }).format(new Date());

        const html = `<!doctype html>
<html lang="es">
<head>
<meta charset="utf-8" />
<title>${escapeHtml(docTitle)} — ${escapeHtml(patientName)}</title>
<style>
  @page { size: A4; margin: 18mm; }
  * { box-sizing: border-box; }
  body {
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif;
    color: #111827;
    margin: 0;
    padding: 24px;
    background: #ffffff;
    line-height: 1.55;
  }
  .sheet { max-width: 720px; margin: 0 auto; }
  .header {
    display: flex;
    justify-content: space-between;
    align-items: flex-start;
    gap: 16px;
    padding-bottom: 16px;
    border-bottom: 2px solid #0f766e;
    margin-bottom: 22px;
  }
  .pro-name { font-size: 18px; font-weight: 700; margin: 0; color: #0f172a; }
  .pro-spec { font-size: 13px; color: #475569; margin: 2px 0 0; }
  .pro-contact { font-size: 11px; color: #64748b; margin: 4px 0 0; }
  .doc-date { font-size: 12px; color: #475569; text-align: right; white-space: nowrap; }
  .doc-title { font-size: 20px; font-weight: 700; margin: 0 0 16px; color: #0f172a; }
  .meta {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 8px 18px;
    padding: 12px 14px;
    background: #f8fafc;
    border: 1px solid #e2e8f0;
    border-radius: 10px;
    margin-bottom: 22px;
    font-size: 13px;
  }
  .meta-label { font-size: 11px; text-transform: uppercase; letter-spacing: 0.04em; color: #64748b; display: block; }
  .meta-value { font-weight: 600; color: #0f172a; }
  .content {
    white-space: pre-wrap;
    font-size: 14px;
    color: #1e293b;
    min-height: 220px;
    margin-bottom: 48px;
  }
  .signature {
    margin-top: 40px;
    display: flex;
    justify-content: flex-end;
  }
  .sig-box {
    width: 240px;
    text-align: center;
    padding-top: 10px;
    border-top: 1px solid #94a3b8;
  }
  .sig-name { font-size: 13px; font-weight: 600; color: #0f172a; margin: 0; }
  .sig-spec { font-size: 11px; color: #64748b; margin: 2px 0 0; }
  .footer {
    margin-top: 36px;
    padding-top: 10px;
    border-top: 1px solid #e2e8f0;
    font-size: 10px;
    color: #94a3b8;
    display: flex;
    justify-content: space-between;
  }
  @media print {
    body { padding: 0; }
  }
</style>
</head>
<body>
  <div class="sheet">
    <div class="header">
      <div>
        <p class="pro-name">${escapeHtml(proName)}</p>
        ${proSpec ? `<p class="pro-spec">${escapeHtml(proSpec)}</p>` : ''}
        ${proContact ? `<p class="pro-contact">${escapeHtml(proContact)}</p>` : ''}
      </div>
      <div class="doc-date">Emitido el ${escapeHtml(issuedToday)}</div>
    </div>

    <h1 class="doc-title">${escapeHtml(docTitle)}</h1>

    <div class="meta">
      <div>
        <span class="meta-label">Paciente</span>
        <span class="meta-value">${escapeHtml(patientName || 'Paciente')}</span>
      </div>
      ${patientRut.trim() ? `<div><span class="meta-label">RUT / ID</span><span class="meta-value">${escapeHtml(patientRut.trim())}</span></div>` : ''}
      <div>
        <span class="meta-label">Atención</span>
        <span class="meta-value">${escapeHtml(resolvedService)}</span>
      </div>
      <div>
        <span class="meta-label">Fecha de sesión</span>
        <span class="meta-value" style="text-transform:capitalize;">${escapeHtml(dateLong)} · ${escapeHtml(timeRange)} hrs</span>
      </div>
    </div>

    <div class="content">${escapeHtml(body.trim() || '—')}</div>

    <div class="signature">
      <div class="sig-box">
        <p class="sig-name">${escapeHtml(proName)}</p>
        ${proSpec ? `<p class="sig-spec">${escapeHtml(proSpec)}</p>` : ''}
      </div>
    </div>

    <div class="footer">
      <span>Documento emitido con SimpleAgenda</span>
      <span>${escapeHtml(issuedToday)}</span>
    </div>
  </div>
  <script>
    window.addEventListener('load', function () {
      setTimeout(function () { window.print(); }, 120);
    });
  </script>
</body>
</html>`;

        win.document.open();
        win.document.write(html);
        win.document.close();
    };

    if (!open) return null;

    return (
        <AgendaScrollModal
            open={open}
            onClose={onClose}
            title="Documento de sesión (PDF)"
            footer={
                <div className="flex flex-wrap items-center justify-between gap-2">
                    <button
                        type="button"
                        onClick={() => void handleCopyText()}
                        disabled={!body.trim()}
                        className="inline-flex h-9 items-center gap-1.5 rounded-button border px-3 text-xs font-medium transition-colors hover:bg-(--bg-subtle) disabled:opacity-50"
                        style={{ borderColor: 'var(--border)', color: 'var(--fg-secondary)' }}
                    >
                        {copied ? <IconCheck size={14} /> : <IconCopy size={14} />}
                        {copied ? 'Copiado' : 'Copiar texto'}
                    </button>
                    <div className="flex items-center gap-2">
                        <button
                            type="button"
                            onClick={onClose}
                            className="inline-flex h-9 items-center rounded-button border px-3 text-xs font-medium transition-colors hover:bg-(--bg-subtle)"
                            style={{ borderColor: 'var(--border)', color: 'var(--fg-secondary)' }}
                        >
                            Cerrar
                        </button>
                        <button
                            type="button"
                            onClick={handlePrintPdf}
                            disabled={!body.trim()}
                            className="inline-flex h-9 items-center gap-1.5 rounded-button px-3.5 text-xs font-semibold text-white transition-opacity disabled:opacity-50"
                            style={{ background: 'var(--accent)' }}
                        >
                            <IconPrinter size={14} />
                            Imprimir / Guardar PDF
                        </button>
                    </div>
                </div>
            }
        >
            <div className="flex flex-col gap-3.5">
                {/* Tipo de documento */}
                <div>
                    <p className="mb-1.5 text-xs font-semibold" style={{ color: 'var(--fg-secondary)' }}>
                        Tipo de documento
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                        {(['indicaciones', 'certificado', 'resumen'] as DocumentKind[]).map((item) => {
                            const active = kind === item;
                            return (
                                <button
                                    key={item}
                                    type="button"
                                    onClick={() => handleSelectKind(item)}
                                    className="inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium transition-colors"
                                    style={{
                                        borderColor: active ? 'var(--accent)' : 'var(--border)',
                                        background: active ? 'var(--accent-subtle)' : 'var(--bg)',
                                        color: active ? 'var(--accent-ink)' : 'var(--fg-secondary)',
                                    }}
                                >
                                    <IconFileText size={13} />
                                    {DOCUMENT_KIND_META[item].label}
                                </button>
                            );
                        })}
                    </div>
                </div>

                {/* Datos del paciente */}
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                    <label className="flex flex-col gap-1">
                        <span className="text-xs font-medium" style={{ color: 'var(--fg-secondary)' }}>Paciente</span>
                        <input
                            type="text"
                            value={patientName}
                            onChange={(e) => setPatientName(e.target.value)}
                            className="field-input"
                        />
                    </label>
                    <label className="flex flex-col gap-1">
                        <span className="text-xs font-medium" style={{ color: 'var(--fg-secondary)' }}>RUT / ID (opcional)</span>
                        <input
                            type="text"
                            value={patientRut}
                            onChange={(e) => setPatientRut(e.target.value)}
                            placeholder="Ej. 12.345.678-9"
                            className="field-input"
                        />
                    </label>
                </div>

                {/* Título */}
                <label className="flex flex-col gap-1">
                    <span className="text-xs font-medium" style={{ color: 'var(--fg-secondary)' }}>Título del documento</span>
                    <input
                        type="text"
                        value={title}
                        onChange={(e) => setTitle(e.target.value)}
                        className="field-input"
                    />
                </label>

                {/* Contenido */}
                <div>
                    <div className="mb-1 flex items-center justify-between gap-2">
                        <span className="text-xs font-medium" style={{ color: 'var(--fg-secondary)' }}>Contenido</span>
                        {noteContent.trim() && (
                            <button
                                type="button"
                                onClick={() => setBody((prev) => (prev.trim() ? `${prev.trim()}\n\n${noteContent.trim()}` : noteContent.trim()))}
                                className="inline-flex items-center gap-1 text-[11px] font-medium hover:underline"
                                style={{ color: 'var(--accent-ink)' }}
                            >
                                <IconNotes size={12} />
                                Copiar desde nota de sesión
                            </button>
                        )}
                    </div>
                    <textarea
                        value={body}
                        onChange={(e) => setBody(e.target.value)}
                        rows={7}
                        placeholder={DOCUMENT_KIND_META[kind].placeholder}
                        className="field-input resize-y"
                    />
                </div>

                {printError && (
                    <p
                        role="alert"
                        className="rounded-lg border px-3 py-2 text-xs"
                        style={{ borderColor: 'var(--color-error-border)', background: 'var(--color-error-bg)', color: 'var(--color-error)' }}
                    >
                        {printError}
                    </p>
                )}

                <p className="text-[11px]" style={{ color: 'var(--fg-muted)' }}>
                    Se abrirá la vista lista para imprimir o guardar como PDF con tu nombre, especialidad y espacio de firma.
                </p>
            </div>
        </AgendaScrollModal>
    );
}
