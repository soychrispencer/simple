'use client';

import { useState } from 'react';
import { IconAlertTriangle, IconDownload, IconLoader2, IconTrash } from '@tabler/icons-react';
import { deleteAgendaClient, exportAgendaClientData, type AgendaClientEraseSummary } from '@/lib/agenda-api';

/** Descarga en JSON todo lo que SimpleAgenda guarda de un cliente. */
export async function downloadClientData(clientId: string, name: string): Promise<void> {
    const data = await exportAgendaClientData(clientId);
    const slug = name.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'cliente';
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `datos-${slug}-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
}

const normalize = (value: string) => value.normalize('NFD').replace(/[̀-ͯ]/g, '').trim().replace(/\s+/g, ' ').toLowerCase();

type Props = {
    clientId: string;
    clientName: string;
    /** «paciente», «cliente», «alumno»… */
    clientLabel: string;
    onClose: () => void;
    onErased: (summary: AgendaClientEraseSummary | undefined) => void;
};

/**
 * Borrar los datos de un cliente: pide escribir su nombre, ofrece descargarlos antes
 * y explica que las citas y pagos quedan, sin nombre, para las cuentas del profesional.
 */
export function ClientEraseDialog({ clientId, clientName, clientLabel, onClose, onErased }: Props) {
    const [typed, setTyped] = useState('');
    const [busy, setBusy] = useState(false);
    const [exporting, setExporting] = useState(false);
    const [error, setError] = useState('');
    const matches = normalize(typed) === normalize(clientName);

    const handleExport = async () => {
        setExporting(true);
        setError('');
        try {
            await downloadClientData(clientId, clientName);
        } catch (err) {
            setError(err instanceof Error ? err.message : 'No pudimos descargar los datos.');
        } finally {
            setExporting(false);
        }
    };

    const handleErase = async () => {
        if (!matches) return;
        setBusy(true);
        setError('');
        try {
            const result = await deleteAgendaClient(clientId);
            if (!result.ok) {
                setError(result.error ?? 'No pudimos borrar los datos.');
                return;
            }
            onErased(result.summary);
        } catch (err) {
            setError(err instanceof Error ? err.message : 'No pudimos borrar los datos.');
        } finally {
            setBusy(false);
        }
    };

    return (
        <div className="fixed inset-0 z-[80] flex items-end sm:items-center justify-center p-4" role="dialog" aria-modal="true" aria-labelledby="client-erase-title">
            <button type="button" aria-label="Cerrar" className="absolute inset-0 bg-black/40 backdrop-blur-[2px]" onClick={() => !busy && onClose()} />
            <div className="relative w-full max-w-md rounded-2xl border p-5" style={{ background: 'var(--surface)', borderColor: 'var(--border)', boxShadow: 'var(--shadow-md)' }}>
                <div className="flex items-start gap-3 mb-4">
                    <div className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0" style={{ background: 'var(--color-error-subtle)', color: 'var(--color-error)' }}>
                        <IconAlertTriangle size={18} />
                    </div>
                    <div className="min-w-0">
                        <h2 id="client-erase-title" className="text-base font-semibold" style={{ color: 'var(--fg)' }}>
                            Borrar los datos de {clientName}
                        </h2>
                        <p className="text-sm mt-1" style={{ color: 'var(--fg-muted)' }}>
                            Se borran sus datos de contacto, la ficha, las notas, los archivos, los consentimientos y las encuestas. Sus citas y pagos quedan en tus cuentas, sin su nombre. No se puede deshacer.
                        </p>
                    </div>
                </div>

                <div className="rounded-xl border p-3 mb-4 text-xs" style={{ borderColor: 'var(--border)', background: 'var(--bg-subtle)', color: 'var(--fg-secondary)' }}>
                    <p>
                        Si eres profesional de la salud, la ley te pide guardar la ficha clínica al menos 15 años. Descarga sus datos antes de borrarlos.
                    </p>
                    <button
                        type="button"
                        onClick={() => void handleExport()}
                        disabled={exporting || busy}
                        className="mt-2 inline-flex items-center gap-1.5 rounded-button border px-2.5 py-1.5 font-medium transition-colors hover:bg-(--surface) disabled:opacity-60"
                        style={{ borderColor: 'var(--border)', color: 'var(--fg)' }}
                    >
                        {exporting ? <IconLoader2 size={13} className="animate-spin" /> : <IconDownload size={13} />}
                        Descargar sus datos
                    </button>
                </div>

                <label className="block text-xs font-medium mb-1.5" style={{ color: 'var(--fg-secondary)' }} htmlFor="client-erase-confirm">
                    Para confirmar, escribe el nombre del {clientLabel}: <strong style={{ color: 'var(--fg)' }}>{clientName}</strong>
                </label>
                <input
                    id="client-erase-confirm"
                    value={typed}
                    onChange={(e) => setTyped(e.target.value)}
                    autoComplete="off"
                    className="form-input w-full mb-3"
                    disabled={busy}
                />

                {error ? <p role="alert" className="text-sm mb-3" style={{ color: 'var(--color-error)' }}>{error}</p> : null}

                <div className="flex gap-3">
                    <button
                        type="button"
                        onClick={() => void handleErase()}
                        disabled={!matches || busy}
                        className="flex-1 inline-flex items-center justify-center gap-2 py-2.5 rounded-xl text-sm font-semibold border transition-opacity hover:opacity-80 disabled:opacity-50"
                        style={{ background: 'var(--color-error-subtle)', color: 'var(--color-error)', borderColor: 'var(--color-error-border)' }}
                    >
                        {busy ? <IconLoader2 size={14} className="animate-spin" /> : <IconTrash size={14} />}
                        {busy ? 'Borrando…' : 'Borrar sus datos'}
                    </button>
                    <button
                        type="button"
                        onClick={onClose}
                        disabled={busy}
                        className="flex-1 border transition-colors hover:bg-(--bg-subtle) agenda-panel-btn-outline inline-flex items-center justify-center h-10 rounded-button text-sm font-medium"
                        style={{ borderColor: 'var(--border)', color: 'var(--fg-secondary)' }}
                    >
                        Cancelar
                    </button>
                </div>
            </div>
        </div>
    );
}
