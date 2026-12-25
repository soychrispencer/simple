'use client';

import { useSyncExternalStore, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

let slot: HTMLElement | null = null;
const listeners = new Set<() => void>();

function setSlot(next: HTMLElement | null) {
    slot = next;
    listeners.forEach((listener) => listener());
}

/** Lugar de las acciones en la fila del título. La usa `PanelPageHeader`. */
export function panelTitleSlotRef(node: HTMLElement | null) {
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

/** El botón de crear va siempre arriba a la derecha, junto al título, aunque lo maneje una lista de más abajo. */
export function PanelTitleAction({ children }: { children: ReactNode }) {
    const target = useSyncExternalStore(subscribe, () => slot, () => null);
    return target ? createPortal(children, target) : null;
}
