'use client';

import { useEffect, useRef, type ReactNode } from 'react';
import { joinClasses } from '../shared/join-classes';

export type SimpleTabItem<T extends string> = { id: T; label: ReactNode; count?: number | null };

/** Tira de opciones que se desliza en el celular. Sirve para cambiar de parte o para filtrar una lista. */
export function SimpleTabs<T extends string>({ items, value, onChange, label, filter = false, soft = false, bleed = true, className, children }: {
    items: ReadonlyArray<SimpleTabItem<T>>;
    value: T | null;
    onChange: (id: T) => void;
    /** Qué se elige aquí, para lectores de pantalla. */
    label: string;
    /** Filtra una lista en vez de cambiar de parte. */
    filter?: boolean;
    /** Dentro de una tarjeta. */
    soft?: boolean;
    /** Llega hasta el borde de la pantalla. */
    bleed?: boolean;
    className?: string;
    /** Opciones extra al final. */
    children?: ReactNode;
}) {
    const rowRef = useRef<HTMLDivElement>(null);

    // La opción elegida siempre queda a la vista, sin mover la página.
    useEffect(() => {
        const row = rowRef.current;
        const active = row?.querySelector<HTMLElement>('[aria-selected="true"], [aria-pressed="true"]');
        if (!row || !active || row.scrollWidth <= row.clientWidth) return;
        const offset = active.getBoundingClientRect().left - row.getBoundingClientRect().left;
        row.scrollTo({ left: row.scrollLeft + offset - (row.clientWidth - active.offsetWidth) / 2 });
    }, [value]);

    return (
        <div ref={rowRef} className={joinClasses('simple-scroll-row', bleed && '-mx-(--container-pad) px-(--container-pad)', className)}>
            <div role={filter ? 'group' : 'tablist'} aria-label={label} className={joinClasses('simple-group', soft && 'simple-group--soft')}>
            {items.map((item) => {
                const active = item.id === value;
                return (
                    <button
                        key={item.id}
                        type="button"
                        {...(filter ? { 'aria-pressed': active } : { role: 'tab', 'aria-selected': active })}
                        className="simple-chip"
                        onClick={() => onChange(item.id)}
                    >
                        {item.label}
                        {item.count == null ? null : <span className="simple-chip__count">{item.count}</span>}
                    </button>
                );
            })}
            </div>
            {children}
        </div>
    );
}
