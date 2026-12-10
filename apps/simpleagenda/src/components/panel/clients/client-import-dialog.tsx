'use client';

import { useRef, useState } from 'react';
import { IconCheck, IconFileSpreadsheet, IconLoader2 } from '@tabler/icons-react';
import { AgendaScrollModal } from '@/components/panel/agenda-scroll-modal';
import { importClients, type ClientImportResult } from '@/lib/agenda-api';
import { mapPatientRows, readSpreadsheetFile, type PatientImportRow } from '@/lib/spreadsheet-import';

type Vocab = { client: string; clients: string };

type Stage =
    | { kind: 'pick' }
    | { kind: 'reading' }
    | { kind: 'preview'; fileName: string; rows: PatientImportRow[]; summary: ClientImportResult }
    | { kind: 'importing'; fileName: string; rows: PatientImportRow[]; summary: ClientImportResult }
    | { kind: 'done'; result: ClientImportResult };

const n = (value: number | undefined) => new Intl.NumberFormat('es-CL').format(value ?? 0);

/** Importar pacientes desde el Excel que exporta Encuadrado (o una planilla con las mismas columnas). */
export function ClientImportDialog({ vocab, onClose, onImported }: { vocab: Vocab; onClose: () => void; onImported: () => void }) {
    const [stage, setStage] = useState<Stage>({ kind: 'pick' });
    const [error, setError] = useState('');
    const inputRef = useRef<HTMLInputElement>(null);

    const handleFile = async (file: File | undefined) => {
        if (!file) return;
        setError('');
        setStage({ kind: 'reading' });
        try {
            const table = await readSpreadsheetFile(file);
            const { rows, missingName } = mapPatientRows(table);
            if (missingName) {
                setError('No encontramos la columna «Nombre». Sube el Excel tal como lo descarga Encuadrado.');
                setStage({ kind: 'pick' });
                return;
            }
            if (rows.length === 0) {
                setError(`El archivo no tiene ${vocab.clients}.`);
                setStage({ kind: 'pick' });
                return;
            }
            const source = /encuadrado|listado_pacientes/i.test(file.name) ? 'encuadrado' : 'spreadsheet';
            const summary = await importClients({ source, rows, dryRun: true });
            if (!summary.ok) {
                setError(summary.error ?? 'No pudimos revisar el archivo.');
                setStage({ kind: 'pick' });
                return;
            }
            setStage({ kind: 'preview', fileName: file.name, rows, summary });
        } catch {
            setError('No pudimos leer el archivo. Usa el Excel (.xlsx) o un CSV.');
            setStage({ kind: 'pick' });
        } finally {
            if (inputRef.current) inputRef.current.value = '';
        }
    };

    const handleImport = async () => {
        if (stage.kind !== 'preview') return;
        setError('');
        setStage({ ...stage, kind: 'importing' });
        const source = /encuadrado|listado_pacientes/i.test(stage.fileName) ? 'encuadrado' : 'spreadsheet';
        const result = await importClients({ source, rows: stage.rows }).catch(() => ({ ok: false, error: 'No pudimos importar. Intenta de nuevo.' }) as ClientImportResult);
        if (!result.ok) {
            setError(result.error ?? 'No pudimos importar. Intenta de nuevo.');
            setStage({ ...stage, kind: 'preview' });
            return;
        }
        setStage({ kind: 'done', result });
        onImported();
    };

    const busy = stage.kind === 'reading' || stage.kind === 'importing';
    const summary = stage.kind === 'preview' || stage.kind === 'importing' ? stage.summary : null;
    const fileName = stage.kind === 'preview' || stage.kind === 'importing' ? stage.fileName : '';

    return (
        <AgendaScrollModal
            title={`Importar ${vocab.clients}`}
            titleId="clientes-import-title"
            size="md"
            onClose={busy ? () => undefined : onClose}
            bodyClassName="agenda-panel-popover"
            footer={(
                <div className="flex gap-3">
                    {summary ? (
                        <button
                            onClick={() => void handleImport()}
                            disabled={busy || (summary.toCreate ?? 0) === 0}
                            className="flex-1 inline-flex items-center justify-center gap-2 disabled:opacity-60 agenda-panel-btn-accent h-10 rounded-button text-sm font-medium"
                        >
                            {stage.kind === 'importing' && <IconLoader2 size={14} className="animate-spin" />}
                            {stage.kind === 'importing' ? 'Importando…' : `Importar ${n(summary.toCreate)} ${vocab.clients}`}
                        </button>
                    ) : null}
                    <button
                        onClick={onClose}
                        disabled={busy}
                        className="px-4 border transition-colors hover:bg-(--bg-subtle) agenda-panel-btn-outline inline-flex flex-1 items-center justify-center h-10 rounded-button text-sm font-medium disabled:opacity-60"
                    >
                        {stage.kind === 'done' ? 'Listo' : 'Cancelar'}
                    </button>
                </div>
            )}
        >
            <div className="flex flex-col gap-4 text-sm">
                {stage.kind === 'pick' || stage.kind === 'reading' ? (
                    <>
                        <p className="text-(--fg-secondary) leading-relaxed">
                            ¿Vienes de Encuadrado? En Encuadrado ve a <strong>Pacientes</strong> y descarga el listado en Excel. Luego súbelo aquí.
                            Traemos nombre, RUT, correo, celular, fecha de nacimiento, comuna y deuda pendiente.
                        </p>
                        <label className="flex flex-col items-center justify-center gap-2 rounded-2xl border border-dashed p-6 text-center cursor-pointer hover:bg-(--bg-subtle)">
                            {stage.kind === 'reading'
                                ? <IconLoader2 size={22} className="animate-spin text-(--fg-muted)" />
                                : <IconFileSpreadsheet size={22} className="text-(--fg-muted)" />}
                            <span className="font-medium text-(--fg)">{stage.kind === 'reading' ? 'Revisando el archivo…' : 'Elegir archivo Excel o CSV'}</span>
                            <span className="text-xs text-(--fg-muted)">Solo se lee en tu equipo y se guarda en tu agenda.</span>
                            <input
                                ref={inputRef}
                                type="file"
                                accept=".xlsx,.csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/csv"
                                className="sr-only"
                                disabled={busy}
                                onChange={(event) => void handleFile(event.target.files?.[0])}
                            />
                        </label>
                    </>
                ) : null}

                {summary ? (
                    <div className="flex flex-col gap-2">
                        <p className="text-(--fg-secondary)">Revisamos <strong>{fileName}</strong>:</p>
                        <ul className="flex flex-col gap-1.5 rounded-2xl border p-4">
                            <li><strong>{n(summary.toCreate)}</strong> {vocab.clients} nuevos se agregarán.</li>
                            {(summary.duplicates ?? 0) > 0 ? (
                                <li className="text-(--fg-muted)">{n(summary.duplicates)} ya estaban en tu agenda (mismo RUT, correo o celular) y no se duplican.</li>
                            ) : null}
                            {(summary.invalidCount ?? 0) > 0 ? (
                                <li className="text-(--fg-muted)">{n(summary.invalidCount)} filas sin nombre se omiten.</li>
                            ) : null}
                        </ul>
                        <p className="text-xs text-(--fg-muted) leading-relaxed">
                            Si alguien tenía deuda en Encuadrado, la anotamos en su ficha como nota interna. Las citas y fichas clínicas no vienen en este archivo.
                        </p>
                    </div>
                ) : null}

                {stage.kind === 'done' ? (
                    <p className="flex items-start gap-2 text-(--fg)">
                        <IconCheck size={16} className="mt-0.5 shrink-0" style={{ color: 'var(--color-success)' }} />
                        <span>Listo: agregamos {n(stage.result.created)} {vocab.clients} a tu agenda{(stage.result.duplicates ?? 0) > 0 ? ` y omitimos ${n(stage.result.duplicates)} que ya estaban` : ''}.</span>
                    </p>
                ) : null}

                {error ? <p className="text-sm" style={{ color: 'var(--color-error)' }}>{error}</p> : null}
            </div>
        </AgendaScrollModal>
    );
}
