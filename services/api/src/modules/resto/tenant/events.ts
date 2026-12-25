import { z } from 'zod';
import { defineEvent } from '../../platform/domain/events.js';
import { RESTO_CAPABILITIES } from '../shared/flags.js';

/** Catálogo de eventos del contexto Tenant. Ver docs/SIMPLERESTO_DOMAIN.md. */
export const locationCreatedV1 = defineEvent('location.created', 1, 'location', z.object({
    name: z.string(),
    businessType: z.string(),
    countryCode: z.string().length(2),
    currency: z.string().length(3),
    timezone: z.string(),
}));

export const locationSettingsUpdatedV1 = defineEvent('location.settings_updated', 1, 'location', z.object({
    changes: z.record(z.string(), z.object({ from: z.unknown(), to: z.unknown() })),
    version: z.number().int().positive(),
}));

export const locationCapabilityChangedV1 = defineEvent('location.capability_changed', 1, 'location', z.object({
    capability: z.enum(RESTO_CAPABILITIES),
    enabled: z.boolean(),
    version: z.number().int().positive(),
}));
