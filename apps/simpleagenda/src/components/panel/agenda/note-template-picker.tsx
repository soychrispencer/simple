'use client';

import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { createPortal } from 'react-dom';
import { IconChevronDown, IconLoader2, IconTemplate, IconTrash } from '@tabler/icons-react';
import { fetchAgendaProfile, saveAgendaProfile, type AgendaNoteTemplate } from '@/lib/agenda-api';
import {
    NOTE_TEMPLATE_GROUP_LABELS,
    applyNoteTemplate,
    noteTemplateGroupForSubtype,
    sortedBuiltInNoteTemplates,
} from '@/lib/note-templates';
import { useAgendaVocab } from '@/components/panel/agenda-vocab-context';

const MAX_CUSTOM_TEMPLATES = 20;
const POPOVER_WIDTH = 288;
const POPOVER_MAX_HEIGHT = 320;
const VIEWPORT_GAP = 8;

/**
 * Botón «Plantillas» de la nota de sesión: inserta una plantilla del rubro o una
 * propia, y permite guardar la nota actual como plantilla.
 */
export function NoteTemplatePicker({
    value,
    onApply,
    disabled,
}: {
    value: string;
    onApply: (next: string) => void;
    disabled?: boolean;
}) {
    const vocab = useAgendaVocab();
    const [open, setOpen] = useState(false);
    const [custom, setCustom] = useState<AgendaNoteTemplate[] | null>(null);
    const [savingName, setSavingName] = useState<string | null>(null);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const rootRef = useRef<HTMLDivElement>(null);
    const buttonRef = useRef<HTMLButtonElement>(null);
    const popoverRef = useRef<HTMLDivElement>(null);
    const [popoverStyle, setPopoverStyle] = useState<CSSProperties | null>(null);

    const builtIn = useMemo(() => sortedBuiltInNoteTemplates(vocab.subtype), [vocab.subtype]);
    const rubroGroup = noteTemplateGroupForSubtype(vocab.subtype);

    useEffect(() => {
        if (!open || custom !== null) return;
        let active = true;
        void fetchAgendaProfile().then((profile) => {
            if (active) setCustom(profile?.noteTemplates ?? []);
        }).catch(() => {
            if (active) setCustom([]);
        });
        return () => { active = false; };
    }, [open, custom]);

    useEffect(() => {
        if (!open) return;
        const onPointer = (event: MouseEvent) => {
            const target = event.target as Node;
            if (rootRef.current?.contains(target) || popoverRef.current?.contains(target)) return;
            setOpen(false);
        };
        const onKey = (event: KeyboardEvent) => {
            if (event.key === 'Escape') setOpen(false);
        };
        document.addEventListener('mousedown', onPointer);
        document.addEventListener('keydown', onKey);
        return () => {
            document.removeEventListener('mousedown', onPointer);
            document.removeEventListener('keydown', onKey);
        };
    }, [open]);

    useLayoutEffect(() => {
        if (!open) {
            setPopoverStyle(null);
            return;
        }
        const place = () => {
            const rect = buttonRef.current?.getBoundingClientRect();
            if (!rect) return;
            const viewportW = window.innerWidth;
            const viewportH = window.innerHeight;
            const width = Math.min(POPOVER_WIDTH, viewportW - VIEWPORT_GAP * 2);
            const left = Math.min(Math.max(VIEWPORT_GAP, rect.right - width), viewportW - width - VIEWPORT_GAP);
            const below = viewportH - rect.bottom - VIEWPORT_GAP;
            const above = rect.top - VIEWPORT_GAP;
            const openUp = below < Math.min(POPOVER_MAX_HEIGHT, 240) && above > below;
            const maxHeight = Math.max(160, Math.min(POPOVER_MAX_HEIGHT, (openUp ? above : below) - 6));
            setPopoverStyle(openUp
                ? { position: 'fixed', left, width, maxHeight, bottom: viewportH - rect.top + 6 }
                : { position: 'fixed', left, width, maxHeight, top: rect.bottom + 6 });
        };
        place();
        window.addEventListener('resize', place);
        window.addEventListener('scroll', place, true);
        return () => {
            window.removeEventListener('resize', place);
            window.removeEventListener('scroll', place, true);
        };
    }, [open]);

    const persist = async (next: AgendaNoteTemplate[]) => {
        setBusy(true);
        setError('');
        try {
            const result = await saveAgendaProfile({ noteTemplates: next });
            if (!result.ok) throw new Error(result.error ?? 'No se pudo guardar.');
            setCustom(result.profile?.noteTemplates ?? next);
            return true;
        } catch (err) {
            setError(err instanceof Error ? err.message : 'No se pudo guardar.');
            return false;
        } finally {
            setBusy(false);
        }
    };

    const apply = (body: string) => {
        onApply(applyNoteTemplate(value, body));
        setOpen(false);
    };

    const saveCurrent = async () => {
        const name = (savingName ?? '').trim();
        if (!name || !value.trim() || !custom || atLimit) return;
        const finalName = name.slice(0, 60);
        const key = finalName.toLocaleLowerCase('es');
        const existing = custom.find((item) => item.name.trim().toLocaleLowerCase('es') === key);
        // Con el mismo nombre se reemplaza la plantilla en vez de duplicarla.
        const next = existing
            ? custom.map((item) => (item.id === existing.id ? { ...item, name: finalName, body: value.trim() } : item))
            : [...custom, { id: crypto.randomUUID(), name: finalName, body: value.trim() }];
        if (await persist(next)) setSavingName(null);
    };

    const remove = async (id: string) => {
        if (!custom) return;
        await persist(custom.filter((item) => item.id !== id));
    };

    const canSaveCurrent = value.trim().length > 0 && custom !== null;
    const savingKey = (savingName ?? '').trim().toLocaleLowerCase('es');
    const replacesExisting = Boolean(savingKey) && (custom ?? []).some((item) => item.name.trim().toLocaleLowerCase('es') === savingKey);
    const atLimit = (custom?.length ?? 0) >= MAX_CUSTOM_TEMPLATES && !replacesExisting;

    return (
        <div ref={rootRef} className="relative">
            <button
                ref={buttonRef}
                type="button"
                onClick={() => setOpen((current) => !current)}
                disabled={disabled}
                aria-expanded={open}
                aria-haspopup="dialog"
                className="inline-flex items-center gap-1 border px-2.5 transition-colors hover:bg-(--bg-subtle) disabled:opacity-60 agenda-panel-btn-outline justify-center h-9 rounded-button text-sm font-medium"
                style={{ borderColor: 'var(--border)', color: 'var(--fg-secondary)' }}
            >
                <IconTemplate size={12} aria-hidden /> Plantillas <IconChevronDown size={11} aria-hidden />
            </button>
            {open && popoverStyle && typeof document !== 'undefined' && createPortal(
                <div
                    ref={popoverRef}
                    role="dialog"
                    aria-label="Plantillas de nota"
                    className="z-[1000] overflow-y-auto rounded-xl border p-1.5 shadow-lg"
                    style={{ ...popoverStyle, background: 'var(--surface)', borderColor: 'var(--border)' }}
                >
                    {custom === null ? (
                        <p className="flex items-center gap-1.5 px-2 py-2 text-xs" style={{ color: 'var(--fg-muted)' }}>
                            <IconLoader2 size={12} className="animate-spin" /> Cargando…
                        </p>
                    ) : (
                        <>
                            {custom.length > 0 && (
                                <div className="mb-1">
                                    <p className="px-2 pb-1 pt-1.5 text-[11px] font-semibold uppercase tracking-wide" style={{ color: 'var(--fg-muted)' }}>Tus plantillas</p>
                                    {custom.map((item) => (
                                        <div key={item.id} className="group flex items-center rounded-lg hover:bg-(--bg-subtle)">
                                            <button type="button" onClick={() => apply(item.body)} className="min-w-0 flex-1 truncate px-2 py-1.5 text-left text-sm agenda-panel-fg">
                                                {item.name}
                                            </button>
                                            <button
                                                type="button"
                                                onClick={() => void remove(item.id)}
                                                disabled={busy}
                                                aria-label={`Borrar plantilla ${item.name}`}
                                                className="mr-1 rounded-md p-1 opacity-60 transition hover:opacity-100 disabled:opacity-30"
                                                style={{ color: 'var(--fg-muted)' }}
                                            >
                                                <IconTrash size={13} />
                                            </button>
                                        </div>
                                    ))}
                                </div>
                            )}
                            {builtIn.map((item, index) => {
                                const showHeader = index === 0 || builtIn[index - 1]!.group !== item.group;
                                return (
                                    <div key={item.id}>
                                        {showHeader && (
                                            <p className="px-2 pb-1 pt-2 text-[11px] font-semibold uppercase tracking-wide" style={{ color: 'var(--fg-muted)' }}>
                                                {NOTE_TEMPLATE_GROUP_LABELS[item.group]}
                                                {item.group === rubroGroup ? ' · tu rubro' : ''}
                                            </p>
                                        )}
                                        <button type="button" onClick={() => apply(item.body)} className="w-full rounded-lg px-2 py-1.5 text-left text-sm agenda-panel-fg hover:bg-(--bg-subtle)">
                                            {item.name}
                                        </button>
                                    </div>
                                );
                            })}
                            <div className="mt-1.5 border-t px-1 pt-2" style={{ borderColor: 'var(--border)' }}>
                                {savingName === null ? (
                                    <button
                                        type="button"
                                        onClick={() => setSavingName('')}
                                        disabled={!canSaveCurrent}
                                        className="w-full rounded-lg px-1 py-1.5 text-left text-xs font-semibold disabled:opacity-50"
                                        style={{ color: 'var(--accent-ink)' }}
                                        title={value.trim() ? undefined : 'Escribe la nota primero'}
                                    >
                                        Guardar esta nota como plantilla
                                    </button>
                                ) : (
                                    <div className="flex items-center gap-1.5 pb-1">
                                        <input
                                            autoFocus
                                            value={savingName}
                                            onChange={(event) => setSavingName(event.target.value)}
                                            onKeyDown={(event) => { if (event.key === 'Enter') void saveCurrent(); }}
                                            maxLength={60}
                                            placeholder="Nombre de la plantilla"
                                            className="field-input h-8 min-w-0 flex-1 text-xs"
                                        />
                                        <button
                                            type="button"
                                            onClick={() => void saveCurrent()}
                                            disabled={busy || !savingName.trim() || atLimit}
                                            className="rounded-button px-2.5 py-1.5 text-xs font-semibold disabled:opacity-50"
                                            style={{ background: 'var(--accent)', color: 'var(--accent-contrast)' }}
                                        >
                                            {busy ? <IconLoader2 size={12} className="animate-spin" /> : 'Guardar'}
                                        </button>
                                    </div>
                                )}
                                {savingName !== null && replacesExisting && <p className="px-1 pb-1 text-xs" style={{ color: 'var(--fg-muted)' }}>Reemplazará tu plantilla con ese nombre.</p>}
                                {savingName !== null && atLimit && <p className="px-1 pb-1 text-xs" style={{ color: 'var(--fg-muted)' }}>Llegaste al máximo de {MAX_CUSTOM_TEMPLATES} plantillas. Borra una o usa el nombre de una existente.</p>}
                                {error && <p role="alert" className="px-1 pb-1 text-xs" style={{ color: 'var(--color-error)' }}>{error}</p>}
                            </div>
                        </>
                    )}
                </div>,
                document.body,
            )}
        </div>
    );
}
