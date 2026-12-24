'use client';

import { createContext, useCallback, useContext, useMemo, useRef, useState, type ReactNode } from 'react';
import { PanelConfirmDialog } from './panel-confirm-dialog';
import { PanelField } from './panel-display';

export type PanelConfirmOptions = {
    title: string;
    message: string;
    confirmLabel?: string;
    cancelLabel?: string;
    tone?: 'danger' | 'default';
};

export type PanelPromptOptions = PanelConfirmOptions & { inputLabel: string; defaultValue?: string; inputType?: 'text' | 'number' };

type PendingConfirm = PanelConfirmOptions & {
    prompt?: Pick<PanelPromptOptions, 'inputLabel' | 'inputType'>;
    resolve: (confirmed: boolean) => void;
};

type PanelConfirmContextValue = {
    confirm: (options: PanelConfirmOptions) => Promise<boolean>;
    /** Pide un dato. Devuelve null si la persona cancela. */
    prompt: (options: PanelPromptOptions) => Promise<string | null>;
};

const PanelConfirmContext = createContext<PanelConfirmContextValue | null>(null);

export function PanelConfirmProvider({ children }: { children: ReactNode }) {
    const [pending, setPending] = useState<PendingConfirm | null>(null);

    const confirm = useCallback((options: PanelConfirmOptions) => {
        return new Promise<boolean>((resolve) => {
            setPending({ ...options, resolve });
        });
    }, []);

    const [input, setInput] = useState('');
    const inputRef = useRef('');
    const updateInput = useCallback((next: string) => {
        inputRef.current = next;
        setInput(next);
    }, []);
    const prompt = useCallback(({ inputLabel, inputType, defaultValue = '', ...options }: PanelPromptOptions) => {
        updateInput(defaultValue);
        return new Promise<string | null>((resolve) => {
            setPending({ ...options, prompt: { inputLabel, inputType }, resolve: (confirmed) => resolve(confirmed ? inputRef.current : null) });
        });
    }, [updateInput]);

    const value = useMemo(() => ({ confirm, prompt }), [confirm, prompt]);

    const close = useCallback(() => {
        setPending((current) => {
            current?.resolve(false);
            return null;
        });
    }, []);

    const accept = useCallback(() => {
        setPending((current) => {
            current?.resolve(true);
            return null;
        });
    }, []);

    return (
        <PanelConfirmContext.Provider value={value}>
            {children}
            {pending ? (
                <PanelConfirmDialog
                    open
                    title={pending.title}
                    message={pending.message}
                    confirmLabel={pending.confirmLabel}
                    cancelLabel={pending.cancelLabel}
                    tone={pending.tone}
                    onClose={close}
                    onConfirm={accept}
                >
                    {pending.prompt ? (
                        <PanelField label={pending.prompt.inputLabel}>
                            <input
                                className="form-input"
                                type={pending.prompt.inputType ?? 'text'}
                                autoFocus
                                value={input}
                                onChange={(event) => updateInput(event.target.value)}
                                onKeyDown={(event) => { if (event.key === 'Enter') accept(); }}
                            />
                        </PanelField>
                    ) : null}
                </PanelConfirmDialog>
            ) : null}
        </PanelConfirmContext.Provider>
    );
}

export function usePanelConfirm(): PanelConfirmContextValue {
    const context = useContext(PanelConfirmContext);
    if (!context) {
        throw new Error('usePanelConfirm debe usarse dentro de PanelConfirmProvider');
    }
    return context;
}
