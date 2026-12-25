import { useEffect, useState } from 'react';
import { IconCheck, IconChevronDown, IconFileText, IconLoader2, IconNotes } from '@tabler/icons-react';
import { fetchAgendaNoteWithHistory, saveAgendaNote, type AgendaPreviousNote } from '@/lib/agenda-api';
import { NoteTemplatePicker } from './note-template-picker';

export type AppointmentNotesState = ReturnType<typeof useAppointmentNotes>;

/** Nota de la sesión y las anteriores del mismo cliente. */
export function useAppointmentNotes(appointmentId: string, onError: (message: string | null) => void) {
    const [content, setContent] = useState('');
    const [original, setOriginal] = useState('');
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [saved, setSaved] = useState(false);
    const [previous, setPrevious] = useState<AgendaPreviousNote[]>([]);

    useEffect(() => {
        let active = true;
        setLoading(true);
        fetchAgendaNoteWithHistory(appointmentId)
            .then(({ note, previousNotes }) => {
                if (!active) return;
                setContent(note?.content ?? '');
                setOriginal(note?.content ?? '');
                setPrevious(previousNotes);
            })
            // Si falla, la nota queda vacía sin bloquear el detalle.
            .catch(() => undefined)
            .finally(() => { if (active) setLoading(false); });
        return () => { active = false; };
    }, [appointmentId]);

    const save = async () => {
        setSaving(true);
        onError(null);
        try {
            await saveAgendaNote(appointmentId, content);
            setOriginal(content);
            setSaved(true);
            setTimeout(() => setSaved(false), 2000);
        } catch (err) {
            onError(err instanceof Error ? err.message : 'No se pudo guardar la nota.');
        } finally {
            setSaving(false);
        }
    };

    const edit = (next: string) => {
        setContent(next);
        setSaved(false);
    };

    return { content, changed: content !== original, loading, saving, saved, previous, edit, save };
}

export function AppointmentNotes({ notes, timezone, onOpenDocument }: {
    notes: AppointmentNotesState;
    timezone: string;
    onOpenDocument: () => void;
}) {
    const [showPrevious, setShowPrevious] = useState(false);

    return (
        <div>
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                <p className="flex items-center gap-1.5 whitespace-nowrap font-semibold agenda-panel-fg">
                    <IconNotes size={18} aria-hidden /> Nota de sesión
                </p>
                <div className="flex items-center gap-1.5">
                <button
                    type="button"
                    onClick={() => onOpenDocument()}
                    title="Generar indicaciones o certificado PDF"
                    className="inline-flex items-center gap-1 border px-3 transition-colors hover:bg-(--bg-subtle) agenda-panel-btn-outline justify-center h-10 rounded-button text-sm font-medium border-(--border) text-(--fg-secondary)"
                >
                    <IconFileText size={13} />
                    PDF
                </button>
                <NoteTemplatePicker
                    value={notes.content}
                    onApply={(next) => notes.edit(next)}
                    disabled={notes.loading || notes.saving}
                />
                <button
                    onClick={() => void notes.save()}
                    disabled={notes.saving || notes.loading || !notes.changed}
                    className={`inline-flex items-center gap-1 border px-3 transition-colors hover:bg-(--bg-subtle) disabled:opacity-60 justify-center h-10 rounded-button text-sm font-medium border-(--border) ${notes.saved ? 'text-(--accent-ink)' : 'text-(--fg-secondary)'}`}
                >
                    {notes.saving ? <IconLoader2 size={11} className="animate-spin" /> : notes.saved ? <IconCheck size={11} /> : null}
                    {notes.saved ? 'Guardado' : 'Guardar'}
                </button>
                </div>
            </div>
            {notes.loading ? (
                <div className="flex items-center gap-1.5 py-2 text-xs">
                    <IconLoader2 size={12} className="animate-spin" /> Cargando…
                </div>
            ) : (
                <textarea
                    value={notes.content}
                    onChange={(e) => notes.edit(e.target.value)}
                    rows={Math.min(14, Math.max(3, notes.content.split('\n').length + 1))}
                    placeholder="Observaciones clínicas, evolución, temas tratados…"
                    className="field-input resize-none"
                />
            )}
            {notes.previous.length > 0 && (
                <div className="mt-2.5 rounded-xl border border-(--border)">
                    <button
                        type="button"
                        onClick={() => setShowPrevious((open) => !open)}
                        aria-expanded={showPrevious}
                        className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-xs font-medium transition-colors hover:bg-(--bg-subtle)"
                    >
                        <span>Sesiones anteriores ({notes.previous.length})</span>
                        <IconChevronDown size={14} className={`shrink-0 transition-transform ${showPrevious ? 'rotate-180' : ''}`} aria-hidden />
                    </button>
                    {showPrevious && (
                        <div className="flex flex-col gap-2 border-t p-2.5 border-(--border)">
                            {notes.previous.map((prev) => (
                                <div key={prev.appointmentId} className="rounded-lg p-2.5 bg-(--bg-subtle)">
                                    <p className="mb-1 text-2xs font-semibold capitalize text-(--fg-muted)">
                                        {new Date(prev.startsAt).toLocaleDateString('es-CL', {
                                            weekday: 'short',
                                            day: 'numeric',
                                            month: 'short',
                                            year: 'numeric',
                                            timeZone: timezone,
                                        })}
                                    </p>
                                    <p className="whitespace-pre-wrap text-xs text-(--fg)">
                                        {prev.content}
                                    </p>
                                </div>
                            ))}
                        </div>
                    )}
                </div>
            )}
        </div>
    );
}
