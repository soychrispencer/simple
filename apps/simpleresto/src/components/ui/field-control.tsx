'use client';

import { cloneElement, type ReactElement } from 'react';
import { FormError } from '@simple/ui/panel';

type ControlProps = { id?: string; 'aria-describedby'?: string };

/**
 * Control con su mensaje de error dentro de un `PanelField`.
 * `PanelField` enlaza la etiqueta solo cuando recibe un único hijo: esta pieza lo es,
 * pasa el `id` al control y le asocia el error para lectores de pantalla.
 */
export function FieldControl({ id, error, children }: { id?: string; error?: string | null; children: ReactElement<ControlProps> }) {
    const errorId = id && error ? `${id}-error` : undefined;
    return (
        <>
            {cloneElement(children, { id, 'aria-describedby': errorId })}
            {error ? <div id={errorId}><FormError className="mt-1.5">{error}</FormError></div> : null}
        </>
    );
}
