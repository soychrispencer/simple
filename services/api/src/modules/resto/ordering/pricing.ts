import { DomainError } from '../../platform/domain/errors.js';
import type { ModifierGroupDto } from '../catalog/service.js';
import type { RestoOrderItemModifier } from '../../../db/schema/resto.js';

/** Tope de un pedido (en unidades menores) para no acercarse al límite de `integer`. */
export const MAX_ORDER_TOTAL_MINOR = 1_000_000_000;

export type PricedLine = {
    basePriceMinor: number;
    unitPriceMinor: number;
    lineTotalMinor: number;
    modifiers: RestoOrderItemModifier[];
};

/**
 * Valida las opciones elegidas contra los grupos del producto y calcula el precio.
 * Reglas: cada opción pertenece a un grupo del producto, sin repetir; cada grupo
 * respeta su mínimo y máximo. El precio unitario es el precio del local más la
 * suma de los extras. Errores de validación con la ruta del ítem para la UI.
 */
export function priceLine(input: {
    itemIndex: number;
    productName: string;
    basePriceMinor: number;
    quantity: number;
    optionIds: readonly string[];
    groups: readonly ModifierGroupDto[];
}): PricedLine {
    const path = `items.${input.itemIndex}`;
    const invalid = (message: string) => new DomainError('validation', message, { fieldErrors: { [path]: message } });

    if (new Set(input.optionIds).size !== input.optionIds.length) {
        throw invalid(`Elegiste una opción repetida en ${input.productName}.`);
    }
    const optionIndex = new Map<string, { group: ModifierGroupDto; name: string; priceDeltaMinor: number; productId?: string | null; available?: boolean }>();
    for (const group of input.groups) {
        for (const option of group.options) optionIndex.set(option.id, { ...option, group });
    }

    const chosen = input.optionIds.map((id) => {
        const match = optionIndex.get(id);
        if (!match) throw invalid(`Una de las opciones de ${input.productName} ya no está disponible. Revisa tu pedido.`);
        if (match.available === false) throw invalid(`Se agotó ${match.name}. Elige otra opción para ${input.productName}.`);
        return match;
    });

    for (const group of input.groups) {
        const count = chosen.filter((item) => item.group.id === group.id).length;
        if (count < group.minSelect) throw invalid(`Elige ${group.name.toLowerCase()} para ${input.productName}.`);
        if (count > group.maxSelect) {
            throw invalid(`En ${group.name.toLowerCase()} de ${input.productName} puedes elegir hasta ${group.maxSelect}.`);
        }
    }

    // Orden estable: el de la carta (grupo y opción), no el del cliente.
    const order = new Map<string, number>();
    input.groups.forEach((group, groupIndex) => group.options.forEach((option, optionIndexInGroup) => {
        order.set(option.id, groupIndex * 1000 + optionIndexInGroup);
    }));
    const modifiers = input.optionIds
        .slice()
        .sort((a, b) => (order.get(a) ?? 0) - (order.get(b) ?? 0))
        .map((id) => {
            const match = optionIndex.get(id)!;
            return { group: match.group.name, option: match.name, priceDeltaMinor: match.priceDeltaMinor, ...(match.productId ? { productId: match.productId } : {}) };
        });

    const unitPriceMinor = input.basePriceMinor + modifiers.reduce((sum, item) => sum + item.priceDeltaMinor, 0);
    const lineTotalMinor = unitPriceMinor * input.quantity;
    if (!Number.isSafeInteger(lineTotalMinor) || lineTotalMinor > MAX_ORDER_TOTAL_MINOR) {
        throw invalid('El pedido supera el monto máximo permitido.');
    }
    return { basePriceMinor: input.basePriceMinor, unitPriceMinor, lineTotalMinor, modifiers };
}

/**
 * Impuesto del pedido en enteros. Con precios con impuesto incluido (Chile), el
 * impuesto se desglosa del subtotal y el total no cambia; si no, se suma.
 * No es una boleta ni un documento tributario: solo informa el desglose.
 */
export function computeTotals(subtotalMinor: number, taxRateBasisPoints: number, pricesIncludeTax: boolean) {
    if (pricesIncludeTax) {
        const taxMinor = Math.round((subtotalMinor * taxRateBasisPoints) / (10_000 + taxRateBasisPoints));
        return { subtotalMinor, taxMinor, totalMinor: subtotalMinor };
    }
    const taxMinor = Math.round((subtotalMinor * taxRateBasisPoints) / 10_000);
    return { subtotalMinor, taxMinor, totalMinor: subtotalMinor + taxMinor };
}
