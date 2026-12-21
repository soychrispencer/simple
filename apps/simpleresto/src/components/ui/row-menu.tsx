'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { IconDots } from '@tabler/icons-react';

export type RowMenuItem = { label: string; icon?: ReactNode; onSelect: () => void; tone?: 'default' | 'danger'; disabled?: boolean };

/** Menú de acciones secundarias de una fila (⋯). Cierra con Escape o al hacer clic afuera. */
export function RowMenu({ label, items, disabled = false }: { label: string; items: RowMenuItem[]; disabled?: boolean }) {
    const [open, setOpen] = useState(false);
    const rootRef = useRef<HTMLDivElement>(null);

    useEffect(() => {
        if (!open) return;
        const onPointer = (event: PointerEvent) => {
            if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
        };
        const onKey = (event: KeyboardEvent) => event.key === 'Escape' && setOpen(false);
        document.addEventListener('pointerdown', onPointer);
        document.addEventListener('keydown', onKey);
        return () => {
            document.removeEventListener('pointerdown', onPointer);
            document.removeEventListener('keydown', onKey);
        };
    }, [open]);

    if (items.length === 0) return null;

    return (
        <div ref={rootRef} className="relative">
            <button
                type="button"
                className="rp-icon-button"
                aria-label={label}
                aria-haspopup="menu"
                aria-expanded={open}
                disabled={disabled}
                onClick={() => setOpen((value) => !value)}
            >
                <IconDots size={18} stroke={2} />
            </button>
            {open ? (
                <div role="menu" className="rp-menu absolute right-0 top-full z-30 mt-1.5 min-w-44 p-1">
                    {items.map((item) => (
                        <button
                            key={item.label}
                            type="button"
                            role="menuitem"
                            disabled={item.disabled}
                            data-tone={item.tone ?? 'default'}
                            className="rp-menu-item flex w-full items-center gap-2.5 px-3 py-2 text-left text-sm"
                            onClick={() => {
                                setOpen(false);
                                item.onSelect();
                            }}
                        >
                            {item.icon}
                            {item.label}
                        </button>
                    ))}
                </div>
            ) : null}
        </div>
    );
}
