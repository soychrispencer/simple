import type { RestoFiscalIssuer, RestoFiscalLines } from '../../../db/schema/resto.js';

export const RECEIPT = 39;
export const EXEMPT_RECEIPT = 41;
export const CREDIT_NOTE = 61;

export type FiscalAmounts = { netMinor: number; taxMinor: number; exemptMinor: number; totalMinor: number };

/** Desglosa un total con IVA incluido. Neto redondeado y el IVA es la diferencia, para que siempre sumen. */
export function splitTax(totalMinor: number, taxRateBasisPoints: number): FiscalAmounts {
    if (taxRateBasisPoints === 0) return { netMinor: 0, taxMinor: 0, exemptMinor: totalMinor, totalMinor };
    const netMinor = Math.round((totalMinor * 10_000) / (10_000 + taxRateBasisPoints));
    return { netMinor, taxMinor: totalMinor - netMinor, exemptMinor: 0, totalMinor };
}

type OrderForLines = {
    pricesIncludeTax: boolean;
    subtotalMinor: number;
    deliveryFeeMinor: number;
    discountMinor: number;
    totalMinor: number;
    paidByThisMinor: number;
    items: Array<{ name: string; quantity: number; unitPriceMinor: number }>;
};

/**
 * Detalle de la boleta. Con el pedido completo van sus productos; si se cobró una
 * parte de la cuenta, una sola línea: repartir productos por monto inventaría cantidades.
 */
export function receiptLines(orders: OrderForLines[], split: Array<{ name: string; quantity: number; unitPriceMinor: number }>, amountMinor: number): RestoFiscalLines {
    const sum = (items: Array<{ quantity: number; unitPriceMinor: number }>) => items.reduce((total, item) => total + item.quantity * item.unitPriceMinor, 0);
    const toLine = (item: { name: string; quantity: number; unitPriceMinor: number }) => ({ name: item.name, quantity: item.quantity, unitMinor: item.unitPriceMinor });
    const priced = (items: typeof split) => items.filter((item) => item.unitPriceMinor > 0);
    if (split.length > 0 && sum(split) === amountMinor) return { items: priced(split).map(toLine), discountMinor: 0 };
    if (orders.every((order) => order.pricesIncludeTax && order.paidByThisMinor === order.totalMinor)) {
        const items = [
            ...priced(orders.flatMap((order) => order.items)).map(toLine),
            ...orders.filter((order) => order.deliveryFeeMinor > 0).map((order) => ({ name: 'Despacho a domicilio', quantity: 1, unitMinor: order.deliveryFeeMinor })),
        ];
        const discountMinor = orders.reduce((total, order) => total + order.discountMinor, 0);
        if (items.reduce((total, item) => total + item.quantity * item.unitMinor, 0) - discountMinor === amountMinor) return { items, discountMinor };
    }
    return { items: [{ name: 'Consumo en el local', quantity: 1, unitMinor: amountMinor }], discountMinor: 0 };
}

type DocumentForDte = FiscalAmounts & { dteType: number; issuedOn: string; lines: RestoFiscalLines };

const clip = (value: string, max: number) => value.trim().slice(0, max);

/** Formato de boletas electrónicas del SII, en JSON y con los nombres que usa OpenFactura. */
export function buildReceiptDte(document: DocumentForDte, issuer: RestoFiscalIssuer): Record<string, unknown> {
    const exempt = document.dteType === EXEMPT_RECEIPT;
    return {
        Encabezado: {
            // IndServicio 3: boletas de ventas y servicios.
            IdDoc: { TipoDTE: document.dteType, Folio: 0, FchEmis: document.issuedOn, IndServicio: '3' },
            Emisor: {
                RUTEmisor: issuer.rut,
                RznSocEmisor: clip(issuer.legalName, 100),
                GiroEmisor: clip(issuer.activity, 80),
                ...(issuer.branchCode ? { CdgSIISucur: issuer.branchCode } : {}),
                DirOrigen: clip(issuer.address, 70),
                CmnaOrigen: clip(issuer.commune, 20),
            },
            Receptor: { RUTRecep: '66666666-6' },
            Totales: {
                ...(exempt ? { MntExe: document.exemptMinor } : { MntNeto: document.netMinor, IVA: document.taxMinor }),
                MntTotal: document.totalMinor,
                TotalPeriodo: document.totalMinor,
                VlrPagar: document.totalMinor,
            },
        },
        Detalle: document.lines.items.map((item, index) => ({
            NroLinDet: index + 1,
            ...(exempt ? { IndExe: 1 } : {}),
            NmbItem: clip(item.name, 80),
            QtyItem: item.quantity,
            PrcItem: item.unitMinor,
            MontoItem: item.quantity * item.unitMinor,
        })),
        ...(document.lines.discountMinor > 0 ? {
            DscRcgGlobal: [{ NroLinDR: 1, TpoMov: 'D', GlosaDR: 'Descuento', TpoValor: '$', ValorDR: document.lines.discountMinor, ...(exempt ? { IndExeDR: 1 } : {}) }],
        } : {}),
    };
}

/** Anula por completo una boleta: una línea neta y la referencia al folio original. */
export function buildCreditNoteDte(document: DocumentForDte, issuer: RestoFiscalIssuer, original: { dteType: number; folio: number; issuedOn: string }): Record<string, unknown> {
    const exempt = document.exemptMinor > 0;
    const base = exempt ? document.exemptMinor : document.netMinor;
    return {
        Encabezado: {
            IdDoc: { TipoDTE: CREDIT_NOTE, Folio: 0, FchEmis: document.issuedOn },
            Emisor: {
                RUTEmisor: issuer.rut,
                RznSoc: clip(issuer.legalName, 100),
                GiroEmis: clip(issuer.activity, 80),
                Acteco: issuer.activityCode,
                DirOrigen: clip(issuer.address, 60),
                CmnaOrigen: clip(issuer.commune, 20),
                ...(issuer.branchCode ? { CdgSIISucur: issuer.branchCode } : {}),
            },
            Receptor: {
                RUTRecep: '66666666-6',
                RznSocRecep: 'Consumidor final',
                GiroRecep: 'Particular',
                DirRecep: clip(issuer.address, 70),
                CmnaRecep: clip(issuer.commune, 20),
            },
            Totales: {
                ...(exempt ? { MntExe: document.exemptMinor } : { MntNeto: document.netMinor, TasaIVA: '19', IVA: document.taxMinor }),
                MntTotal: document.totalMinor,
            },
        },
        Detalle: [{ NroLinDet: 1, ...(exempt ? { IndExe: 1 } : {}), NmbItem: 'Anula boleta', QtyItem: 1, PrcItem: base, MontoItem: base }],
        // CodRef 1: anula el documento de referencia.
        Referencia: [{ NroLinRef: 1, TpoDocRef: String(original.dteType), FolioRef: String(original.folio), FchRef: original.issuedOn, CodRef: '1', RazonRef: 'Devolución del cobro' }],
    };
}
