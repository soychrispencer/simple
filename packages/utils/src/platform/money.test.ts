import { describe, expect, it } from 'vitest';
import {
    MoneyError,
    addMoney,
    compareMoney,
    formatMoney,
    money,
    multiplyMoney,
    parseMoneyInput,
    percentOfMoney,
    subtractMoney,
    sumMoney,
} from './money';

describe('Money', () => {
    it('rechaza montos no enteros y monedas desconocidas', () => {
        expect(() => money(10.5, 'CLP')).toThrow(MoneyError);
        expect(() => money(Number.MAX_SAFE_INTEGER + 1, 'CLP')).toThrow(MoneyError);
        expect(() => money(100, 'EUR' as never)).toThrow(MoneyError);
    });

    it('suma, resta y multiplica en enteros', () => {
        const latte = money(3500, 'CLP');
        const extra = money(600, 'CLP');
        expect(addMoney(latte, extra).amountMinor).toBe(4100);
        expect(subtractMoney(latte, extra).amountMinor).toBe(2900);
        expect(multiplyMoney(latte, 3).amountMinor).toBe(10500);
        expect(sumMoney([latte, extra, extra], 'CLP').amountMinor).toBe(4700);
        expect(() => multiplyMoney(latte, 1.5)).toThrow(MoneyError);
    });

    it('no mezcla monedas', () => {
        expect(() => addMoney(money(100, 'CLP'), money(100, 'USD'))).toThrow(MoneyError);
        expect(() => compareMoney(money(100, 'CLP'), money(100, 'USD'))).toThrow(MoneyError);
    });

    it('evita errores de float en sumas de centavos', () => {
        const dime = money(10, 'USD');
        const twenty = money(20, 'USD');
        expect(addMoney(dime, twenty).amountMinor).toBe(30);
    });

    it('calcula porcentajes en puntos básicos con redondeo half-up', () => {
        expect(percentOfMoney(money(4500, 'CLP'), 1000).amountMinor).toBe(450);
        expect(percentOfMoney(money(1999, 'CLP'), 1900).amountMinor).toBe(380);
        expect(percentOfMoney(money(1250, 'USD'), 1250).amountMinor).toBe(156);
    });

    it('interpreta montos escritos por personas', () => {
        expect(parseMoneyInput('4.500', 'CLP')?.amountMinor).toBe(4500);
        expect(parseMoneyInput('$ 12.990', 'CLP')?.amountMinor).toBe(12990);
        expect(parseMoneyInput('12,50', 'USD')?.amountMinor).toBe(1250);
        expect(parseMoneyInput('1.234,5', 'USD')?.amountMinor).toBe(123450);
        expect(parseMoneyInput('1,234.56', 'USD')?.amountMinor).toBe(123456);
        expect(parseMoneyInput('abc', 'CLP')).toBeNull();
    });

    it('formatea según la moneda', () => {
        expect(formatMoney(money(4500, 'CLP'))).toMatch(/4\.500/);
        expect(formatMoney(money(1250, 'USD'))).toBe('$12.50');
    });
});
