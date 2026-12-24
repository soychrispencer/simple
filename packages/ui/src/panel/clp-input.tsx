'use client';

import { useLayoutEffect, useRef, type ChangeEvent, type ComponentPropsWithoutRef } from 'react';
import { formatClpInput, parseClpDigits } from '@simple/utils';

export type ClpInputProps = Omit<ComponentPropsWithoutRef<'input'>, 'type' | 'inputMode' | 'value' | 'onChange'> & {
    /** Monto en pesos; acepta lo que devuelve la base («45000.00»). */
    value: string | number | null | undefined;
    /** Recibe solo dígitos («45000»), o '' si quedó vacío. */
    onValueChange: (digits: string) => void;
};

/** Campo de monto en pesos: muestra «45.000» mientras se escribe y entrega «45000». */
export function ClpInput({ value, onValueChange, ...props }: ClpInputProps) {
    const inputRef = useRef<HTMLInputElement>(null);
    const digitsAfterCaret = useRef<number | null>(null);
    const text = formatClpInput(value);

    // Al reescribir el punto de miles el cursor saltaría al final.
    useLayoutEffect(() => {
        const input = inputRef.current;
        const pending = digitsAfterCaret.current;
        digitsAfterCaret.current = null;
        if (!input || pending === null || document.activeElement !== input) return;
        let position = text.length;
        for (let left = pending; position > 0 && left > 0; position -= 1) {
            if (/\d/.test(text[position - 1]!)) left -= 1;
        }
        input.setSelectionRange(position, position);
    });

    const handleChange = (event: ChangeEvent<HTMLInputElement>) => {
        const raw = event.target.value;
        const caret = event.target.selectionStart ?? raw.length;
        digitsAfterCaret.current = raw.slice(caret).replace(/\D/g, '').length;
        // Solo lo pegado puede traer decimales: al borrar, «1.234» pasa por «1.23» y sigue siendo 123.
        const pasted = (event.nativeEvent as InputEvent).inputType === 'insertFromPaste';
        onValueChange((pasted ? parseClpDigits(raw) : raw.replace(/\D/g, '')).slice(0, 12));
    };

    return <input {...props} ref={inputRef} type="text" inputMode="numeric" autoComplete="off" value={text} onChange={handleChange} />;
}
