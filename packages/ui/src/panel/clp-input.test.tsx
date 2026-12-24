// @vitest-environment jsdom
import { act, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { ClpInput } from './clp-input';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root;
let host: HTMLDivElement;
let last = '';

function Field({ initial }: { initial: string }) {
    const [value, setValue] = useState(initial);
    return <ClpInput aria-label="Precio" value={value} onValueChange={(digits) => { last = digits; setValue(digits); }} />;
}

const input = () => host.querySelector('input')!;

function type(text: string, inputType = 'insertText') {
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
    act(() => {
        setter.call(input(), text);
        input().dispatchEvent(new InputEvent('input', { bubbles: true, inputType }));
    });
}

beforeEach(() => {
    host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);
});
afterEach(() => {
    act(() => root.unmount());
    host.remove();
});

describe('ClpInput', () => {
    it('muestra el monto de la base sin decimales', () => {
        act(() => root.render(<Field initial="45000.00" />));
        expect(input().value).toBe('45.000');
    });

    it('al borrar un dígito no lo confunde con decimales', () => {
        act(() => root.render(<Field initial="1234" />));
        type('1.23', 'deleteContentBackward');
        expect(last).toBe('123');
        expect(input().value).toBe('123');
    });

    it('al pegar un monto con decimales los descarta', () => {
        act(() => root.render(<Field initial="" />));
        type('150000.00', 'insertFromPaste');
        expect(last).toBe('150000');
        expect(input().value).toBe('150.000');
    });
});
