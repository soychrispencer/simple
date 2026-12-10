'use client';

import { useRef, useState } from 'react';
import { IconCheck, IconDownload, IconFileSpreadsheet, IconLoader2 } from '@tabler/icons-react';
import { PanelField, PanelSelect } from '@simple/ui/panel';
import { AgendaScrollModal } from '@/components/panel/agenda-scroll-modal';
import { importClients, type ClientImportResult } from '@/lib/agenda-api';
import {
    downloadPatientImportTemplate,
    mapPatientRows,
    readSpreadsheetFile,
    type PatientImportRow,
} from '@/lib/spreadsheet-import';

type Vocab = { client: string; clients: string; Clients: string };

/**
 * Plataformas desde las que se puede importar. Para sumar otra, agrega una entrada con sus pasos
 * (las columnas se reconocen por su nombre, así que normalmente no hace falta más).
 */
const IMPORT_SOURCES = [
    {
        id: 'spreadsheet',
        label: 'Excel u otra plataforma',
        steps: [
            'Exporta tu listado a Excel o CSV, o completa nuestra plantilla.',
            'Basta con la columna «Nombre»; el resto (RUT, correo, celular…) es opcional.',
        ],
        template: true,
    },
    {
        id: 'encuadrado',
        label: 'Encuadrado',
        steps: ['En Encuadrado, ve a Pacientes y descarga el listado en Excel.', 'Súbelo aquí tal cual.'],
        template: false,
    },
    {
        id: 'agendapro',
        label: 'AgendaPro',
        steps: ['En AgendaPro, ve a Clientes → Base de clientes → Acciones → «Descargar este listado».', 'Súbelo aquí tal cual.'],
        template: false,
    },
    {
        id: 'doctoralia',
        label: 'Doctoralia',
        steps: [
            'En Doctoralia, ve a Configuración → Descargar datos → «Lista de pacientes».',
            'Llega un .zip por correo; ábrelo con la clave que te envían por SMS y sube el archivo de adentro.',
        ],
        template: false,
    },
    {
        id: 'reservo',
        label: 'Reservo',
        steps: [
            'En Reservo, exporta el listado de pacientes desde Reportes (o pídeselo a su soporte).',
            'Súbelo aquí. Si las columnas no calzan, usa la plantilla.',
        ],
        template: true,
    },
] as const;

type SourceId = (typeof IMPORT_SOURCES)[number]['id'];

type Stage =
    | { kind: 'pick' }
    | { kind: 'reading' }
    | { kind: 'preview'; fileName: string; rows: PatientImportRow[]; summary: ClientImportResult }
    | { kind: 'importing'; fileName: string; rows: PatientImportRow[]; summary: ClientImportResult }
    | { kind: 'done'; result: ClientImportResult };

const n = (value: number | undefined) => new Intl.NumberFormat('es-CL').format(value ?? 0);

/** Importar pacientes desde otra plataforma (Encuadrado u otra) o desde una planilla propia. */
export function ClientImportDialog({ vocab, onClose, onImported }: { vocab: Vocab; onClose: () => void; onImported: () => void }) {
    const [sourceId, setSourceId] = useState<SourceId>('spreadsheet');
    const [stage, setStage] = useState<Stage>({ kind: 'pick' });
    const [error, setError] = useState('');
    const inputRef = useRef<HTMLInputElement>(null);
    const source = IMPORT_SOURCES.find((item) => item.id === sourceId) ?? IMPORT_SOURCES[0];

    const handleFile = async (file: File | undefined) => {
        if (!file) return;
        setError('');
        setStage({ kind: 'reading' });
        try {
            const table = await readSpreadsheetFile(file);
            const { rows, missingName } = mapPatientRows(table);
            if (missingName) {
                setError(sourceId === 'spreadsheet'
                    ? 'No encontramos la columna «Nombre». Revisa que la primera fila tenga los títulos de las columnas, o usa la plantilla.'
                    : `No encontramos la columna «Nombre». Sube el archivo tal como lo descarga ${source.label}; si no calza, copia los datos en nuestra plantilla.`);
                setStage({ kind: 'pick' });
                return;
            }
            if (rows.length === 0) {
                setError(`El archivo no tiene ${vocab.clients}.`);
                setStage({ kind: 'pick' });
                return;
            }
            const summary = await importClients({ source: sourceId, rows, dryRun: true });
            if (!summary.ok) {
                setError(summary.error ?? 'No pudimos revisar el archivo.');
                setStage({ kind: 'pick' });
                return;
            }
            setStage({ kind: 'preview', fileName: file.name, rows, summary });
        } catch {
            setError('No pudimos leer el archivo. Usa un Excel (.xlsx) o un CSV.');
            setStage({ kind: 'pick' });
        } finally {
            if (inputRef.current) inputRef.current.value = '';
        }
    };

    const handleImport = async () => {
        if (stage.kind !== 'preview') return;
        setError('');
        setStage({ ...stage, kind: 'importing' });
        const result = await importClients({ source: sourceId, rows: stage.rows })
            .catch(() => ({ ok: false, error: 'No pudimos importar. Intenta de nuevo.' }) as ClientImportResult);
        if (!result.ok) {
            setError(result.error ?? 'No pudimos importar. Intenta de nuevo.');
            setStage({ ...stage, kind: 'preview' });
            return;
        }
        setStage({ kind: 'done', result });
        onImported();
    };

    const busy = stage.kind === 'reading' || stage.kind === 'importing';
    const picking = stage.kind === 'pick' || stage.kind === 'reading';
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
                    {summary && !busy ? (
                        <button
                            onClick={() => setStage({ kind: 'pick' })}
                            className="px-4 border transition-colors hover:bg-(--bg-subtle) agenda-panel-btn-outline inline-flex items-center justify-center h-10 rounded-button text-sm font-medium"
                        >
                            Otro archivo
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
                {picking ? (
                    <>
                        <PanelField label={`¿Desde dónde traes tus ${vocab.clients}?`}>
                            <PanelSelect
                                value={sourceId}
                                disabled={busy}
                                aria-label="Origen de los datos"
                                onChange={(event) => { setSourceId(event.target.value as SourceId); setError(''); }}
                            >
                                {IMPORT_SOURCES.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}
                            </PanelSelect>
                        </PanelField>

                        <div className="flex flex-col gap-1 text-xs leading-relaxed text-(--fg-muted)">
                            {source.steps.map((step) => <p key={step}>{step}</p>)}
                            {source.template ? (
                                <button
                                    type="button"
                                    onClick={downloadPatientImportTemplate}
                                    className="self-start inline-flex items-center gap-1 font-semibold text-(--accent-ink) hover:underline"
                                >
                                    <IconDownload size={12} />
                                    Descargar plantilla
                                </button>
                            ) : null}
                        </div>

                        <label className="flex items-center gap-3 rounded-xl border border-dashed px-4 py-3.5 cursor-pointer hover:bg-(--bg-subtle)">
                            {stage.kind === 'reading'
                                ? <IconLoader2 size={18} className="shrink-0 animate-spin text-(--fg-muted)" />
                                : <IconFileSpreadsheet size={18} className="shrink-0 text-(--fg-muted)" />}
                            <span className="flex flex-col">
                                <span className="font-medium text-(--fg)">{stage.kind === 'reading' ? 'Revisando el archivo…' : 'Elegir archivo'}</span>
                                <span className="text-xs text-(--fg-muted)">Excel o CSV · te mostramos el resumen antes de guardar</span>
                            </span>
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
                                <li className="text-(--fg-muted)">{n(summary.duplicates)} ya estaban en tu agenda (mismo RUT, o mismo nombre y contacto) y no se duplican.</li>
                            ) : null}
                            {(summary.invalidCount ?? 0) > 0 ? (
                                <li className="text-(--fg-muted)">{n(summary.invalidCount)} filas sin nombre se omiten.</li>
                            ) : null}
                        </ul>
                        <p className="text-xs text-(--fg-muted) leading-relaxed">
                            Si alguien tenía deuda, la anotamos en su ficha como nota interna. Las citas y fichas clínicas no vienen en este archivo.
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
