import { z } from 'zod';
import { MENU_LANGUAGES } from './diet.js';
import { openingHoursSchema } from './hours.js';
import { FEEDBACK_DEFAULT, feedbackSchema, LOYALTY_DEFAULT, loyaltySchema, RESERVATIONS_DEFAULT, reservationsSchema, WHATSAPP_DEFAULT, whatsappSchema } from './customer-settings.js';

/**
 * ADR-021. Dos capas:
 *  1. Capabilities del negocio (lo que el local activó): salón, delivery, inventario, cocina.
 *  2. Flags de plataforma (lo que Simple liberó): permiten mergear código sin exponerlo.
 * Una superficie aparece solo si su flag está liberado Y la capability lo pide (cuando aplica).
 */
export const RESTO_CAPABILITIES = ['hasTables', 'hasDelivery', 'hasInventory', 'hasKitchen'] as const;
export type RestoCapability = (typeof RESTO_CAPABILITIES)[number];

export const RESTO_FLAGS = [
    'catalog',
    'ordering',
    'settlement',
    'pos',
    'today',
    'kitchen',
    'customers',
    'messaging',
    'ai',
    'public_menu',
    'inventory',
    'delivery',
    'team',
    'kiosk',
    'channels',
    'api',
] as const;
export type RestoFlag = (typeof RESTO_FLAGS)[number];

/** Flags liberados en todos los entornos. Crece cuando cada fase pasa su demo. */
export const RESTO_RELEASED_FLAGS: readonly RestoFlag[] = [];

export const restoLocationSettingsSchema = z.object({
    capabilities: z.object({
        hasTables: z.boolean().default(false),
        hasDelivery: z.boolean().default(false),
        hasInventory: z.boolean().default(false),
        hasKitchen: z.boolean().default(false),
    }).default({ hasTables: false, hasDelivery: false, hasInventory: false, hasKitchen: false }),
    /** Overrides por local (activación gradual). `false` apaga incluso un flag liberado. */
    flags: z.record(z.string(), z.boolean()).default({}),
    /** Precios con impuesto incluido (Chile: IVA incluido en el precio al público). */
    pricesIncludeTax: z.boolean().default(true),
    taxRateBasisPoints: z.number().int().min(0).max(5000).default(1900),
    /** Propina que se sugiere en la precuenta y al cobrar; 0 = no sugerir. Siempre la decide el cliente. */
    tipSuggestionPercent: z.number().int().min(0).max(30).default(10).catch(10),
    /** El dueño decide cuándo su menú queda visible en `/[slug]` (requiere el flag `public_menu`). */
    publicMenu: z.boolean().default(false),
    /** Dónde recoge el repartidor de Uber Direct. `catch`: un dato viejo no debe borrar los demás ajustes. */
    deliveryPickup: z.object({
        street: z.string(),
        city: z.string(),
        state: z.string(),
        zip: z.string().nullable(),
        phone: z.string(),
        notes: z.string().nullable(),
    }).nullable().default(null).catch(null),
    /** Pedidos para retirar desde el menú público. */
    pickup: z.object({
        enabled: z.boolean(),
        /** Cuánto tarda en estar listo un pedido "lo antes posible". */
        prepMinutes: z.number().int().min(5).max(180),
        /** Permite elegir una hora de hoy o de los próximos días. */
        scheduling: z.boolean(),
    }).default({ enabled: false, prepMinutes: 20, scheduling: true }).catch({ enabled: false, prepMinutes: 20, scheduling: true }),
    /** El cliente paga su cuenta desde el teléfono (requiere Mercado Pago conectado). */
    guestPayments: z.boolean().default(true).catch(true),
    /** Llamar al garzón o pedir la cuenta desde la mesa. */
    tableCalls: z.boolean().default(true).catch(true),
    menuLanguages: z.array(z.enum(MENU_LANGUAGES)).default([]).catch([]),
    /** Marcar agotado lo que ya no alcanza, y reponerlo al ingresar una compra o un conteo. */
    autoSoldOut: z.boolean().default(true).catch(true),
    /** Tope de pedidos a la IA por mes en este local; 0 la apaga. */
    aiMonthlyLimit: z.number().int().min(0).max(5000).default(200).catch(200),
    /** Programa de fidelidad: puntos por lo que se gasta, o una visita por día. */
    loyalty: loyaltySchema.default(LOYALTY_DEFAULT).catch(LOYALTY_DEFAULT),
    reservations: reservationsSchema.default(RESERVATIONS_DEFAULT).catch(RESERVATIONS_DEFAULT),
    feedback: feedbackSchema.default(FEEDBACK_DEFAULT).catch(FEEDBACK_DEFAULT),
    /** Qué puede hacer solo el asistente de WhatsApp. */
    whatsapp: whatsappSchema.default(WHATSAPP_DEFAULT).catch(WHATSAPP_DEFAULT),
    /** Horario de atención. null = sin publicar: el local se trata como abierto. */
    openingHours: openingHoursSchema.nullable().default(null).catch(null),
});

export type RestoLocationSettings = z.infer<typeof restoLocationSettingsSchema>;

export function parseLocationSettings(raw: unknown): RestoLocationSettings {
    const parsed = restoLocationSettingsSchema.safeParse(raw ?? {});
    return parsed.success ? parsed.data : restoLocationSettingsSchema.parse({});
}

export function readEnvEnabledFlags(raw: string | undefined = process.env.RESTO_FLAGS_ENABLED): Set<RestoFlag> {
    const enabled = new Set<RestoFlag>();
    for (const token of (raw ?? '').split(',')) {
        const flag = token.trim() as RestoFlag;
        if ((RESTO_FLAGS as readonly string[]).includes(flag)) enabled.add(flag);
    }
    return enabled;
}

export function isRestoFeatureEnabled(
    settings: RestoLocationSettings,
    flag: RestoFlag,
    envFlags: Set<RestoFlag> = readEnvEnabledFlags(),
): boolean {
    const override = settings.flags[flag];
    if (override === false) return false;
    if (override === true) return true;
    return RESTO_RELEASED_FLAGS.includes(flag) || envFlags.has(flag);
}

export function resolveEnabledFlags(
    settings: RestoLocationSettings,
    envFlags: Set<RestoFlag> = readEnvEnabledFlags(),
): Record<RestoFlag, boolean> {
    return Object.fromEntries(RESTO_FLAGS.map((flag) => [flag, isRestoFeatureEnabled(settings, flag, envFlags)])) as Record<RestoFlag, boolean>;
}
