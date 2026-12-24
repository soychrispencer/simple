'use client';

import { SimpleAction } from '@simple/ui/layout';
import { PanelScrollShell } from '@simple/ui/panel';

export const AGE_GATE_STORAGE_KEY = 'simplefans_age18_ok';

export function hasConfirmedAge18(): boolean {
    if (typeof window === 'undefined') return false;
    try {
        return window.localStorage.getItem(AGE_GATE_STORAGE_KEY) === 'true';
    } catch {
        return false;
    }
}

export function setConfirmedAge18(): void {
    if (typeof window === 'undefined') return;
    try {
        window.localStorage.setItem(AGE_GATE_STORAGE_KEY, 'true');
    } catch {
        // Ignore storage errors
    }
}

export function AgeGate18Modal({
    open,
    creatorHandle,
    onConfirm,
    onCancel,
}: {
    open: boolean;
    creatorHandle?: string;
    onConfirm: () => void;
    onCancel: () => void;
}) {
    if (!open) return null;
    return (
        <PanelScrollShell ariaLabel="Confirma tu edad" onClose={onCancel} size="md" overlayClassName="modal-overlay--media">
            <div className="grid gap-5 pb-[env(safe-area-inset-bottom)]">
                <div>
                    <h2 className="type-section-title">{creatorHandle ? `@${creatorHandle} publica contenido +18` : '¿Tienes 18 años o más?'}</h2>
                    <p className="mt-2 text-(--fg-muted)">
                        Lo que sigue es solo para mayores de edad. Al entrar aceptas los{' '}
                        <a href="/terminos" target="_blank" className="underline">términos</a> y las{' '}
                        <a href="/contenido" target="_blank" className="underline">normas de contenido</a>.
                    </p>
                </div>
                <div className="grid gap-2">
                    <SimpleAction onClick={() => { setConfirmedAge18(); onConfirm(); }}>Sí, soy mayor de edad</SimpleAction>
                    <button type="button" className="simple-chip simple-chip--soft w-full" onClick={onCancel}>Volver</button>
                </div>
            </div>
        </PanelScrollShell>
    );
}
