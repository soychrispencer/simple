'use client';

import { useState } from 'react';
import { IconEye, IconEyeOff } from '@tabler/icons-react';
import { AuthField } from './auth-field';

type PasswordInputProps = {
    id: string;
    label: string;
    value: string;
    onChange: (value: string) => void;
    autoComplete: string;
    required?: boolean;
    minLength?: number;
};

export function PasswordInput({ onChange, ...input }: PasswordInputProps) {
    const [visible, setVisible] = useState(false);
    const Icon = visible ? IconEyeOff : IconEye;
    return (
        <AuthField
            {...input}
            type={visible ? 'text' : 'password'}
            onChange={(event) => onChange(event.target.value)}
            trailing={(
                <button type="button" onClick={() => setVisible((current) => !current)} aria-label={visible ? 'Ocultar contraseña' : 'Mostrar contraseña'}>
                    <Icon size={18} aria-hidden="true" />
                </button>
            )}
        />
    );
}
