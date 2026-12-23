'use client';

import { IconFlame, IconShieldCheck } from '@tabler/icons-react';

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
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 p-4 backdrop-blur-md">
            <div
                className="w-full max-w-md rounded-t-3xl sm:rounded-3xl border p-5 space-y-4 shadow-2xl"
                style={{ borderColor: 'var(--border)', background: 'var(--surface)', color: 'var(--fg)' }}
            >
                <div className="inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-extrabold" style={{ background: 'var(--fans-adult-subtle)', color: 'var(--fans-adult)' }}>
                    <IconFlame size={14} /> Contenido para adultos (+18)
                </div>
                <h2 className="text-lg font-extrabold">
                    {creatorHandle ? `@${creatorHandle} publica contenido +18` : 'Confirma que eres mayor de edad'}
                </h2>
                <p className="text-xs leading-relaxed" style={{ color: 'var(--fg-muted)' }}>
                    Este espacio es solo para mayores de 18 años. Al entrar, confirmas cumplir con la edad mínima de tu país y aceptas los{' '}
                    <a href="/terminos" target="_blank" className="underline">Términos</a> y la{' '}
                    <a href="/contenido" target="_blank" className="underline">Política de contenido</a>.
                </p>
                <div className="rounded-2xl bg-(--bg-subtle) p-3 text-[11px] flex items-center gap-2">
                    <IconShieldCheck size={18} style={{ color: 'var(--accent-ink)' }} className="shrink-0" />
                    <span>Creadores verificados y contenido protegido en Simple.</span>
                </div>
                <div className="flex gap-2">
                    <button
                        type="button"
                        onClick={onCancel}
                        className="h-10 rounded-full border px-5 text-xs font-semibold transition hover:bg-(--bg-subtle)"
                        style={{ borderColor: 'var(--border)' }}
                    >
                        Volver
                    </button>
                    <button
                        type="button"
                        onClick={() => {
                            setConfirmedAge18();
                            onConfirm();
                        }}
                        className="flex-1 h-10 rounded-full text-xs font-extrabold text-white transition hover:opacity-90 cursor-pointer"
                        style={{ background: 'var(--fans-adult)' }}
                    >
                        Soy mayor de 18 años
                    </button>
                </div>
            </div>
        </div>
    );
}
