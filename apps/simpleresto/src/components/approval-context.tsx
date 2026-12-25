'use client';

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { PanelButton, PanelField, PanelScrollModal } from '@simple/ui/panel';
import { useResto } from '@/components/resto-context';
import { FieldControl } from '@/components/ui/field-control';
import type { RestoResult } from '@/lib/resto-api';

type Action = (pin?: string) => Promise<RestoResult<unknown>>;
type Pending = { title: string; run: Action; resolve: (result: RestoResult<unknown> | null) => void };
type ApprovalValue = {
    /** Puede hacerlo, sola o con la clave de quien administra. */
    allows: (permission: string) => boolean;
    /** Ejecuta la acción; si falta el permiso, pide antes la clave. `null` = se arrepintió. */
    approve: <T>(permission: string, title: string, run: (pin?: string) => Promise<RestoResult<T>>) => Promise<RestoResult<T> | null>;
};

const Ctx = createContext<ApprovalValue | null>(null);

export function ApprovalProvider({ children }: { children: ReactNode }) {
    const { state, can } = useResto();
    const approvals = state.status === 'ready' && state.context.approvals;
    const [pending, setPending] = useState<Pending | null>(null);
    const approve = useCallback((permission: string, title: string, run: Action) => (can(permission)
        ? run()
        : new Promise<RestoResult<unknown> | null>((resolve) => setPending({ title, run, resolve }))), [can]);
    const value = useMemo(() => ({ allows: (permission: string) => can(permission) || approvals, approve: approve as ApprovalValue['approve'] }), [approvals, approve, can]);
    return (
        <Ctx.Provider value={value}>
            {children}
            {pending ? <ApprovalModal pending={pending} onDone={(result) => { setPending(null); pending.resolve(result); }} /> : null}
        </Ctx.Provider>
    );
}

export function useApproval(): ApprovalValue {
    const value = useContext(Ctx);
    if (!value) throw new Error('useApproval debe usarse dentro de ApprovalProvider');
    return value;
}

function ApprovalModal({ pending, onDone }: { pending: Pending; onDone: (result: RestoResult<unknown> | null) => void }) {
    const [pin, setPin] = useState('');
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const input = useRef<HTMLInputElement>(null);
    // Mientras se comprueba, el campo está bloqueado y pierde el foco: se devuelve para reintentar.
    useEffect(() => { if (error && !busy) input.current?.focus(); }, [error, busy]);

    async function submit(event: FormEvent) {
        event.preventDefault();
        if (busy) return;
        if (pin.length < 4) return setError('Escribe la clave completa.');
        setBusy(true);
        const result = await pending.run(pin);
        setBusy(false);
        if (!result.ok && ['pin_wrong', 'pin_locked'].includes(String(result.error.details?.reason))) {
            setPin('');
            return setError(result.error.message);
        }
        onDone(result);
    }

    return (
        <PanelScrollModal open onClose={() => (busy ? undefined : onDone(null))} title={pending.title} size="sm">
            <form onSubmit={submit} noValidate className="grid gap-5">
                <p className="text-sm text-fg-secondary">Pide a quien administra el local que escriba su clave. Queda registrado quién lo autorizó.</p>
                <PanelField label="Clave de autorización">
                    <FieldControl error={error}>
                        <input ref={input} className="form-input rs-pin" type="password" inputMode="numeric" autoComplete="off" autoFocus maxLength={6} value={pin} disabled={busy} aria-invalid={Boolean(error)} onChange={(event) => { setPin(event.target.value.replace(/\D/g, '')); setError(null); }} />
                    </FieldControl>
                </PanelField>
                <PanelButton type="submit" variant="primary" className="h-12 w-full" loading={busy}>Autorizar</PanelButton>
            </form>
        </PanelScrollModal>
    );
}
