import { describe, expect, it } from 'vitest';
import { buildCreditNoteDte, buildReceiptDte, receiptLines, splitTax } from './dte.js';

const issuer = { rut: '76000000-0', legalName: 'Café SpA', activity: 'Cafetería', activityCode: 561000, address: 'Calle 1', commune: 'Ñuñoa', branchCode: '123' };
const order = { pricesIncludeTax: true, subtotalMinor: 7000, deliveryFeeMinor: 0, discountMinor: 0, totalMinor: 7000, paidByThisMinor: 7000, items: [{ name: 'Latte', quantity: 2, unitPriceMinor: 3500 }] };

describe('documentos tributarios', () => {
    it('desglosa el IVA y siempre suma el total', () => {
        expect(splitTax(1000, 1900)).toEqual({ netMinor: 840, taxMinor: 160, exemptMinor: 0, totalMinor: 1000 });
        for (let total = 1; total < 3000; total += 1) {
            const { netMinor, taxMinor } = splitTax(total, 1900);
            expect(netMinor + taxMinor).toBe(total);
        }
        expect(splitTax(1000, 0)).toEqual({ netMinor: 0, taxMinor: 0, exemptMinor: 1000, totalMinor: 1000 });
    });

    it('detalla los productos solo cuando cuadran con lo cobrado', () => {
        expect(receiptLines([order], [], 7000)).toEqual({ items: [{ name: 'Latte', quantity: 2, unitMinor: 3500 }], discountMinor: 0 });
        expect(receiptLines([{ ...order, deliveryFeeMinor: 2990, discountMinor: 1000, totalMinor: 8990, paidByThisMinor: 8990 }], [], 8990)).toEqual({
            items: [{ name: 'Latte', quantity: 2, unitMinor: 3500 }, { name: 'Despacho a domicilio', quantity: 1, unitMinor: 2990 }], discountMinor: 1000,
        });
        expect(receiptLines([{ ...order, paidByThisMinor: 2000 }], [], 2000).items).toEqual([{ name: 'Consumo en el local', quantity: 1, unitMinor: 2000 }]);
        expect(receiptLines([{ ...order, paidByThisMinor: 3500 }], [{ name: 'Latte', quantity: 1, unitPriceMinor: 3500 }], 3500).items).toEqual([{ name: 'Latte', quantity: 1, unitMinor: 3500 }]);
        // Precios sin impuesto: las líneas no sumarían el total de la boleta.
        expect(receiptLines([{ ...order, pricesIncludeTax: false, totalMinor: 8330, paidByThisMinor: 8330 }], [], 8330).items[0].name).toBe('Consumo en el local');
    });

    it('arma la boleta y su nota de crédito con los nombres del SII', () => {
        const document = { dteType: 39, issuedOn: '2026-12-22', ...splitTax(6000, 1900), lines: { items: [{ name: 'Latte', quantity: 2, unitMinor: 3500 }], discountMinor: 1000 } };
        const receipt = buildReceiptDte(document, issuer) as any;
        expect(receipt.Encabezado.IdDoc).toEqual({ TipoDTE: 39, Folio: 0, FchEmis: '2026-12-22', IndServicio: '3' });
        expect(receipt.Encabezado.Totales).toMatchObject({ MntNeto: 5042, IVA: 958, MntTotal: 6000 });
        expect(receipt.Detalle).toEqual([{ NroLinDet: 1, NmbItem: 'Latte', QtyItem: 2, PrcItem: 3500, MontoItem: 7000 }]);
        expect(receipt.DscRcgGlobal[0]).toMatchObject({ TpoMov: 'D', TpoValor: '$', ValorDR: 1000 });
        const note = buildCreditNoteDte({ ...document, dteType: 61 }, issuer, { dteType: 39, folio: 88, issuedOn: '2026-12-21' }) as any;
        expect(note.Detalle[0].MontoItem).toBe(5042);
        expect(note.Referencia[0]).toMatchObject({ TpoDocRef: '39', FolioRef: '88', FchRef: '2026-12-21', CodRef: '1' });
        const exempt = buildReceiptDte({ dteType: 41, issuedOn: '2026-12-22', ...splitTax(2000, 0), lines: { items: [{ name: 'Pan', quantity: 1, unitMinor: 2000 }], discountMinor: 0 } }, issuer) as any;
        expect(exempt.Encabezado.Totales).toMatchObject({ MntExe: 2000, MntTotal: 2000 });
        expect(exempt.Detalle[0].IndExe).toBe(1);
    });
});
