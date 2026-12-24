'use client';

import { useState } from 'react';
import { IconEye, IconEyeOff, IconLock } from '@tabler/icons-react';

const INPUT_CLASS = 'form-input form-input-has-leading-icon auth-input auth-input--password w-full';

type PasswordInputProps = {
    id: string;
    value: string;
    onChange: (value: string) => void;
    placeholder: string;
    autoComplete: string;
    required?: boolean;
    minLength?: number;
    className?: string;
    /** Sin icono izquierdo (p. ej. reset-password). */
    plain?: boolean;
};

export function PasswordInput({
    id,
    value,
    onChange,
    placeholder,
    autoComplete,
    required,
    minLength,
    className,
    plain = false,
}: PasswordInputProps) {
    const [visible, setVisible] = useState(false);
    return (
        <div className="relative w-full">
            {plain ? null : (
                <IconLock size={16} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-(--fg-muted)" />
            )}
            <input
                id={id}
                type={visible ? 'text' : 'password'}
                autoComplete={autoComplete}
                minLength={minLength}
                value={value}
                onChange={(event) => onChange(event.target.value)}
                className={className ?? (plain ? 'form-input auth-input--password h-11 w-full' : INPUT_CLASS)}
                placeholder={placeholder}
                required={required}
            />
            <button
                type="button"
                onClick={() => setVisible((current) => !current)}
                className="absolute right-3 top-1/2 inline-flex -translate-y-1/2 items-center justify-center rounded-md p-1 text-(--fg-muted)"
                aria-label={visible ? 'Ocultar contraseña' : 'Mostrar contraseña'}
            >
                {visible ? <IconEyeOff size={16} /> : <IconEye size={16} />}
            </button>
        </div>
    );
}
