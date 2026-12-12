'use client';

import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from 'react';
import { useRouter } from 'next/navigation';
import { IconCornerDownLeft, IconLoader2, IconSearch, IconX } from '@tabler/icons-react';

export const PANEL_COMMAND_PALETTE_EVENT = 'simple:command-palette-open';

export type PanelCommandItem = {
    id: string;
    label: string;
    href: string;
    /** Grupo visible: «Ir a», «Ajustes», «Clientes»… */
    group: string;
    description?: string;
    /** Palabras extra para encontrarlo (sinónimos). */
    keywords?: string;
};

export type PanelCommandPaletteProps = {
    items: PanelCommandItem[];
    /** Búsqueda remota opcional (p. ej. clientes por nombre). */
    search?: (query: string) => Promise<PanelCommandItem[]>;
    placeholder?: string;
};

/** Abre el buscador rápido desde cualquier botón. */
export function openPanelCommandPalette() {
    if (typeof window === 'undefined') return;
    window.dispatchEvent(new Event(PANEL_COMMAND_PALETTE_EVENT));
}

function normalize(value: string): string {
    return value.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
}

function matchesQuery(item: PanelCommandItem, query: string): boolean {
    if (!query) return true;
    const haystack = normalize(`${item.label} ${item.group} ${item.description ?? ''} ${item.keywords ?? ''}`);
    return normalize(query).split(/\s+/).every((word) => haystack.includes(word));
}

/** Buscador rápido del panel: Ctrl+K (o ⌘K) para saltar a cualquier sección, ajuste o cliente. */
export function PanelCommandPalette({ items, search, placeholder = 'Buscar secciones, ajustes o clientes…' }: PanelCommandPaletteProps) {
    const router = useRouter();
    const [open, setOpen] = useState(false);
    const [query, setQuery] = useState('');
    const [remote, setRemote] = useState<PanelCommandItem[]>([]);
    const [searching, setSearching] = useState(false);
    const [activeIndex, setActiveIndex] = useState(0);
    const inputRef = useRef<HTMLInputElement>(null);
    const listRef = useRef<HTMLUListElement>(null);

    const close = useCallback(() => {
        setOpen(false);
        setQuery('');
        setRemote([]);
        setActiveIndex(0);
    }, []);

    useEffect(() => {
        const onKey = (event: KeyboardEvent) => {
            if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
                event.preventDefault();
                setOpen((value) => !value);
            }
        };
        const onOpen = () => setOpen(true);
        window.addEventListener('keydown', onKey);
        window.addEventListener(PANEL_COMMAND_PALETTE_EVENT, onOpen);
        return () => {
            window.removeEventListener('keydown', onKey);
            window.removeEventListener(PANEL_COMMAND_PALETTE_EVENT, onOpen);
        };
    }, []);

    useEffect(() => {
        if (open) window.setTimeout(() => inputRef.current?.focus(), 0);
    }, [open]);

    useEffect(() => {
        if (!open || !search || query.trim().length < 2) {
            setRemote([]);
            setSearching(false);
            return;
        }
        let active = true;
        setSearching(true);
        const timer = window.setTimeout(() => {
            void search(query.trim())
                .then((results) => { if (active) setRemote(results.slice(0, 8)); })
                .catch(() => { if (active) setRemote([]); })
                .finally(() => { if (active) setSearching(false); });
        }, 200);
        return () => {
            active = false;
            window.clearTimeout(timer);
        };
    }, [open, query, search]);

    const results = useMemo(() => {
        const local = items.filter((item) => matchesQuery(item, query));
        return [...local, ...remote];
    }, [items, query, remote]);

    useEffect(() => {
        setActiveIndex(0);
    }, [query, remote]);

    useEffect(() => {
        const node = listRef.current?.querySelector<HTMLElement>(`[data-index="${activeIndex}"]`);
        node?.scrollIntoView({ block: 'nearest' });
    }, [activeIndex]);

    const go = (item: PanelCommandItem | undefined) => {
        if (!item) return;
        close();
        router.push(item.href);
    };

    const onInputKeyDown = (event: ReactKeyboardEvent<HTMLInputElement>) => {
        if (event.key === 'ArrowDown') {
            event.preventDefault();
            setActiveIndex((index) => Math.min(results.length - 1, index + 1));
        } else if (event.key === 'ArrowUp') {
            event.preventDefault();
            setActiveIndex((index) => Math.max(0, index - 1));
        } else if (event.key === 'Enter') {
            event.preventDefault();
            go(results[activeIndex]);
        } else if (event.key === 'Escape') {
            event.preventDefault();
            close();
        }
    };

    if (!open) return null;

    let lastGroup = '';

    return (
        <div className="fixed inset-0 z-[70] flex items-start justify-center px-3 pt-[12vh]" role="dialog" aria-modal="true" aria-label="Buscador rápido">
            <button type="button" className="absolute inset-0 bg-black/40 backdrop-blur-[2px]" aria-label="Cerrar buscador" onClick={close} />
            <div
                className="relative w-full max-w-lg overflow-hidden rounded-2xl border"
                style={{ borderColor: 'var(--border)', background: 'var(--surface)', boxShadow: 'var(--shadow-lg, var(--shadow-md))' }}
            >
                <div className="flex items-center gap-2 border-b px-3" style={{ borderColor: 'var(--border)' }}>
                    <IconSearch size={17} style={{ color: 'var(--fg-muted)' }} aria-hidden />
                    <input
                        ref={inputRef}
                        value={query}
                        onChange={(event) => setQuery(event.target.value)}
                        onKeyDown={onInputKeyDown}
                        placeholder={placeholder}
                        className="h-12 min-w-0 flex-1 bg-transparent text-sm outline-none"
                        style={{ color: 'var(--fg)' }}
                        role="combobox"
                        aria-expanded="true"
                        aria-controls="panel-command-results"
                        aria-activedescendant={results[activeIndex] ? `panel-command-${activeIndex}` : undefined}
                    />
                    {searching ? <IconLoader2 size={15} className="animate-spin" style={{ color: 'var(--fg-muted)' }} aria-hidden /> : null}
                    <button
                        type="button"
                        onClick={close}
                        className="flex size-7 items-center justify-center rounded-lg transition-colors hover:bg-[var(--bg-subtle)]"
                        style={{ color: 'var(--fg-muted)' }}
                        aria-label="Cerrar"
                    >
                        <IconX size={15} />
                    </button>
                </div>
                <ul ref={listRef} id="panel-command-results" role="listbox" className="max-h-[50vh] overflow-y-auto p-1.5">
                    {results.length === 0 ? (
                        <li className="px-3 py-6 text-center text-sm" style={{ color: 'var(--fg-muted)' }}>
                            {searching ? 'Buscando…' : 'No encontramos nada con ese nombre.'}
                        </li>
                    ) : results.map((item, index) => {
                        const showGroup = item.group !== lastGroup;
                        lastGroup = item.group;
                        const active = index === activeIndex;
                        return (
                            <li key={`${item.group}-${item.id}`} role="presentation">
                                {showGroup ? (
                                    <p className="px-2.5 pb-1 pt-2 text-[11px] font-semibold uppercase tracking-[0.05em]" style={{ color: 'var(--fg-muted)' }}>
                                        {item.group}
                                    </p>
                                ) : null}
                                <button
                                    type="button"
                                    id={`panel-command-${index}`}
                                    role="option"
                                    aria-selected={active}
                                    data-index={index}
                                    onMouseMove={() => setActiveIndex(index)}
                                    onClick={() => go(item)}
                                    className="flex w-full items-center justify-between gap-3 rounded-xl px-2.5 py-2 text-left"
                                    style={{ background: active ? 'var(--bg-subtle)' : undefined }}
                                >
                                    <span className="min-w-0">
                                        <span className="block truncate text-sm" style={{ color: 'var(--fg)' }}>{item.label}</span>
                                        {item.description ? (
                                            <span className="block truncate text-xs" style={{ color: 'var(--fg-muted)' }}>{item.description}</span>
                                        ) : null}
                                    </span>
                                    {active ? <IconCornerDownLeft size={14} className="shrink-0" style={{ color: 'var(--fg-muted)' }} aria-hidden /> : null}
                                </button>
                            </li>
                        );
                    })}
                </ul>
            </div>
        </div>
    );
}
