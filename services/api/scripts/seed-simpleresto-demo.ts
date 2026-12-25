#!/usr/bin/env tsx
/**
 * Local de demostración de SimpleResto, solo para una base local.
 * Un mes de ventas, turno abierto, pedidos en curso, inventario, clientes y reservas.
 * Repetirlo borra y vuelve a crear los datos de este negocio demo; no toca ningún otro.
 *
 * Cuenta: demo.resto@simpleresto.test · clave: DemoSimpleResto123!
 */
import { randomBytes } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import bcrypt from 'bcryptjs';
import { eq } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import { accounts, accountUsers, userPlatformAccess, users } from '../src/db/schema.js';
import {
    restoCategories, restoCustomers, restoIngredients, restoIngredientStock, restoLocations, restoOffers, restoOrderItems, restoOrders,
    restoPaymentOrders, restoPayments, restoProducts, restoRecipeItems, restoReservations, restoShifts, restoTables,
} from '../src/db/schema/resto.js';

const EMAIL = 'demo.resto@simpleresto.test';
const PASSWORD = 'DemoSimpleResto123!';
const apiRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
for (const file of [path.join(apiRoot, '.env'), path.join(apiRoot, '.env.local')]) {
    if (!existsSync(file)) continue;
    for (const line of readFileSync(file, 'utf8').split(/\r?\n/)) {
        const match = /^([A-Z0-9_]+)=(.*)$/.exec(line.trim());
        if (match && !process.env[match[1]]) process.env[match[1]] = match[2].trim().replace(/^"|"$/g, '');
    }
}
const url = process.env.DATABASE_URL ?? '';
if (!/@(localhost|127\.0\.0\.1|\[::1\])[:/]/.test(url)) {
    console.error('Este seeder solo se ejecuta contra una base de datos local.');
    process.exit(1);
}

const token = () => randomBytes(18).toString('base64url');
/** Secuencia fija: cada ejecución crea el mismo local. */
let seed = 20261222;
const random = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
const pick = <T>(list: readonly T[]): T => list[Math.floor(random() * list.length)];

const MENU: Record<string, Array<[string, number, string]>> = {
    Entradas: [['Empanadas de pino', 5900, 'Tres unidades, horneadas al momento.'], ['Ceviche de reineta', 9800, 'Limón sutil, cilantro y camote.'], ['Tabla de quesos', 12900, 'Quesos del sur, miel y frutos secos.']],
    Fondos: [['Lomo a lo pobre', 15900, 'Papas fritas, cebolla y huevo.'], ['Pastel de choclo', 10900, 'Receta de la casa, en greda.'], ['Salmón a la plancha', 14900, 'Con puré rústico.'], ['Ñoquis al pesto', 9900, 'Hechos a mano.'], ['Hamburguesa Barrio', 9500, 'Doble carne, cheddar y tocino.']],
    Postres: [['Leche asada', 3900, ''], ['Volcán de chocolate', 5200, 'Con helado de vainilla.']],
    Bebidas: [['Limonada menta jengibre', 3500, ''], ['Agua mineral', 2200, ''], ['Bebida en lata', 2500, '']],
    Bar: [['Pisco sour', 5500, ''], ['Schop artesanal', 4200, '500 ml.'], ['Copa de carmenere', 4900, '']],
    Cafetería: [['Espresso', 2200, ''], ['Cappuccino', 3200, '']],
};

async function main() {
    const client = postgres(url, { max: 1 });
    const db = drizzle(client);
    const passwordHash = await bcrypt.hash(PASSWORD, 10);
    let [user] = await db.select().from(users).where(eq(users.email, EMAIL)).limit(1);
    if (!user) [user] = await db.insert(users).values({ email: EMAIL, name: 'Camila Rojas', passwordHash, role: 'user', status: 'verified', signupApp: 'simpleresto' }).returning();
    let [account] = await db.select().from(accounts).where(eq(accounts.ownerUserId, user.id)).limit(1);
    if (!account) [account] = await db.insert(accounts).values({ name: 'Bistró Barrio', ownerUserId: user.id, isPersonal: true }).returning();
    await db.insert(accountUsers).values({ accountId: account.id, userId: user.id, role: 'owner', isDefault: true }).onConflictDoNothing();
    await db.insert(userPlatformAccess).values({ userId: user.id, app: 'simpleresto', role: 'user', status: 'active', activatedAt: new Date() }).onConflictDoNothing();

    await db.transaction(async (tx) => {
        const accountId = account.id;
        // Todo lo del negocio demo cuelga de estas tablas.
        for (const table of [restoLocations, restoProducts, restoCategories, restoIngredients, restoCustomers]) await tx.delete(table).where(eq(table.accountId, accountId));

        const [location] = await tx.insert(restoLocations).values({
            accountId, name: 'Bistró Barrio', slug: 'bistro-barrio-demo', businessType: 'restaurant', countryCode: 'CL', currency: 'CLP', timezone: 'America/Santiago',
            addressLine: 'Av. Italia 1234, Providencia', phone: '+56 2 2345 6789',
            settings: { capabilities: { hasTables: true, hasDelivery: false, hasInventory: true, hasKitchen: true }, publicMenu: true, taxRateBasisPoints: 1900, pricesIncludeTax: true, tipSuggestionPercent: 10 },
        }).returning();
        const at = { accountId, locationId: location.id };

        const products: Array<{ id: string; name: string; price: number; weight: number }> = [];
        for (const [position, [name, list]] of Object.entries(MENU).entries()) {
            const [category] = await tx.insert(restoCategories).values({ accountId, name, position }).returning();
            for (const [index, [product, price, description]] of list.entries()) {
                const [row] = await tx.insert(restoProducts).values({ accountId, categoryId: category.id, name: product, description: description || null, status: 'published', position: index }).returning();
                await tx.insert(restoOffers).values({ accountId, productId: row.id, locationId: location.id, amountMinor: price, currency: 'CLP' });
                products.push({ id: row.id, name: product, price, weight: 1 + random() * 5 });
            }
        }
        const pool = products.flatMap((product) => Array.from({ length: Math.round(product.weight * 2) }, () => product));

        const tables = await tx.insert(restoTables).values(Array.from({ length: 12 }, (_, index) => ({ ...at, name: `Mesa ${index + 1}`, zone: index < 8 ? 'Salón' : 'Terraza', capacity: pick([2, 4, 4, 6]), publicToken: token(), position: index }))).returning();
        const customers = await tx.insert(restoCustomers).values([
            ['Ignacia Muñoz', '+56911110001', 14], ['Tomás Herrera', '+56911110002', 6], ['Valentina Soto', '+56911110003', 21], ['Matías Fuentes', '+56911110004', 2], ['Josefa Araya', '+56911110005', 9],
        ].map(([name, phone, points]) => ({ accountId, name: String(name), phone: String(phone), points: Number(points), consentAt: new Date(), consentSource: 'guest' as const, marketingAt: Number(points) > 5 ? new Date() : null }))).returning();

        const minute = 60_000;
        const now = Date.now();
        let number = 0;
        async function order(input: { placed: number; status: string; tableIndex: number | null; shiftId?: string; paid: boolean; customerId?: string | null }) {
            const lines = new Map<string, { product: (typeof products)[number]; quantity: number }>();
            for (let index = 0; index < 2 + Math.floor(random() * 4); index += 1) {
                const product = pick(pool);
                lines.set(product.id, { product, quantity: (lines.get(product.id)?.quantity ?? 0) + 1 });
            }
            const items = [...lines.values()];
            const total = items.reduce((sum, line) => sum + line.product.price * line.quantity, 0);
            const when = (minutes: number) => new Date(Math.min(input.placed + minutes * minute, now));
            const reached = (...states: string[]) => states.includes(input.status);
            const table = input.tableIndex === null ? null : tables[input.tableIndex];
            number += 1;
            const [row] = await tx.insert(restoOrders).values({
                ...at, tableId: table?.id ?? null, tableName: table?.name ?? null, number, channel: table ? 'table' : pick(['counter', 'takeaway']), status: input.status, trackingToken: token(),
                customerId: input.customerId ?? null, currency: 'CLP', pricesIncludeTax: true, subtotalMinor: total, taxMinor: Math.round(total - total / 1.19), totalMinor: total, paidMinor: input.paid ? total : 0,
                createdByUserId: user.id, itemCount: items.reduce((sum, line) => sum + line.quantity, 0), placedAt: new Date(input.placed),
                acceptedAt: reached('received') ? null : when(2), readyAt: reached('ready', 'served', 'closed') ? when(12 + random() * 12) : null, servedAt: reached('served', 'closed') ? when(26) : null,
                paidAt: input.paid ? when(55) : null, closedAt: reached('closed') ? when(56) : null,
            }).returning();
            await tx.insert(restoOrderItems).values(items.map((line, position) => ({ orderId: row.id, productId: line.product.id, name: line.product.name, basePriceMinor: line.product.price, unitPriceMinor: line.product.price, quantity: line.quantity, lineTotalMinor: line.product.price * line.quantity, position })));
            if (!input.paid) return total;
            const method = pick(['cash', 'card_manual', 'card_manual', 'other'] as const);
            const tip = table && random() > 0.3 ? Math.round(total * 0.1) : 0;
            const [payment] = await tx.insert(restoPayments).values({ ...at, shiftId: input.shiftId ?? null, tableName: table?.name ?? null, method, status: 'captured', amountMinor: total, tipMinor: tip, tipUserId: tip ? user.id : null, currency: 'CLP', createdByUserId: user.id, capturedAt: when(55), createdAt: when(55) }).returning();
            await tx.insert(restoPaymentOrders).values({ paymentId: payment.id, orderId: row.id, amountMinor: total });
            return method === 'cash' ? total + tip : 0;
        }

        for (let day = 35; day >= 1; day -= 1) {
            const opened = now - day * 24 * 60 * minute;
            const [shift] = await tx.insert(restoShifts).values({ ...at, status: 'closed', currency: 'CLP', openingFloatMinor: 50_000, expectedCashMinor: 50_000, countedCashMinor: 50_000, openedByUserId: user.id, openedAt: new Date(opened - 300 * minute), closedByUserId: user.id, closedAt: new Date(opened + 240 * minute) }).returning();
            let cash = 50_000;
            for (let index = 0; index < 10 + Math.floor(random() * 9); index += 1) cash += await order({ placed: opened - 290 * minute + random() * 460 * minute, status: 'closed', tableIndex: random() > 0.35 ? Math.floor(random() * tables.length) : null, shiftId: shift.id, paid: true, customerId: random() > 0.7 ? pick(customers).id : null });
            await tx.update(restoShifts).set({ expectedCashMinor: cash, countedCashMinor: cash - (day % 6 === 0 ? 1000 : 0) }).where(eq(restoShifts.id, shift.id));
        }
        const [open] = await tx.insert(restoShifts).values({ ...at, status: 'open', currency: 'CLP', openingFloatMinor: 50_000, openedByUserId: user.id, openedAt: new Date(now - 240 * minute) }).returning();
        for (let index = 0; index < 9; index += 1) await order({ placed: now - (90 + random() * 130) * minute, status: 'closed', tableIndex: random() > 0.4 ? index : null, shiftId: open.id, paid: true });
        const live: Array<[string, number, number | null]> = [['received', 3, 1], ['received', 1, null], ['preparing', 9, 3], ['preparing', 14, 4], ['preparing', 6, null], ['ready', 18, 6], ['served', 44, 8], ['served', 61, 10]];
        for (const [status, ago, tableIndex] of live) await order({ placed: now - ago * minute, status, tableIndex, paid: false });

        const stock: Array<[string, 'g' | 'ml' | 'unit', number, number, number, Array<[string, number]>]> = [
            ['Lomo liso', 'g', 6200, 3000, 9.8, [['Lomo a lo pobre', 250]]], ['Papas', 'g', 14_000, 5000, 1.1, [['Lomo a lo pobre', 300], ['Hamburguesa Barrio', 200]]],
            ['Salmón', 'g', 900, 2000, 13.5, [['Salmón a la plancha', 220]]], ['Carne molida', 'g', 4800, 2000, 7.9, [['Hamburguesa Barrio', 240], ['Pastel de choclo', 120]]],
            ['Café en grano', 'g', 350, 1000, 16, [['Espresso', 18], ['Cappuccino', 18]]], ['Leche', 'ml', 9000, 4000, 1.2, [['Cappuccino', 180]]], ['Pisco', 'ml', 5200, 1500, 9, [['Pisco sour', 90]]],
        ];
        for (const [name, unit, onHand, minimum, cost, uses] of stock) {
            const [row] = await tx.insert(restoIngredients).values({ accountId, name, unit }).returning();
            await tx.insert(restoIngredientStock).values({ ingredientId: row.id, locationId: location.id, onHand, minimum, unitCostMinor: cost, countedAt: new Date() });
            for (const [product, quantity] of uses) await tx.insert(restoRecipeItems).values({ productId: products.find((item) => item.name === product)!.id, ingredientId: row.id, quantity });
        }
        for (const [index, customer] of customers.slice(0, 4).entries()) {
            const starts = new Date(now + (90 + index * 50) * minute);
            await tx.insert(restoReservations).values({ ...at, customerId: customer.id, tableId: index < 2 ? tables[index + 8].id : null, kind: 'booking', status: index === 3 ? 'pending' : 'confirmed', source: 'guest', publicToken: token(), name: customer.name, phone: customer.phone, partySize: 2 + index, startsAt: starts, endsAt: new Date(starts.getTime() + 90 * minute) });
        }
        console.log(`Listo: ${number} pedidos en "${location.name}". Entra con ${EMAIL}`);
    });
    await client.end();
}

main().catch((error) => { console.error(error); process.exit(1); });
