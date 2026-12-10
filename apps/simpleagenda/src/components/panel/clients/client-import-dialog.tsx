'use client';

import { useRef, useState } from 'react';
import { IconCheck, IconDownload, IconFileSpreadsheet, IconLoader2 } from '@tabler/icons-react';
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
        steps: (clients: string) => [
            `Exporta tus ${clients} a Excel o CSV desde la plataforma que usas, o completa nuestra plantilla.`,
            'Necesitamos al menos la columna «Nombre». También reconocemos Apellido, RUT, Correo, Celular, Fecha de nacimiento, Dirección, Comuna y Deuda.',
        ],
        template: true,
    },
    {
        id: 'encuadrado',
        label: 'Encuadrado',
        steps: (clients: string) => [
            `En Encuadrado entra a Pacientes y descarga el listado en Excel.`,
            `Súbelo aquí tal cual: traemos nombre, RUT, correo, celular, fecha de nacimiento, comuna y deuda pendiente de tus ${clients}.`,
        ],
        template: false,
    },
    {
        id: 'agendapro',
        label: 'AgendaPro',
        steps: (clients: string) => [
            'En AgendaPro entra a Clientes → Base de clientes. Si aplicaste filtros, toca «Reestablecer» para bajar la base completa.',
            'Toca Acciones → «Descargar este listado de clientes». Solo un administrador puede hacerlo.',
            `Sube aquí el archivo que se descarga, sin modificarlo, y revisa cuántos ${clients} se agregarán.`,
        ],
        template: false,
    },
    {
        id: 'doctoralia',
        label: 'Doctoralia',
        steps: (clients: string) => [
            'En la agenda de Doctoralia entra a Configuración → Descargar datos y marca «Lista de pacientes».',
            'Doctoralia te envía un .zip por correo (puede tardar horas) y la contraseña por SMS. Descomprímelo con esa contraseña.',
            `Sube aquí el archivo de ${clients} que viene dentro del .zip.`,
        ],
        template: false,
    },
    {
        id: 'reservo',
        label: 'Reservo',
        steps: (clients: string) => [
            'En Reservo busca en Reportes el listado de pacientes y expórtalo a Excel. Si no ves la opción, pídeselo al soporte de Reservo.',
            `Sube aquí ese Excel. Reconocemos las columnas por su título; si alguna no calza, usa nuestra plantilla para tus ${clients}.`,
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
                        <div className="flex flex-col gap-2">
                            <p className="text-xs font-medium text-(--fg-muted)">¿Desde dónde traes tus {vocab.clients}?</p>
                            <div role="radiogroup" aria-label="Origen de los datos" className="flex flex-wrap gap-2">
                                {IMPORT_SOURCES.map((item) => {
                                    const active = item.id === sourceId;
                                    return (
                                        <button
                                            key={item.id}
                                            type="button"
                                            role="radio"
                                            aria-checked={active}
                                            disabled={busy}
                                            onClick={() => { setSourceId(item.id); setError(''); }}
                                            className={`h-9 px-3.5 rounded-full border text-sm font-medium transition-colors ${active
                                                ? 'border-(--accent) bg-(--accent-subtle) text-(--accent-ink)'
                                                : 'hover:bg-(--bg-subtle) text-(--fg-secondary)'}`}
                                        >
                                            {item.label}
                                        </button>
                                    );
                                })}
                            </div>
                        </div>

                        <ol className="flex flex-col gap-1.5 list-decimal pl-5 text-(--fg-secondary) leading-relaxed">
                            {source.steps(vocab.clients).map((step) => <li key={step}>{step}</li>)}
                        </ol>

                        {source.template ? (
                            <button
                                type="button"
                                onClick={downloadPatientImportTemplate}
                                className="self-start inline-flex items-center gap-1.5 text-xs font-semibold text-(--accent-ink) hover:underline"
                            >
                                <IconDownload size={13} />
                                Descargar plantilla
                            </button>
                        ) : null}

                        <label className="flex flex-col items-center justify-center gap-2 rounded-2xl border border-dashed p-6 text-center cursor-pointer hover:bg-(--bg-subtle)">
                            {stage.kind === 'reading'
                                ? <IconLoader2 size={22} className="animate-spin text-(--fg-muted)" />
                                : <IconFileSpreadsheet size={22} className="text-(--fg-muted)" />}
                            <span className="font-medium text-(--fg)">{stage.kind === 'reading' ? 'Revisando el archivo…' : 'Elegir archivo Excel o CSV'}</span>
                            <span className="text-xs text-(--fg-muted)">Antes de guardar te mostramos cuántos se agregarán.</span>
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
