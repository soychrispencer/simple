import { describe, expect, it } from 'vitest';
import {
    evaluateDeclaredBirthDate,
    extractDatesFromText,
    fingerprintDistance,
    isNearDuplicate,
    summarizeChecks,
} from './kyc-auto-checks.js';

describe('extractDatesFromText', () => {
    it('lee formatos numéricos y con mes en texto', () => {
        const text = `CEDULA DE IDENTIDAD
FECHA DE NACIMIENTO 14 MAR 1994
EMISION 02/05/2022  VENCE 2032-05-02
Nacido el 3 de diciembre de 1988 · 07 DIC/DEC 2001 · 1O.O1.1999`;
        expect(extractDatesFromText(text)).toEqual([
            '1988-12-03',
            '1994-03-14',
            '1999-01-10',
            '2001-12-07',
            '2022-05-02',
            '2032-05-02',
        ]);
    });

    it('descarta fechas imposibles', () => {
        expect(extractDatesFromText('31/02/1990 45/13/2000')).toEqual([]);
    });
});

describe('evaluateDeclaredBirthDate', () => {
    it('marca coincidencia cuando la fecha declarada aparece', () => {
        const r = evaluateDeclaredBirthDate('1994-03-14', 'REPUBLICA DE CHILE NACIMIENTO 14 MAR 1994 NUMERO 12345');
        expect(r.status).toBe('match');
        expect(r.declaredIsMinor).toBe(false);
    });

    it('avisa si no la encuentra y lista lo leído', () => {
        const r = evaluateDeclaredBirthDate('2009-03-14', 'REPUBLICA DE CHILE NACIMIENTO 14 MAR 1994 NUMERO 12345');
        expect(r.status).toBe('not_found');
        expect(r.foundDates).toEqual(['1994-03-14']);
    });

    it('detecta texto ilegible', () => {
        expect(evaluateDeclaredBirthDate('1994-03-14', ' ~ ').status).toBe('no_text');
    });
});

describe('huellas de imagen', () => {
    it('mide la distancia entre huellas', () => {
        expect(fingerprintDistance('ffffffffffffffff', 'ffffffffffffffff')).toBe(0);
        expect(fingerprintDistance('0000000000000000', '000000000000000f')).toBe(4);
        expect(isNearDuplicate('0000000000000000', '00000000000000ff')).toBe(false);
        expect(isNearDuplicate(null, '0000000000000000')).toBe(false);
    });
});

describe('summarizeChecks', () => {
    const okDate = { status: 'match' as const, declared: '1994-03-14', foundDates: ['1994-03-14'], declaredIsMinor: false };
    const okFace = { status: 'same_person' as const, similarity: 0.8, selfieRealScore: 0.9, selfieFaces: 1 };
    const noDup = { sameImageForBoth: false, reusedInOtherProfiles: 0 };

    it('ok cuando todo coincide', () => {
        expect(summarizeChecks({ date: okDate, face: okFace, duplicates: noDup })).toBe('ok');
    });

    it('alerta si la cara es otra o las fotos se reutilizan', () => {
        expect(summarizeChecks({ date: okDate, face: { ...okFace, status: 'different' }, duplicates: noDup })).toBe('alert');
        expect(summarizeChecks({ date: okDate, face: okFace, duplicates: { ...noDup, reusedInOtherProfiles: 1 } })).toBe('alert');
    });

    it('pide revisar si falta información', () => {
        expect(summarizeChecks({ date: { ...okDate, status: 'not_found' }, face: okFace, duplicates: noDup })).toBe('review');
    });
});
