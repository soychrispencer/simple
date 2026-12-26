import { expect, it } from 'vitest';
import { currencyForTimeZone } from './fans-api';

it.each([
    ['America/Santiago', 'CLP'],
    ['America/Mexico_City', 'MXN'],
    ['America/Argentina/Buenos_Aires', 'ARS'],
    ['America/Bogota', 'COP'],
    ['America/Lima', 'PEN'],
    ['America/Sao_Paulo', 'BRL'],
    ['Europe/Madrid', 'USD'],
    [undefined, 'USD'],
])('%s parte en %s', (zone, currency) => {
    expect(currencyForTimeZone(zone)).toBe(currency);
});
