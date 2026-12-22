import { z } from 'zod';
import { MONEY_CURRENCIES } from '@simple/utils';
import { deliveryPickupSchema } from '../delivery/schemas.js';
import { RESTO_CAPABILITIES } from '../shared/flags.js';
import { MENU_LANGUAGES } from '../shared/diet.js';
import { openingHoursSchema } from '../shared/hours.js';
import { feedbackSchema, loyaltySchema, reservationsSchema, whatsappSchema } from '../shared/customer-settings.js';

export const RESTO_BUSINESS_TYPES = [
    'restaurant',
    'cafe',
    'food_truck',
    'bar',
    'dark_kitchen',
    'bakery',
    'ice_cream',
    'fast_food',
    'other',
] as const;

export const RESTO_COUNTRIES = ['CL', 'AR', 'PE', 'CO', 'MX', 'UY', 'US'] as const;

function isValidTimezone(value: string): boolean {
    try {
        new Intl.DateTimeFormat('es-CL', { timeZone: value });
        return true;
    } catch {
        return false;
    }
}

/** Rutas propias de la app que un slug no puede ocupar (`/panel`, `/auth`…). */
export const RESERVED_RESTO_SLUGS = new Set([
    'panel', 'auth', 'api', 'uploads', 'admin', 'login', 'registro', 'ayuda', 'precios', 'terminos', 'privacidad',
    'manifest', 'icon', 'apple-icon', 'favicon', 'robots', 'sitemap', 'menu', 'mesa', 'pedido', 'simpleresto', 'www', 'totem',
]);

/** Minúsculas, números y guiones simples; 3 a 60 caracteres. */
export const restoSlugSchema = z.string().trim().toLowerCase()
    .min(3, 'La dirección debe tener al menos 3 caracteres.')
    .max(60, 'La dirección puede tener hasta 60 caracteres.')
    .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'Usa solo minúsculas, números y guiones.')
    .refine((value) => !RESERVED_RESTO_SLUGS.has(value), 'Esa dirección está reservada. Elige otra.');

const nameSchema = z.string().trim().min(2, 'El nombre debe tener al menos 2 caracteres.').max(120);

export const createLocationSchema = z.object({
    name: nameSchema,
    businessType: z.enum(RESTO_BUSINESS_TYPES),
    countryCode: z.enum(RESTO_COUNTRIES),
    currency: z.enum(MONEY_CURRENCIES),
    timezone: z.string().trim().min(3).max(64).refine(isValidTimezone, 'Zona horaria no válida.'),
    addressLine: z.string().trim().max(200).optional().nullable(),
    phone: z.string().trim().max(40).optional().nullable(),
    /** Otro local del mismo negocio del que se copian precios y ajustes. */
    copyFromLocationId: z.string().uuid().optional().nullable(),
});

export type CreateLocationInput = z.infer<typeof createLocationSchema>;

export const updateLocationSettingsSchema = z.object({
    expectedVersion: z.number().int().positive(),
    name: nameSchema.optional(),
    businessType: z.enum(RESTO_BUSINESS_TYPES).optional(),
    timezone: z.string().trim().min(3).max(64).refine(isValidTimezone, 'Zona horaria no válida.').optional(),
    addressLine: z.string().trim().max(200).nullable().optional(),
    phone: z.string().trim().max(40).nullable().optional(),
    pricesIncludeTax: z.boolean().optional(),
    taxRateBasisPoints: z.number().int().min(0).max(5000).optional(),
    tipSuggestionPercent: z.number().int('Usa un número entero.').min(0).max(30, 'Usa un porcentaje entre 0 y 30.').optional(),
    slug: restoSlugSchema.optional(),
    publicMenu: z.boolean().optional(),
    deliveryPickup: deliveryPickupSchema.optional(),
    openingHours: openingHoursSchema.nullable().optional(),
    pickup: z.object({
        enabled: z.boolean(),
        prepMinutes: z.number().int().min(5, 'Mínimo 5 minutos.').max(180, 'Máximo 180 minutos.'),
        scheduling: z.boolean(),
    }).optional(),
    guestPayments: z.boolean().optional(),
    tableCalls: z.boolean().optional(),
    whatsapp: whatsappSchema.optional(),
    loyalty: loyaltySchema.optional(),
    reservations: reservationsSchema.optional(),
    feedback: feedbackSchema.optional(),
    autoSoldOut: z.boolean().optional(),
    aiMonthlyLimit: z.number().int('Usa un número entero.').min(0).max(5000, 'El máximo es 5.000.').optional(),
    menuLanguages: z.array(z.enum(MENU_LANGUAGES)).transform((values) => MENU_LANGUAGES.filter((language) => values.includes(language))).optional(),
}).refine(
    (value) => Object.keys(value).some((key) => key !== 'expectedVersion'),
    'No hay cambios para guardar.',
);

export type UpdateLocationSettingsInput = z.infer<typeof updateLocationSettingsSchema>;

export const setCapabilitySchema = z.object({
    expectedVersion: z.number().int().positive(),
    capability: z.enum(RESTO_CAPABILITIES),
    enabled: z.boolean(),
});

export type SetCapabilityInput = z.infer<typeof setCapabilitySchema>;
