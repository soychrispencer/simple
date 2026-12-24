'use client';

import { useId, type InputHTMLAttributes, type ReactNode, type TextareaHTMLAttributes } from 'react';
import { PanelField } from './panel-display.js';
import { PanelSwitch } from './panel-primitives.js';

type FieldText = { label: string; hint?: string; className?: string };

export type PanelTextFieldProps = Omit<InputHTMLAttributes<HTMLInputElement>, 'onChange' | 'value' | 'className'> & FieldText & {
    value: string | number;
    onChange: (value: string) => void;
    /** Clases del campo mismo, por ejemplo `uppercase` en un código. */
    inputClassName?: string;
};

/** Campo de texto con su nombre arriba y, si hace falta, una ayuda abajo. */
export function PanelTextField({ label, hint, className, inputClassName = '', value, onChange, required, ...rest }: PanelTextFieldProps) {
    return (
        <PanelField label={label} hint={hint} required={required} className={className}>
            <input {...rest} required={required} className={`form-input ${inputClassName}`} value={value} onChange={(event) => onChange(event.target.value)} />
        </PanelField>
    );
}

export type PanelAreaFieldProps = Omit<TextareaHTMLAttributes<HTMLTextAreaElement>, 'onChange' | 'value' | 'className'> & FieldText & {
    value: string;
    onChange: (value: string) => void;
};

export function PanelAreaField({ label, hint, className, value, onChange, required, rows = 3, ...rest }: PanelAreaFieldProps) {
    return (
        <PanelField label={label} hint={hint} required={required} className={className}>
            <textarea {...rest} rows={rows} required={required} className="form-textarea" value={value} onChange={(event) => onChange(event.target.value)} />
        </PanelField>
    );
}

export type PanelSelectFieldProps = FieldText & {
    value: string;
    onChange: (value: string) => void;
    options: ReadonlyArray<{ value: string; label: string }>;
    required?: boolean;
    disabled?: boolean;
};

export function PanelSelectField({ label, hint, className, value, onChange, options, required, disabled }: PanelSelectFieldProps) {
    return (
        <PanelField label={label} hint={hint} required={required} className={className}>
            <select required={required} disabled={disabled} className="form-select" value={value} onChange={(event) => onChange(event.target.value)}>
                {options.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
            </select>
        </PanelField>
    );
}

export type PanelSwitchRowProps = {
    title: string;
    detail?: ReactNode;
    checked: boolean;
    onChange: (next: boolean) => void;
    disabled?: boolean;
    /** Lo que se ajusta cuando está encendido. */
    children?: ReactNode;
};

/** Fila con un interruptor: qué hace a la izquierda, encender o apagar a la derecha. */
export function PanelSwitchRow({ title, detail, checked, onChange, disabled, children }: PanelSwitchRowProps) {
    const id = useId();
    return (
        <div className="border-b border-(--border) py-4 last:border-0">
            <div className="flex items-center justify-between gap-4">
                <div className="min-w-0">
                    <p id={id} className="font-semibold">{title}</p>
                    {detail ? <p className="mt-0.5 text-sm text-(--fg-muted)">{detail}</p> : null}
                </div>
                <PanelSwitch checked={checked} onChange={onChange} disabled={disabled} ariaLabel={title} />
            </div>
            {checked && children ? <div role="group" aria-labelledby={id} className="mt-4 grid gap-4 sm:grid-cols-2">{children}</div> : null}
        </div>
    );
}
