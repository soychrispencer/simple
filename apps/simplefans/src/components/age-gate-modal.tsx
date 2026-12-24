'use client';

import { IconFlame, IconShieldCheck } from '@tabler/icons-react';
import { PanelButton, PanelScrollShell } from '@simple/ui/panel';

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
            <div className="space-y-4 pb-[env(safe-area-inset-bottom)]">
                <div className="inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-bold bg-(--fans-adult-subtle) text-(--fans-adult)">
                    <IconFlame size={14} /> Contenido para adultos (+18)
                </div>
                <h2 className="text-lg font-bold">
                    {creatorHandle ? `@${creatorHandle} publica contenido +18` : 'Confirma que eres mayor de edad'}
                </h2>
                <p className="text-xs leading-relaxed text-(--fg-muted)">
                    Este espacio es solo para mayores de 18 años. Al entrar, confirmas cumplir con la edad mínima de tu país y aceptas los{' '}
                    <a href="/terminos" target="_blank" className="underline">Términos</a> y la{' '}
                    <a href="/contenido" target="_blank" className="underline">Política de contenido</a>.
                </p>
                <div className="rounded-2xl bg-(--bg-subtle) p-3 text-2xs flex items-center gap-2">
                    <IconShieldCheck size={18} className="shrink-0 text-(--accent-ink)" />
                    <span>Creadores verificados y contenido protegido en Simple.</span>
                </div>
                <div className="modal-actions">
                    <PanelButton variant="secondary" onClick={onCancel}>
                        Volver
                    </PanelButton>
                    <button
                        type="button"
                        onClick={() => {
                            setConfirmedAge18();
                            onConfirm();
                        }}
                        className="h-10 cursor-pointer rounded-button bg-(--fans-adult) px-5 text-sm font-medium text-white transition hover:opacity-90"
                    >
                        Soy mayor de 18 años
                    </button>
                </div>
            </div>
        </PanelScrollShell>
    );
}
