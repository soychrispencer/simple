import type { ExpenseSource } from './finance-api';
import { request, type RestoResult } from './resto-api';

/** Inventario (Fase 12). Cantidades en unidad base; costos en unidad mínima por unidad base. */
export type RestoUnit = 'g' | 'ml' | 'unit';
export type RestoAiUsage = { available: boolean; usedThisMonth: number; monthlyLimit: number };

export type RestoIngredient = {
    id: string;
    name: string;
    unit: RestoUnit;
    onHand: number;
    minimum: number;
    level: 'ok' | 'low' | 'out';
    unitCostMinor: number | null;
    valueMinor: number | null;
    recipes: number;
    /** Su receta, si se prepara en la cocina. null = se compra. */
    preparation: { yieldQuantity: number; items: Array<{ ingredientId: string; quantity: number }> } | null;
    countedAt: string | null;
};
/** Mercadería entre dos locales, vista desde el que consulta. */
export type RestoTransfer = {
    id: string;
    direction: 'out' | 'in';
    otherLocation: string;
    status: 'sent' | 'received' | 'cancelled';
    lines: Array<{ ingredientId: string; name: string; unit: RestoUnit; quantity: number; received: number | null }>;
    note: string | null;
    sentBy: string | null;
    sentAt: string;
    closedBy: string | null;
    closedAt: string | null;
};
export type RestoInventory = { ingredients: RestoIngredient[]; valueMinor: number | null; canSeeCosts: boolean; ai: RestoAiUsage };

export type RestoRecipeItem = { ingredientId: string; optionId: string | null; quantity: number };
export type RestoProductCost = {
    productId: string;
    name: string;
    items: RestoRecipeItem[];
    options: Array<{ id: string; group: string; name: string }>;
    netPriceMinor: number | null;
    costMinor: number | null;
    marginMinor: number | null;
    marginPercent: number | null;
    soldOutByStock: boolean;
};

export type RestoStockMovement = {
    id: string;
    kind: 'sale' | 'sale_reversal' | 'purchase' | 'waste' | 'count' | 'production' | 'transfer_out' | 'transfer_in';
    quantity: number;
    balance: number;
    orderNumber: number | null;
    supplier: string | null;
    reason: string | null;
    by: string | null;
    createdAt: string;
};

export type RestoPurchaseLineInput = { ingredientId: string | null; name: string; unit: RestoUnit; quantity: number; totalMinor: number };
export type RestoPurchase = { id: string; supplier: string | null; documentNumber: string | null; purchasedOn: string; totalMinor: number; lines: RestoPurchaseLineInput[]; by: string | null; createdAt: string };
export type PurchaseInput = { supplier: string | null; documentNumber: string | null; purchasedOn: string; lines: RestoPurchaseLineInput[]; aiRunId: string | null; aiEdited: boolean; payment: { totalMinor: number; dueOn: string | null; paidFrom: ExpenseSource | null } };
export type InvoiceProposal = { aiRunId: string; supplier: string | null; documentNumber: string | null; purchasedOn: string | null; lines: RestoPurchaseLineInput[] };

export type RestoShoppingList = {
    days: number;
    historyDays: number;
    items: Array<{ ingredientId: string; name: string; unit: RestoUnit; onHand: number; minimum: number; expected: number; suggested: number; estimatedCostMinor: number | null }>;
    estimatedTotalMinor: number | null;
};

const base = (locationId: string) => `/locations/${encodeURIComponent(locationId)}/inventory`;
type Id = Promise<RestoResult<{ id: string }>>;

export const inventoryApi = {
    get: (locationId: string) => request<RestoInventory>('GET', base(locationId)),
    recipes: (locationId: string) => request<RestoProductCost[]>('GET', `${base(locationId)}/recipes`),
    setRecipe: (locationId: string, productId: string, items: RestoRecipeItem[]) => request<{ productId: string }>('PUT', `${base(locationId)}/recipes/${productId}`, { body: { items } }),
    movements: (locationId: string, ingredientId: string) => request<RestoStockMovement[]>('GET', `${base(locationId)}/ingredients/${ingredientId}/movements`),
    createIngredient: (locationId: string, input: { name: string; unit: RestoUnit; onHand: number; minimum: number; unitCostMinor: number | null }, key: string): Id =>
        request('POST', `${base(locationId)}/ingredients`, { body: input, idempotencyKey: key }),
    updateIngredient: (locationId: string, ingredientId: string, input: { name?: string; minimum?: number; unitCostMinor?: number | null }): Id =>
        request('PATCH', `${base(locationId)}/ingredients/${ingredientId}`, { body: input }),
    archiveIngredient: (locationId: string, ingredientId: string): Id => request('POST', `${base(locationId)}/ingredients/${ingredientId}/archive`, { body: {} }),
    waste: (locationId: string, input: { ingredientId: string; quantity: number; reason: string }, key: string): Id =>
        request('POST', `${base(locationId)}/waste`, { body: input, idempotencyKey: key }),
    count: (locationId: string, items: Array<{ ingredientId: string; counted: number }>, key: string) =>
        request<{ adjusted: number }>('POST', `${base(locationId)}/counts`, { body: { items }, idempotencyKey: key }),
    purchases: (locationId: string) => request<RestoPurchase[]>('GET', `${base(locationId)}/purchases`),
    purchase: (locationId: string, input: PurchaseInput, key: string) => request<RestoPurchase>('POST', `${base(locationId)}/purchases`, { body: input, idempotencyKey: key }),
    readInvoice: (locationId: string, image: { mimeType: string; data: string }) => request<InvoiceProposal>('POST', `${base(locationId)}/purchases/read`, { body: image }),
    setPreparation: (locationId: string, ingredientId: string, input: { yieldQuantity: number; items: Array<{ ingredientId: string; quantity: number }> }): Id =>
        request('PUT', `${base(locationId)}/preparations/${ingredientId}`, { body: input }),
    produce: (locationId: string, ingredientId: string, input: { batches: number; produced: number }, key: string): Id =>
        request('POST', `${base(locationId)}/preparations/${ingredientId}/produce`, { body: input, idempotencyKey: key }),
    transfers: (locationId: string) => request<RestoTransfer[]>('GET', `${base(locationId)}/transfers`),
    sendTransfer: (locationId: string, input: { toLocationId: string; note: string | null; items: Array<{ ingredientId: string; quantity: number }> }, key: string) =>
        request<RestoTransfer>('POST', `${base(locationId)}/transfers`, { body: input, idempotencyKey: key }),
    receiveTransfer: (locationId: string, transferId: string, input: { items: Array<{ ingredientId: string; received: number }> }, key: string) =>
        request<RestoTransfer>('POST', `${base(locationId)}/transfers/${transferId}/receive`, { body: input, idempotencyKey: key }),
    cancelTransfer: (locationId: string, transferId: string, key: string) =>
        request<RestoTransfer>('POST', `${base(locationId)}/transfers/${transferId}/cancel`, { body: {}, idempotencyKey: key }),
    shoppingList: (locationId: string, days: number) => request<RestoShoppingList>('GET', `${base(locationId)}/shopping-list?days=${days}`),
};
