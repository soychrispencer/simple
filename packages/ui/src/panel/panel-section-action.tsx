'use client';

import { useSyncExternalStore, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

let slot: HTMLElement | null = null;
const listeners = new Set<() => void>();

function setSlot(next: HTMLElement | null) {
    slot = next;
    listeners.forEach((listener) => listener());
}

/** Lugar de los botones en la fila de la sección. Si hay dos en la página, vale el de más abajo. */
export function panelSectionSlotRef(node: HTMLElement | null) {
    if (!node) return;
    setSlot(node);
    return () => {
        if (slot === node) setSlot(null);
    };
}

function subscribe(listener: () => void) {
    listeners.add(listener);
    return () => {
        listeners.delete(listener);
    };
}

/** El botón de la sección va siempre en su fila, bajo el título, aunque lo maneje una lista de más abajo. */
export function PanelSectionAction({ children }: { children: ReactNode }) {
    const target = useSyncExternalStore(subscribe, () => slot, () => null);
    return target ? createPortal(children, target) : null;
}
