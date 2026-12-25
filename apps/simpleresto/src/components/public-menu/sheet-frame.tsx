'use client';

import { useEffect, useRef, type ReactNode } from 'react';
import { IconX } from '@tabler/icons-react';

/** Hoja inferior en el teléfono y diálogo centrado en pantallas grandes. */
export function SheetFrame({ label, onClose, children }: { label: string; onClose: () => void; children: ReactNode }) {
    const panelRef = useRef<HTMLDivElement>(null);
    const closeRef = useRef(onClose);
    useEffect(() => {
        closeRef.current = onClose;
    });

    useEffect(() => {
        const opener = document.activeElement as HTMLElement | null;
        panelRef.current?.focus();
        const onKey = (event: KeyboardEvent) => {
            if (event.key === 'Escape') closeRef.current();
        };
        document.addEventListener('keydown', onKey);
        const previous = document.body.style.overflow;
        document.body.style.overflow = 'hidden';
        return () => {
            document.removeEventListener('keydown', onKey);
            document.body.style.overflow = previous;
            opener?.focus?.({ preventScroll: true });
        };
    }, []);

    return (
        <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-6" role="dialog" aria-modal="true" aria-label={label}>
            <button type="button" tabIndex={-1} className="rm-backdrop absolute inset-0" onClick={onClose} aria-label="Cerrar" />
            <div ref={panelRef} tabIndex={-1} className="rm-sheet relative flex max-h-[92dvh] w-full flex-col overflow-hidden rounded-t-[28px] outline-none sm:max-w-lg sm:rounded-[28px]">
                <button type="button" onClick={onClose} className="rm-sheet-close absolute right-4 top-4 z-10 inline-flex h-9 w-9 items-center justify-center rounded-full" aria-label="Cerrar">
                    <IconX size={18} stroke={2} />
                </button>
                {children}
            </div>
        </div>
    );
}
