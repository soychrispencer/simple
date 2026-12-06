'use client';

import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { IconHelpCircle } from '@tabler/icons-react';

/**
 * Ayuda corta junto a un ajuste que confunde: un «?» que abre una explicación
 * con un ejemplo. Se abre con clic o toque (no con el mouse encima, para que
 * funcione igual en el celular) y se cierra con Escape o tocando fuera.
 */
export function PanelHelpTip({ label, children, align = 'start' }: { label: string; children: ReactNode; align?: 'start' | 'end' }) {
    const [open, setOpen] = useState(false);
    // Si no cabe hacia el lado pedido, se abre hacia el otro (campos en la columna derecha).
    const [side, setSide] = useState<'start' | 'end'>(align);
    const rootRef = useRef<HTMLSpanElement>(null);
    const panelId = useId();

    useEffect(() => {
        if (!open) return;
        const onPointer = (event: PointerEvent) => {
            if (rootRef.current && !rootRef.current.contains(event.target as Node)) setOpen(false);
        };
        const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') setOpen(false); };
        document.addEventListener('pointerdown', onPointer);
        document.addEventListener('keydown', onKey);
        return () => {
            document.removeEventListener('pointerdown', onPointer);
            document.removeEventListener('keydown', onKey);
        };
    }, [open]);

    return (
        <span ref={rootRef} className="relative inline-flex align-middle">
            <button
                type="button"
                onClick={(event) => {
                    // Dentro de un <label> el clic no debe enfocar ni marcar el campo.
                    event.preventDefault();
                    event.stopPropagation();
                    const rect = rootRef.current?.getBoundingClientRect();
                    const width = 288;
                    if (rect) {
                        const fitsStart = rect.left + width <= window.innerWidth - 16;
                        const fitsEnd = rect.right - width >= 16;
                        setSide(align === 'start' ? (fitsStart || !fitsEnd ? 'start' : 'end') : (fitsEnd || !fitsStart ? 'end' : 'start'));
                    }
                    setOpen((value) => !value);
                }}
                aria-label={`Ayuda: ${label}`}
                aria-expanded={open}
                aria-controls={panelId}
                className="inline-flex size-5 items-center justify-center rounded-full transition-colors hover:bg-(--bg-subtle)"
                style={{ color: 'var(--fg-muted)' }}
            >
                <IconHelpCircle size={15} aria-hidden />
            </button>
            {open ? (
                <span
                    id={panelId}
                    role="note"
                    className={`absolute top-full z-[120] mt-1.5 block w-72 max-w-[calc(100vw-2rem)] rounded-xl border p-3 text-xs font-normal normal-case leading-relaxed tracking-normal shadow-lg ${side === 'end' ? 'right-0' : 'left-0'}`}
                    style={{ background: 'var(--surface)', borderColor: 'var(--border)', color: 'var(--fg-secondary)' }}
                >
                    {children}
                </span>
            ) : null}
        </span>
    );
}
