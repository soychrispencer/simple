import type { RestoUnit } from './inventory-api';

/** Unidades en que se escribe y se muestra cada cantidad. El servidor siempre recibe la base. */
export type DisplayUnit = { id: string; label: string; unit: RestoUnit; factor: number };
export const DISPLAY_UNITS: DisplayUnit[] = [
    { id: 'kg', label: 'kg', unit: 'g', factor: 1000 },
    { id: 'g', label: 'g', unit: 'g', factor: 1 },
    { id: 'l', label: 'L', unit: 'ml', factor: 1000 },
    { id: 'ml', label: 'ml', unit: 'ml', factor: 1 },
    { id: 'unit', label: 'un.', unit: 'unit', factor: 1 },
];
export const UNIT_KIND: Record<RestoUnit, string> = { g: 'Por peso', ml: 'Por volumen', unit: 'Por unidad' };
/** La unidad en que se conversa el precio: el kilo, el litro o la unidad. */
export const PRICE_UNIT: Record<RestoUnit, { label: string; factor: number }> = { g: { label: 'kg', factor: 1000 }, ml: { label: 'litro', factor: 1000 }, unit: { label: 'unidad', factor: 1 } };

export const unitsFor = (unit: RestoUnit) => DISPLAY_UNITS.filter((item) => item.unit === unit);
export const displayUnit = (id: string) => DISPLAY_UNITS.find((item) => item.id === id) ?? DISPLAY_UNITS[0];
/** Kilos o litros desde mil; bajo eso, gramos o mililitros. */
export function bestUnit(quantity: number, unit: RestoUnit): DisplayUnit {
    const [large, small] = unitsFor(unit);
    return !small || Math.abs(quantity) >= 1000 ? large : small;
}

const plain = (value: number) => new Intl.NumberFormat('es-CL', { maximumFractionDigits: 3 }).format(value);
export function formatQuantity(quantity: number, unit: RestoUnit): string {
    const shown = bestUnit(quantity, unit);
    return `${plain(quantity / shown.factor)} ${shown.label}`;
}
export const quantityText = (quantity: number, shown: DisplayUnit) => plain(quantity / shown.factor);

/** "1,5" y "1.5" son uno y medio; "1.500" son mil quinientos. null = vacío o no se entiende. */
export function parseNumber(text: string): number | null {
    const value = text.trim().replace(/\s/g, '');
    if (!value) return null;
    const normalized = value.includes(',') || /^\d{1,3}(\.\d{3})+$/.test(value) ? value.replace(/\./g, '').replace(',', '.') : value;
    return /^\d+(\.\d+)?$/.test(normalized) ? Number(normalized) : null;
}
/** Cantidad escrita → unidad base. */
export function parseQuantity(text: string, shown: DisplayUnit): number | null {
    const value = parseNumber(text);
    return value === null ? null : Math.round(value * shown.factor * 1000) / 1000;
}
