'use client';

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { IconAlertCircle, IconArrowBackUp, IconX } from '@tabler/icons-react';

/**
 * «Deshacer» en vez de «¿Estás seguro?»: la acción se ve hecha al instante y se
 * envía recién cuando pasa el plazo (o antes, si la persona cierra el aviso, sale
 * de la página o hace otra acción). Si toca «Deshacer», no se envía nada.
 */
export type PanelUndoAction = {
    /** Lo que se ve en el aviso: «Cobro eliminado», «Marcada como asistió»… */
    message: string;
    /** Envía la acción. Puede lanzar un error o devolver { ok: false, error }. */
    commit: () => Promise<{ ok: boolean; error?: string } | void>;
    /** Vuelve la pantalla a como estaba (al deshacer o si falla el envío). */
    revert: () => void;
    /** Después de enviar sin errores (recargar datos, avisar a otras vistas…). */
    onCommitted?: () => void;
    /** Mensaje si falla el envío. */
    errorMessage?: string;
    /** Plazo para deshacer. Por defecto, 6 segundos. */
    delayMs?: number;
};

type Pending = PanelUndoAction & { id: number; startedAt: number; timer: ReturnType<typeof setTimeout> };

type PanelUndoContextValue = {
    /** Registra la acción: la pantalla ya debe mostrarla hecha. */
    run: (action: PanelUndoAction) => void;
};

const PanelUndoContext = createContext<PanelUndoContextValue | null>(null);
const DEFAULT_DELAY_MS = 6000;
let undoId = 0;

export function PanelUndoProvider({ children }: { children: ReactNode }) {
    const [current, setCurrent] = useState<Pending | null>(null);
    const [failure, setFailure] = useState<string | null>(null);
    const pendingRef = useRef<Map<number, Pending>>(new Map());

    const send = useCallback(async (id: number) => {
        const action = pendingRef.current.get(id);
        if (!action) return;
        pendingRef.current.delete(id);
        clearTimeout(action.timer);
        setCurrent((shown) => (shown?.id === id ? null : shown));
        let error: string | undefined;
        try {
            const result = await action.commit();
            if (result && result.ok === false) error = result.error || action.errorMessage || 'No pudimos guardar el cambio.';
        } catch (err) {
            error = err instanceof Error && err.message ? err.message : action.errorMessage || 'No pudimos guardar el cambio.';
        }
        if (error) {
            action.revert();
            setFailure(error);
            return;
        }
        action.onCommitted?.();
    }, []);

    const flushAll = useCallback(() => {
        for (const id of [...pendingRef.current.keys()]) void send(id);
    }, [send]);

    const run = useCallback((action: PanelUndoAction) => {
        // Una sola acción a la vista: la anterior se envía ya.
        flushAll();
        setFailure(null);
        const id = ++undoId;
        const delay = action.delayMs ?? DEFAULT_DELAY_MS;
        const pending: Pending = { ...action, id, startedAt: Date.now(), timer: setTimeout(() => void send(id), delay) };
        pendingRef.current.set(id, pending);
        setCurrent(pending);
    }, [flushAll, send]);

    const undo = useCallback((id: number) => {
        const action = pendingRef.current.get(id);
        if (!action) return;
        pendingRef.current.delete(id);
        clearTimeout(action.timer);
        setCurrent(null);
        action.revert();
    }, []);

    // Si la persona cierra la pestaña o cambia de app, lo pendiente se envía antes.
    useEffect(() => {
        const onHide = () => { if (document.visibilityState === 'hidden') flushAll(); };
        window.addEventListener('pagehide', flushAll);
        document.addEventListener('visibilitychange', onHide);
        return () => {
            window.removeEventListener('pagehide', flushAll);
            document.removeEventListener('visibilitychange', onHide);
            flushAll();
        };
    }, [flushAll]);

    useEffect(() => {
        if (!failure) return;
        const timer = setTimeout(() => setFailure(null), 6000);
        return () => clearTimeout(timer);
    }, [failure]);

    const value = useMemo(() => ({ run }), [run]);

    return (
        <PanelUndoContext.Provider value={value}>
            {children}
            <div
                className="pointer-events-none fixed inset-x-0 bottom-[calc(5rem+env(safe-area-inset-bottom))] z-[200] flex justify-center px-4 lg:bottom-6"
                aria-live="polite"
            >
                {current ? (
                    <UndoBar key={current.id} pending={current} onUndo={() => undo(current.id)} onClose={() => void send(current.id)} />
                ) : failure ? (
                    <div role="alert" className="pointer-events-auto flex w-full max-w-md items-center gap-2.5 rounded-xl border px-4 py-3 text-sm shadow-lg" style={{ background: 'var(--color-error-bg)', borderColor: 'var(--color-error-border)', color: 'var(--color-error-text, var(--color-error))' }}>
                        <IconAlertCircle size={16} className="shrink-0" aria-hidden />
                        <span className="flex-1">{failure} Lo dejamos como estaba.</span>
                        <button type="button" onClick={() => setFailure(null)} className="shrink-0 rounded-full p-0.5 opacity-70 hover:opacity-100" aria-label="Cerrar">
                            <IconX size={14} />
                        </button>
                    </div>
                ) : null}
            </div>
        </PanelUndoContext.Provider>
    );
}

function UndoBar({ pending, onUndo, onClose }: { pending: Pending; onUndo: () => void; onClose: () => void }) {
    const delay = pending.delayMs ?? DEFAULT_DELAY_MS;
    return (
        <div
            role="status"
            className="pointer-events-auto relative flex w-full max-w-md items-center gap-3 overflow-hidden rounded-xl px-4 py-3 text-sm shadow-lg"
            style={{ background: 'var(--fg)', color: 'var(--bg)' }}
        >
            <span className="min-w-0 flex-1 truncate">{pending.message}</span>
            <button
                type="button"
                onClick={onUndo}
                className="inline-flex shrink-0 items-center gap-1 rounded-lg px-2 py-1 text-sm font-semibold underline-offset-2 hover:underline"
                style={{ color: 'var(--bg)' }}
            >
                <IconArrowBackUp size={15} aria-hidden /> Deshacer
            </button>
            <button type="button" onClick={onClose} className="shrink-0 rounded-full p-0.5 opacity-70 hover:opacity-100" aria-label="Cerrar aviso">
                <IconX size={14} />
            </button>
            <span
                aria-hidden
                className="absolute bottom-0 left-0 h-0.5"
                style={{ background: 'var(--bg)', opacity: 0.4, animation: `panel-undo-countdown ${delay}ms linear forwards` }}
            />
            <style>{'@keyframes panel-undo-countdown { from { width: 100%; } to { width: 0%; } }'}</style>
        </div>
    );
}

/** El deshacer del panel. Fuera del proveedor devuelve null: ahí se sigue pidiendo confirmación. */
export function useOptionalPanelUndo(): PanelUndoContextValue | null {
    return useContext(PanelUndoContext);
}

export function usePanelUndo(): PanelUndoContextValue {
    const context = useContext(PanelUndoContext);
    if (!context) throw new Error('usePanelUndo debe usarse dentro de PanelUndoProvider');
    return context;
}
