import { z } from 'zod';
import { defineEvent } from '../../platform/domain/events.js';

/** Catálogo de eventos del contexto Catalog. Ver docs/SIMPLERESTO_DOMAIN.md §4. */
const changes = z.record(z.string(), z.object({ from: z.unknown(), to: z.unknown() }));
const version = z.number().int().positive();

export const categoryCreatedV1 = defineEvent('category.created', 1, 'category', z.object({
    name: z.string(),
    position: z.number().int(),
}));

export const categoryUpdatedV1 = defineEvent('category.updated', 1, 'category', z.object({ changes, version }));

export const categoryArchivedV1 = defineEvent('category.archived', 1, 'category', z.object({ version }));

export const productCreatedV1 = defineEvent('product.created', 1, 'product', z.object({
    name: z.string(),
    categoryId: z.string().nullable(),
    status: z.enum(['draft', 'published']),
}));

export const productUpdatedV1 = defineEvent('product.updated', 1, 'product', z.object({ changes, version }));

export const productPublishedV1 = defineEvent('product.published', 1, 'product', z.object({ version }));

export const productUnpublishedV1 = defineEvent('product.unpublished', 1, 'product', z.object({ version }));

export const productArchivedV1 = defineEvent('product.archived', 1, 'product', z.object({ version }));

/** Precio del producto en un local. `from` es null cuando es el primer precio. */
export const offerChangedV1 = defineEvent('offer.changed', 1, 'product', z.object({
    from: z.number().int().nullable(),
    to: z.number().int(),
    currency: z.string().length(3),
}));

export const availabilityChangedV1 = defineEvent('availability.changed', 1, 'product', z.object({
    available: z.boolean(),
}));

const saved = z.object({ action: z.enum(['saved', 'deleted']), name: z.string() });
/** Se creó, cambió o borró una estación de preparación. */
export const stationsChangedV1 = defineEvent('station.changed', 1, 'station', saved);
/** Se creó, cambió o borró un precio por horario. */
export const priceRulesChangedV1 = defineEvent('price_rule.changed', 1, 'price_rule', saved);

/** Los grupos de modificadores del producto cambiaron (se reemplazan completos). */
export const productModifiersChangedV1 = defineEvent('product.modifiers_changed', 1, 'product', z.object({
    groups: z.number().int().min(0),
    options: z.number().int().min(0),
    version,
}));
