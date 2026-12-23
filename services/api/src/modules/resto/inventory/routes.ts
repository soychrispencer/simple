import type { Context, Hono } from 'hono';
import { getAiUsage, type RestoAi } from '../ai/runs.js';
import { commandContext, parseBody, parseUuid, readJson, requireIdempotencyKey, type RestoRouteKit } from '../shared/http.js';
import { readInvoice } from './invoice.js';
import { produceCommand, setPreparationCommand } from './preparations.js';
import {
    countSchema, createIngredientSchema, documentImageSchema, preparationSchema, produceSchema, purchaseSchema, receiveTransferSchema, recipeSchema, sendTransferSchema,
    shoppingDaysSchema, updateIngredientSchema, wasteSchema,
} from './schemas.js';
import {
    archiveIngredientCommand,
    createIngredientCommand,
    getInventory,
    getProductCosts,
    listMovements,
    listPurchases,
    loadInventoryLocation,
    recordCountCommand,
    recordPurchaseCommand,
    recordWasteCommand,
    setRecipeCommand,
    updateIngredientCommand,
} from './service.js';
import { getShoppingList } from './shopping.js';
import { cancelTransferCommand, listTransfers, receiveTransferCommand, sendTransferCommand } from './transfers.js';

export function registerInventoryRoutes(app: Hono, { db, readActor, runCommand }: RestoRouteKit, ai: RestoAi | null): void {
    const base = '/locations/:locationId/inventory';
    const locationParam = (c: Context) => parseUuid(c.req.param('locationId'), 'Local');
    async function read(c: Context) {
        const actor = await readActor(c);
        c.header('Cache-Control', 'no-store');
        return { actor, location: await loadInventoryLocation(db, actor, locationParam(c)) };
    }

    app.get(base, async (c) => {
        const { actor, location } = await read(c);
        return c.json({ ok: true, data: { ...await getInventory(db, actor, location), ai: await getAiUsage(db, ai, location) } });
    });
    app.get(`${base}/recipes`, async (c) => {
        const { actor, location } = await read(c);
        return c.json({ ok: true, data: await getProductCosts(db, actor, location) });
    });
    app.get(`${base}/purchases`, async (c) => {
        const { actor, location } = await read(c);
        return c.json({ ok: true, data: await listPurchases(db, actor, location) });
    });
    app.get(`${base}/shopping-list`, async (c) => {
        const { actor, location } = await read(c);
        return c.json({ ok: true, data: await getShoppingList(db, actor, location, parseBody(shoppingDaysSchema, c.req.query('days'))) });
    });
    app.get(`${base}/ingredients/:ingredientId/movements`, async (c) => {
        const { actor, location } = await read(c);
        return c.json({ ok: true, data: await listMovements(db, actor, location, parseUuid(c.req.param('ingredientId'), 'Ingrediente')) });
    });

    app.post(`${base}/ingredients`, async (c) => {
        requireIdempotencyKey(c);
        const locationId = locationParam(c);
        const input = parseBody(createIngredientSchema, await readJson(c));
        return runCommand(c, { scope: `CreateIngredient:${locationId}`, request: input, status: 201 }, async (tx, actor) =>
            createIngredientCommand(tx, actor, commandContext(c, actor, locationId), await loadInventoryLocation(tx, actor, locationId), input));
    });
    app.patch(`${base}/ingredients/:ingredientId`, async (c) => {
        const locationId = locationParam(c);
        const ingredientId = parseUuid(c.req.param('ingredientId'), 'Ingrediente');
        const input = parseBody(updateIngredientSchema, await readJson(c));
        return runCommand(c, { scope: `UpdateIngredient:${ingredientId}`, request: input }, async (tx, actor) =>
            updateIngredientCommand(tx, actor, commandContext(c, actor, locationId), await loadInventoryLocation(tx, actor, locationId), ingredientId, input));
    });
    app.post(`${base}/ingredients/:ingredientId/archive`, async (c) => {
        const locationId = locationParam(c);
        const ingredientId = parseUuid(c.req.param('ingredientId'), 'Ingrediente');
        return runCommand(c, { scope: `ArchiveIngredient:${ingredientId}`, request: {} }, async (tx, actor) => {
            await loadInventoryLocation(tx, actor, locationId);
            return archiveIngredientCommand(tx, actor, commandContext(c, actor, locationId), ingredientId);
        });
    });
    app.put(`${base}/recipes/:productId`, async (c) => {
        const locationId = locationParam(c);
        const productId = parseUuid(c.req.param('productId'), 'Producto');
        const input = parseBody(recipeSchema, await readJson(c));
        return runCommand(c, { scope: `SetRecipe:${productId}`, request: input }, async (tx, actor) => {
            await loadInventoryLocation(tx, actor, locationId);
            return setRecipeCommand(tx, actor, commandContext(c, actor, locationId), productId, input);
        });
    });
    app.put(`${base}/preparations/:ingredientId`, async (c) => {
        const locationId = locationParam(c);
        const ingredientId = parseUuid(c.req.param('ingredientId'), 'Ingrediente');
        const input = parseBody(preparationSchema, await readJson(c));
        return runCommand(c, { scope: `SetPreparation:${ingredientId}`, request: input }, async (tx, actor) =>
            setPreparationCommand(tx, actor, commandContext(c, actor, locationId), await loadInventoryLocation(tx, actor, locationId), ingredientId, input));
    });
    app.post(`${base}/preparations/:ingredientId/produce`, async (c) => {
        requireIdempotencyKey(c);
        const locationId = locationParam(c);
        const ingredientId = parseUuid(c.req.param('ingredientId'), 'Ingrediente');
        const input = parseBody(produceSchema, await readJson(c));
        return runCommand(c, { scope: `Produce:${locationId}:${ingredientId}`, request: input, status: 201 }, async (tx, actor) =>
            produceCommand(tx, actor, commandContext(c, actor, locationId), await loadInventoryLocation(tx, actor, locationId), ingredientId, input));
    });
    app.get(`${base}/transfers`, async (c) => {
        const { location } = await read(c);
        return c.json({ ok: true, data: await listTransfers(db, location) });
    });
    app.post(`${base}/transfers`, async (c) => {
        requireIdempotencyKey(c);
        const locationId = locationParam(c);
        const input = parseBody(sendTransferSchema, await readJson(c));
        return runCommand(c, { scope: `SendTransfer:${locationId}`, request: input, status: 201 }, async (tx, actor) =>
            sendTransferCommand(tx, actor, commandContext(c, actor, locationId), await loadInventoryLocation(tx, actor, locationId), input));
    });
    app.post(`${base}/transfers/:transferId/receive`, async (c) => {
        requireIdempotencyKey(c);
        const locationId = locationParam(c);
        const transferId = parseUuid(c.req.param('transferId'), 'Traslado');
        const input = parseBody(receiveTransferSchema, await readJson(c));
        return runCommand(c, { scope: `ReceiveTransfer:${transferId}`, request: input }, async (tx, actor) =>
            receiveTransferCommand(tx, actor, commandContext(c, actor, locationId), await loadInventoryLocation(tx, actor, locationId), transferId, input));
    });
    app.post(`${base}/transfers/:transferId/cancel`, async (c) => {
        requireIdempotencyKey(c);
        const locationId = locationParam(c);
        const transferId = parseUuid(c.req.param('transferId'), 'Traslado');
        return runCommand(c, { scope: `CancelTransfer:${transferId}`, request: {} }, async (tx, actor) =>
            cancelTransferCommand(tx, actor, commandContext(c, actor, locationId), await loadInventoryLocation(tx, actor, locationId), transferId));
    });
    app.post(`${base}/waste`, async (c) => {
        requireIdempotencyKey(c);
        const locationId = locationParam(c);
        const input = parseBody(wasteSchema, await readJson(c));
        return runCommand(c, { scope: `RecordWaste:${locationId}`, request: input, status: 201 }, async (tx, actor) =>
            recordWasteCommand(tx, actor, commandContext(c, actor, locationId), await loadInventoryLocation(tx, actor, locationId), input));
    });
    app.post(`${base}/counts`, async (c) => {
        requireIdempotencyKey(c);
        const locationId = locationParam(c);
        const input = parseBody(countSchema, await readJson(c));
        return runCommand(c, { scope: `RecordCount:${locationId}`, request: input, status: 201 }, async (tx, actor) =>
            recordCountCommand(tx, actor, commandContext(c, actor, locationId), await loadInventoryLocation(tx, actor, locationId), input));
    });
    app.post(`${base}/purchases`, async (c) => {
        requireIdempotencyKey(c);
        const locationId = locationParam(c);
        const input = parseBody(purchaseSchema, await readJson(c));
        return runCommand(c, { scope: `RecordPurchase:${locationId}`, request: input, status: 201 }, async (tx, actor) =>
            recordPurchaseCommand(tx, actor, commandContext(c, actor, locationId), await loadInventoryLocation(tx, actor, locationId), input));
    });
    app.post(`${base}/purchases/read`, async (c) => {
        const { actor, location } = await read(c);
        return c.json({ ok: true, data: await readInvoice(db, ai, actor, location, parseBody(documentImageSchema, await readJson(c))) });
    });
}
