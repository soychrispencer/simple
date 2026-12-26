import type { InputHTMLAttributes, ReactNode } from 'react';

type AuthFieldProps = InputHTMLAttributes<HTMLInputElement> & {
    id: string;
    label: string;
    /** Botón al final del campo, como mostrar la contraseña. */
    trailing?: ReactNode;
};

/** Campo de ingreso y registro: el nombre va dentro y sube al escribir, sin desaparecer. */
export function AuthField({ id, label, trailing, ...input }: AuthFieldProps) {
    return (
        <div className="auth-field">
            <input id={id} placeholder=" " {...input} />
            <label htmlFor={id}>{label}</label>
            {trailing}
        </div>
    );
}
